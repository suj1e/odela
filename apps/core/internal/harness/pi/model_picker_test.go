package pi

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

type modelPickerCall struct {
	value harness.ModelPickerResult
	err   error
}

// waitOutboundFrame polls the in-memory writer for one outbound frame. The
// collector is mutex-guarded because ModelPicker writes from its own goroutine.
func waitOutboundFrame(t *testing.T, collector *writeCollector, typ string) map[string]interface{} {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		for _, frame := range collector.frames(t) {
			if frame["type"] == typ {
				return frame
			}
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("timed out waiting for outbound %s frame", typ)
	return nil
}

func startModelPicker(t *testing.T, process *Process, query string, limit int) <-chan modelPickerCall {
	t.Helper()
	done := make(chan modelPickerCall, 1)
	go func() {
		value, err := process.ModelPicker(context.Background(), query, limit)
		done <- modelPickerCall{value: value, err: err}
	}()
	return done
}

func awaitModelPicker(t *testing.T, done <-chan modelPickerCall) modelPickerCall {
	t.Helper()
	select {
	case call := <-done:
		return call
	case <-time.After(3 * time.Second):
		t.Fatal("model picker timed out")
		return modelPickerCall{}
	}
}

func TestModelPickerMapsPiModels(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process,
		`{"id":"state-1","type":"response","command":"get_state","success":true,"data":{"model":{"id":"anthropic/claude-sonnet","name":"Claude Sonnet","provider":"anthropic"},"thinkingLevel":"medium"}}`,
	)
	done := startModelPicker(t, process, "", 100)
	request := waitOutboundFrame(t, collector, "get_available_models")
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("get_available_models request has no id")
	}
	payload := fmt.Sprintf(`{"id":%q,"type":"response","command":"get_available_models","success":true,"data":{"models":[`+
		`{"id":"anthropic/claude-sonnet","name":"Claude Sonnet","provider":"anthropic","reasoning":true,"contextWindow":200000,"thinkingLevelMap":{"off":null,"minimal":null,"low":"low","medium":"medium","high":"high","xhigh":"xhigh","max":"max"}},`+
		`{"id":"glm-5.3","name":"GLM-5.3","provider":"zhipu","reasoning":false},`+
		`{"id":"plain","provider":"local","reasoning":true}`+
		`]}}`, id)
	feed(t, process, payload)

	call := awaitModelPicker(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	value := call.value
	if len(value.Rows) != 3 || value.Total != 3 || value.Recent != 0 || value.Auto {
		t.Fatalf("result = %+v", value)
	}
	current := value.Rows[0]
	if !current.Current || current.Provider != "anthropic" || current.ID != "anthropic/claude-sonnet" || current.Name != "Claude Sonnet" {
		t.Fatalf("current row = %+v", current)
	}
	if strings.Join(current.Thinking, ",") != "off,low,medium,high,xhigh,max" || current.ThinkingLevel != "medium" {
		t.Fatalf("current thinking = %+v", current)
	}
	if strings.Join(value.ThinkingLevels, ",") != strings.Join(current.Thinking, ",") || value.ThinkingLevel != "medium" {
		t.Fatalf("result thinking = %+v", value)
	}
	if value.Rows[1].Current || strings.Join(value.Rows[1].Thinking, ",") != "off" {
		t.Fatalf("non-reasoning row = %+v", value.Rows[1])
	}
	if value.Rows[2].Name != "plain" || strings.Join(value.Rows[2].Thinking, ",") != "off,minimal,low,medium,high" {
		t.Fatalf("unmapped reasoning row = %+v", value.Rows[2])
	}
}

func TestCapabilitiesAdvertiseModelPicker(t *testing.T) {
	capabilities := New(Config{}).Capabilities()
	if !capabilities.ModelPicker {
		t.Fatal("Pi capabilities do not declare ModelPicker")
	}
	if capabilities.CommandOutput || capabilities.Subagents || capabilities.HostTools || capabilities.Branch {
		t.Fatalf("unexpected unsupported capability = %+v", capabilities)
	}
}

func TestModelPickerFiltersQueryAndLimit(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startModelPicker(t, process, "ZHIPU", 1)
	request := waitOutboundFrame(t, collector, "get_available_models")
	id, _ := request["id"].(string)
	payload := fmt.Sprintf(`{"id":%q,"type":"response","command":"get_available_models","success":true,"data":{"models":[`+
		`{"id":"claude","name":"Claude","provider":"anthropic","reasoning":true},`+
		`{"id":"glm-5.3","name":"GLM-5.3","provider":"zhipu","reasoning":false},`+
		`{"id":"glm-5.4","name":"GLM-5.4","provider":"zhipu","reasoning":false}`+
		`]}}`, id)
	feed(t, process, payload)

	call := awaitModelPicker(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	if call.value.Total != 3 || len(call.value.Rows) != 1 || call.value.Rows[0].ID != "glm-5.3" {
		t.Fatalf("filtered result = %+v", call.value)
	}
}

func TestModelPickerFailureBecomesWorkspaceError(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startModelPicker(t, process, "", 100)
	request := waitOutboundFrame(t, collector, "get_available_models")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(
		`{"id":%q,"type":"response","command":"get_available_models","success":false,"error":"model catalog unavailable"}`, id))

	call := awaitModelPicker(t, done)
	if call.err == nil || !strings.Contains(call.err.Error(), "model catalog unavailable") {
		t.Fatalf("error = %v", call.err)
	}
	events := drain(process)
	var found bool
	for _, event := range events {
		typ, err := event.Discriminator()
		if err != nil {
			t.Fatal(err)
		}
		if typ != "error" {
			continue
		}
		errorEvent, err := event.AsEventError()
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(errorEvent.Error.Message, "get_available_models") &&
			strings.Contains(errorEvent.Error.Message, "model catalog unavailable") {
			found = true
		}
	}
	if !found {
		t.Fatalf("workspace events = %v", events)
	}
}
