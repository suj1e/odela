// Package ndjson reads and writes newline-delimited JSON frames with a hard
// per-frame size limit. Harness stdio and local IPC both use it so a single
// malformed or oversized frame cannot grow memory without bound.
package ndjson

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"sync"
	"time"
)

// DefaultMaxFrameSize caps a single JSONL frame at 1 MiB.
const DefaultMaxFrameSize = 1 << 20

// ErrFrameTooLarge is returned when a frame exceeds the configured limit.
var ErrFrameTooLarge = errors.New("ndjson: frame exceeds limit")

// Reader decodes JSONL frames from an underlying stream.
type Reader struct {
	raw io.Reader
	br  *bufio.Reader
	max int
}

// NewReader wraps r. A max <= 0 uses DefaultMaxFrameSize.
func NewReader(r io.Reader, max int) *Reader {
	if max <= 0 {
		max = DefaultMaxFrameSize
	}
	return &Reader{raw: r, br: bufio.NewReader(r), max: max}
}

// deadlineSetter is implemented by network connections. When available, a
// cancelled context unblocks a pending read through a deadline.
type deadlineSetter interface {
	SetReadDeadline(t time.Time) error
}

// ReadFrame returns the next non-empty frame without its newline. The returned
// slice is owned by the caller.
func (r *Reader) ReadFrame(ctx context.Context) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	stop := r.applyDeadline(ctx)
	defer stop()

	for {
		frame, err := r.readLine()
		if err != nil {
			return nil, err
		}
		if len(frame) == 0 {
			continue
		}
		if len(frame) > r.max {
			return nil, fmt.Errorf("%w: %d bytes (limit %d)", ErrFrameTooLarge, len(frame), r.max)
		}
		return frame, nil
	}
}

// applyDeadline makes cancellation visible to blocking network reads and
// returns a function that detaches the cancellation hook.
func (r *Reader) applyDeadline(ctx context.Context) func() {
	setter, ok := r.raw.(deadlineSetter)
	if !ok {
		return func() {}
	}
	stop := context.AfterFunc(ctx, func() {
		// The read is about to fail with a timeout; the caller sees ctx.Err().
		_ = setter.SetReadDeadline(time.Now())
	})
	return func() {
		if stop() {
			// Still active: clear any stale deadline for the next frame.
			_ = setter.SetReadDeadline(time.Time{})
		}
	}
}

func (r *Reader) readLine() ([]byte, error) {
	var line []byte
	for {
		chunk, err := r.br.ReadSlice('\n')
		if len(line)+len(chunk) > r.max+1 {
			return nil, fmt.Errorf("%w: limit %d", ErrFrameTooLarge, r.max)
		}
		line = append(line, chunk...)
		switch {
		case err == nil:
			return trimEOL(line), nil
		case errors.Is(err, bufio.ErrBufferFull):
			continue
		case errors.Is(err, io.EOF) && len(line) > 0:
			return trimEOL(line), nil
		default:
			return nil, err
		}
	}
}

func trimEOL(line []byte) []byte {
	if n := len(line); n > 0 && line[n-1] == '\n' {
		line = line[:n-1]
	}
	if n := len(line); n > 0 && line[n-1] == '\r' {
		line = line[:n-1]
	}
	return line
}

// Writer encodes JSONL frames. It is safe for concurrent use.
type Writer struct {
	mu  sync.Mutex
	bw  *bufio.Writer
	max int
}

// NewWriter wraps w. A max <= 0 uses DefaultMaxFrameSize.
func NewWriter(w io.Writer, max int) *Writer {
	if max <= 0 {
		max = DefaultMaxFrameSize
	}
	return &Writer{bw: bufio.NewWriter(w), max: max}
}

// WriteFrame writes one frame followed by a newline and flushes it. A frame
// that would exceed the limit is rejected before any bytes are written.
func (w *Writer) WriteFrame(ctx context.Context, frame []byte) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if len(frame) > w.max {
		return fmt.Errorf("%w: %d bytes (limit %d)", ErrFrameTooLarge, len(frame), w.max)
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if _, err := w.bw.Write(frame); err != nil {
		return err
	}
	if err := w.bw.WriteByte('\n'); err != nil {
		return err
	}
	return w.bw.Flush()
}
