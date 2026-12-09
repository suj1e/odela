package pi

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

type shellCall struct {
	result harness.ShellResult
	err    error
}

func startShell(t *testing.T, process *Process, command string) <-chan shellCall {
	t.Helper()
	done := make(chan shellCall, 1)
	go func() {
		result, err := process.RunShell(context.Background(), command, false, nil)
		done <- shellCall{result: result, err: err}
	}()
	return done
}

func awaitShell(t *testing.T, done <-chan shellCall) shellCall {
	t.Helper()
	select {
	case call := <-done:
		return call
	case <-time.After(3 * time.Second):
		t.Fatal("shell call timed out")
		return shellCall{}
	}
}

func TestRunShellRoundTrip(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startShell(t, process, "printf hello")
	request := waitOutboundFrame(t, collector, "bash")
	if request["command"] != "printf hello" {
		t.Fatalf("bash request = %v", request)
	}
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("bash request has no id")
	}
	feed(t, process,
		fmt.Sprintf(`{"type":"bash_execution_update","id":%q,"delta":"hel"}`, id),
		fmt.Sprintf(`{"type":"bash_execution_update","id":%q,"delta":"lo"}`, id),
		fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":true,"data":{
			"output":"hello","exitCode":0,"cancelled":false,"truncated":false
		}}`, id),
	)
	call := awaitShell(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	if call.result.Output != "hello" || call.result.ExitCode == nil || *call.result.ExitCode != 0 {
		t.Fatalf("shell result = %+v", call.result)
	}
	if call.result.Cancelled || call.result.Truncated || call.result.FullOutput != nil {
		t.Fatalf("shell flags = %+v", call.result)
	}
}

func TestRunShellUsesStreamedDeltasWhenResponseOutputIsEmpty(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startShell(t, process, "printf hello")
	request := waitOutboundFrame(t, collector, "bash")
	id, _ := request["id"].(string)
	feed(t, process,
		fmt.Sprintf(`{"type":"bash_execution_update","id":%q,"delta":"hello "}`, id),
		fmt.Sprintf(`{"type":"bash_execution_update","id":%q,"delta":"world"}`, id),
		fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":true,"data":{
			"output":"","cancelled":false,"truncated":false
		}}`, id),
	)
	call := awaitShell(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	if call.result.Output != "hello world" {
		t.Fatalf("output = %q, want streamed deltas", call.result.Output)
	}
}

func TestRunShellMapsTruncatedCancelledAndFullOutput(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startShell(t, process, "cat big.log")
	request := waitOutboundFrame(t, collector, "bash")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":true,"data":{
		"output":"truncated output...","cancelled":true,"truncated":true,
		"fullOutputPath":"/tmp/pi-bash-abc.log"
	}}`, id))
	call := awaitShell(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	if call.result.ExitCode != nil {
		t.Fatalf("exit code = %v, want nil for cancelled command", *call.result.ExitCode)
	}
	if !call.result.Cancelled || !call.result.Truncated {
		t.Fatalf("flags = %+v", call.result)
	}
	if call.result.FullOutput == nil || *call.result.FullOutput != "/tmp/pi-bash-abc.log" {
		t.Fatalf("full output = %v", call.result.FullOutput)
	}
}

func TestRunShellFailure(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startShell(t, process, "false")
	request := waitOutboundFrame(t, collector, "bash")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":false,"error":"bash is unavailable"}`, id))
	call := awaitShell(t, done)
	if call.err == nil || !strings.Contains(call.err.Error(), "bash is unavailable") {
		t.Fatalf("error = %v", call.err)
	}
}

func TestRunShellCorrelatesConcurrentCommands(t *testing.T) {
	process, collector := newWritableProcess(t)
	first := startShell(t, process, "first")
	second := startShell(t, process, "second")

	ids := make(map[string]string)
	deadline := time.Now().Add(3 * time.Second)
	for len(ids) < 2 && time.Now().Before(deadline) {
		for _, frame := range collector.frames(t) {
			if frame["type"] != "bash" {
				continue
			}
			id, _ := frame["id"].(string)
			command, _ := frame["command"].(string)
			ids[command] = id
		}
		time.Sleep(time.Millisecond)
	}
	if ids["first"] == "" || ids["second"] == "" || ids["first"] == ids["second"] {
		t.Fatalf("bash ids = %v", ids)
	}

	// Answer the second command first; each caller must receive its own output.
	feed(t, process,
		fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":true,"data":{"output":"two","exitCode":0,"cancelled":false,"truncated":false}}`, ids["second"]),
		fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":true,"data":{"output":"one","exitCode":0,"cancelled":false,"truncated":false}}`, ids["first"]),
	)
	if call := awaitShell(t, first); call.err != nil || call.result.Output != "one" {
		t.Fatalf("first call = %+v", call)
	}
	if call := awaitShell(t, second); call.err != nil || call.result.Output != "two" {
		t.Fatalf("second call = %+v", call)
	}
}

func TestAbortShellRoundTrip(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := make(chan error, 1)
	go func() { done <- process.AbortShell(context.Background()) }()
	request := waitOutboundFrame(t, collector, "abort_bash")
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("abort_bash request has no id")
	}
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"abort_bash","success":true}`, id))
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("abort shell: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("abort shell timed out")
	}
}

func TestAbortShellFailure(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := make(chan error, 1)
	go func() { done <- process.AbortShell(context.Background()) }()
	request := waitOutboundFrame(t, collector, "abort_bash")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"abort_bash","success":false,"error":"no bash running"}`, id))
	select {
	case err := <-done:
		if err == nil || !strings.Contains(err.Error(), "no bash running") {
			t.Fatalf("abort error = %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("abort shell timed out")
	}
}

func TestCapabilitiesAdvertiseShell(t *testing.T) {
	capabilities := New(Config{}).Capabilities()
	if !capabilities.Shell {
		t.Fatal("Pi capabilities do not declare Shell")
	}
	if len(capabilities.RuntimeControls) != 7 {
		t.Fatalf("runtime controls = %v", capabilities.RuntimeControls)
	}
}

func TestRunShellStreamsDeltas(t *testing.T) {
	process, collector := newWritableProcess(t)
	deltas := make(chan string, 4)
	done := make(chan shellCall, 1)
	go func() {
		result, err := process.RunShell(context.Background(), "printf hi", false, func(delta string) {
			deltas <- delta
		})
		done <- shellCall{result: result, err: err}
	}()
	request := waitOutboundFrame(t, collector, "bash")
	id, _ := request["id"].(string)
	feed(t, process,
		fmt.Sprintf(`{"type":"bash_execution_update","id":%q,"delta":"h"}`, id),
		fmt.Sprintf(`{"type":"bash_execution_update","id":%q,"delta":"i"}`, id),
		fmt.Sprintf(`{"id":%q,"type":"response","command":"bash","success":true,"data":{"output":"hi","exitCode":0}}`, id),
	)
	call := awaitShell(t, done)
	if call.err != nil || call.result.Output != "hi" {
		t.Fatalf("shell = %+v", call)
	}
	first, second := <-deltas, <-deltas
	if first != "h" || second != "i" {
		t.Fatalf("deltas = %q %q", first, second)
	}
}

func TestBashDeltaWithoutPendingCallIsIgnored(t *testing.T) {
	process := &Process{bashPending: make(map[string]*bashCall)}
	process.handleBashExecutionUpdate(&wireFrame{Id: "gone", Delta: "late"})
}
