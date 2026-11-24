package omp

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

func TestModelPickerReturnsRankedRows(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	process.configuredThinking = "auto"

	type result struct {
		value harness.ModelPickerResult
		err   error
	}
	done := make(chan result, 1)
	go func() {
		value, err := process.ModelPicker(context.Background(), "", 100)
		done <- result{value: value, err: err}
	}()
	request := waitFrameType(t, outbound, "get_model_picker")
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("model picker request has no id")
	}
	payload := `{"id":"` + id + `","type":"response","command":"get_model_picker","success":true,"data":{"rows":[{"provider":"commandcode","id":"deepseek/deepseek-v4.1-flash","name":"我爱大肥鱼","roles":[{"role":"routing","label":"routing group"}],"thinking":["off","low","medium","high","max"],"thinkingLevel":"high","current":true},{"provider":"zhipu","id":"glm-5.3","name":"GLM-5.3","thinking":["off","low","high"]}],"recent":1,"total":29}}`
	if _, err := input.Write([]byte(payload + "\n")); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-done:
		if got.err != nil {
			t.Fatal(got.err)
		}
		if got.value.Total != 29 || len(got.value.Rows) != 2 || !got.value.Rows[0].Current {
			t.Fatalf("result = %+v", got.value)
		}
		if got.value.Rows[0].ID != "deepseek/deepseek-v4.1-flash" || got.value.Rows[0].Roles[0].Label != "routing group" {
			t.Fatalf("row = %+v", got.value.Rows[0])
		}
		if len(got.value.ThinkingLevels) != 5 || got.value.ThinkingLevel != "high" || !got.value.Auto {
			t.Fatalf("thinking = %+v", got.value)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("model picker timed out")
	}
}
