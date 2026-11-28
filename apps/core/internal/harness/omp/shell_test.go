package omp

import (
	"context"
	"strings"
	"testing"
)

func TestBashRoundTrip(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	type result struct {
		bash BashResult
		err  error
	}
	done := make(chan result, 1)
	go func() {
		bash, err := process.Bash(context.Background(), "printf hello")
		done <- result{bash: bash, err: err}
	}()
	request := waitFrameType(t, outbound, "bash")
	if request["command"] != "printf hello" {
		t.Fatalf("bash request = %v", request)
	}
	id, _ := request["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"bash","success":true,"data":{"output":"hello","truncated":false,"totalLines":1,"totalBytes":5,"outputLines":1,"outputBytes":5,"exitCode":0,"cancelled":false,"workingDir":"/tmp/work","movedCwd":true,"errexit":false}}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed bash response: %v", err)
	}
	got := <-done
	if got.err != nil {
		t.Fatalf("bash: %v", got.err)
	}
	if got.bash.Output != "hello" || got.bash.ExitCode == nil || *got.bash.ExitCode != 0 {
		t.Fatalf("bash result = %+v", got.bash)
	}
	if got.bash.WorkingDir == nil || *got.bash.WorkingDir != "/tmp/work" || !got.bash.MovedCwd {
		t.Fatalf("bash working dir = %+v", got.bash)
	}
}

func TestBashFailureMapsError(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	done := make(chan error, 1)
	go func() {
		_, err := process.Bash(context.Background(), "false")
		done <- err
	}()
	request := waitFrameType(t, outbound, "bash")
	id, _ := request["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"bash","success":false,"error":"bash is unavailable"}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed failure: %v", err)
	}
	err := <-done
	if err == nil || !strings.Contains(err.Error(), "bash is unavailable") {
		t.Fatalf("bash error = %v", err)
	}
}

func TestAbortBashRoundTrip(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	done := make(chan error, 1)
	go func() { done <- process.AbortBash(context.Background()) }()
	request := waitFrameType(t, outbound, "abort_bash")
	id, _ := request["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"abort_bash","success":true}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed abort response: %v", err)
	}
	if err := <-done; err != nil {
		t.Fatalf("abort bash: %v", err)
	}
}
