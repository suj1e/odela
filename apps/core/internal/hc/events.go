package hc

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"time"

	"github.com/suj1e/odela/apps/core/internal/hidewindow"
)

// EventHandlers receives the initial snapshot of every (re)subscription and
// each subsequent official event notification. Snapshots are the official
// reconciliation point after connect/reconnect/missed.
type EventHandlers struct {
	Snapshot func(terminals []Terminal)
	Event    func(Event)
	OnError  func(error)
}

const (
	eventBackoffMax       = 2 * time.Second
	defaultEventTimeout   = 45 * time.Second
	minSubscribeHandshake = 5 * time.Second
)

// WatchEvents keeps a persistent official events.subscribe connection and
// reconnects with exponential backoff on process exit, heartbeat timeout or
// missed markers, obtaining a fresh snapshot on every (re)subscription.
func (c *Client) WatchEvents(ctx context.Context, labels map[string]string, handlers EventHandlers) {
	base := c.eventBackoffBase()
	backoff := base
	for {
		if ctx.Err() != nil {
			return
		}
		subscribed, err := c.watchOnce(ctx, labels, handlers)
		if ctx.Err() != nil {
			return
		}
		if err != nil && handlers.OnError != nil {
			handlers.OnError(err)
		}
		if subscribed {
			backoff = base
		}
		timer := time.NewTimer(backoff)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
		backoff *= 2
		if backoff > eventBackoffMax {
			backoff = eventBackoffMax
		}
	}
}

type readItem struct {
	line []byte
	err  error
}

// watchOnce runs one hc connect events.subscribe lifecycle. subscribed is
// true once the official snapshot result was received.
func (c *Client) watchOnce(ctx context.Context, labels map[string]string, handlers EventHandlers) (bool, error) {
	cmdCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	cmd := exec.CommandContext(cmdCtx, c.path(), "connect")
	cmd.Env = os.Environ()
	hidewindow.Apply(cmd)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return false, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return false, err
	}
	stderrPipe, err := cmd.StderrPipe()
	if err != nil {
		_ = stdin.Close()
		return false, err
	}
	if err := cmd.Start(); err != nil {
		return false, err
	}
	tail := newTailBuffer(4096)
	stderrDone := make(chan struct{})
	go func() {
		defer close(stderrDone)
		buf := make([]byte, 512)
		for {
			n, readErr := stderrPipe.Read(buf)
			if n > 0 {
				_, _ = tail.Write(buf[:n])
			}
			if readErr != nil {
				return
			}
		}
	}()
	readerStop := make(chan struct{})
	readerDone := make(chan struct{})
	lines := make(chan readItem, 16)
	go func() {
		defer close(readerDone)
		reader := bufio.NewReader(stdout)
		for {
			line, readErr := reader.ReadBytes('\n')
			if len(line) > 0 {
				select {
				case lines <- readItem{line: line}:
				case <-readerStop:
					return
				}
			}
			if readErr != nil {
				select {
				case lines <- readItem{err: readErr}:
				case <-readerStop:
				}
				return
			}
		}
	}()
	defer func() {
		close(readerStop)
		_ = stdin.Close()
		cancel()
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
		<-readerDone
		<-stderrDone
	}()

	payload, err := buildRequest(1, MethodEventsSubscribe, SubscribeParams{Labels: labels})
	if err != nil {
		return false, err
	}
	if _, err := stdin.Write(append(payload, '\n')); err != nil {
		return false, fmt.Errorf("hc events.subscribe: write: %w", err)
	}

	idle := c.heartbeatTimeout()
	handshake := c.subscribeTimeout()
	timer := time.NewTimer(handshake)
	defer timer.Stop()
	currentTimeout := handshake
	resetTimer := func(d time.Duration) {
		if !timer.Stop() {
			select {
			case <-timer.C:
			default:
			}
		}
		currentTimeout = d
		timer.Reset(d)
	}

	subscribed := false
	var lastSeq uint64
	for {
		select {
		case <-ctx.Done():
			return subscribed, ctx.Err()
		case <-timer.C:
			if !subscribed {
				return false, fmt.Errorf("hc events.subscribe timeout after %s", currentTimeout)
			}
			return subscribed, fmt.Errorf("hc events heartbeat timeout after %s", currentTimeout)
		case item := <-lines:
			if item.err != nil {
				if ctx.Err() != nil {
					return subscribed, ctx.Err()
				}
				return subscribed, fmt.Errorf("hc events stream closed: %v: %s", item.err, tail.String())
			}
			if subscribed {
				resetTimer(idle)
			} else {
				resetTimer(handshake)
			}
			trimmed := bytes.TrimSpace(item.line)
			if len(trimmed) == 0 {
				continue
			}
			if !subscribed {
				snapshot, done, err := parseSubscribeLine(trimmed)
				if err != nil {
					return false, err
				}
				if !done {
					continue
				}
				subscribed = true
				lastSeq = snapshot.Seq
				resetTimer(idle)
				if handlers.Snapshot != nil {
					handlers.Snapshot(snapshot.Terminals)
				}
				continue
			}
			ev, ok, err := parseEventLine(trimmed)
			if err != nil {
				return subscribed, err
			}
			if !ok {
				continue
			}
			if ev.Type == "missed" {
				return subscribed, errors.New("hc events missed; resubscribing for a fresh snapshot")
			}
			if ev.Seq != 0 && ev.Seq <= lastSeq {
				continue
			}
			if ev.Seq > lastSeq+1 {
				return subscribed, fmt.Errorf("hc event sequence gap: %d -> %d", lastSeq, ev.Seq)
			}
			if ev.Seq > lastSeq {
				lastSeq = ev.Seq
			}
			if !handledEventType(ev.Type) {
				continue
			}
			if handlers.Event != nil {
				handlers.Event(ev)
			}
		}
	}
}

// parseSubscribeLine returns done=false for notifications before the result.
func parseSubscribeLine(line []byte) (SubscribeResult, bool, error) {
	var env struct {
		JSONRPC string          `json:"jsonrpc"`
		Method  string          `json:"method"`
		Result  json.RawMessage `json:"result"`
		Error   *rpcError       `json:"error"`
	}
	if err := json.Unmarshal(line, &env); err != nil {
		return SubscribeResult{}, false, fmt.Errorf("hc events.subscribe: invalid JSON line: %w", err)
	}
	if env.Method != "" {
		return SubscribeResult{}, false, nil
	}
	if env.Error != nil {
		return SubscribeResult{}, false, newAPIError(MethodEventsSubscribe, env.Error)
	}
	var snap SubscribeResult
	if err := json.Unmarshal(env.Result, &snap); err != nil {
		return SubscribeResult{}, false, fmt.Errorf("hc events.subscribe: decode result: %w", err)
	}
	if snap.Terminals == nil {
		snap.Terminals = []Terminal{}
	}
	return snap, true, nil
}

// handledEventType forwards only lifecycle/status events; high-frequency
// title/turn/size/doc/labels/foreground events are ignored.
func handledEventType(typ string) bool {
	switch typ {
	case "status", "created", "lost", "restarted", "finished", "removed", "keep":
		return true
	default:
		return false
	}
}
