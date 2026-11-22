package omp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSendModelAndThinkingFrames(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)
	process.modelProvider = "magpie"

	var modelCmd protocol.Command
	if err := modelCmd.FromCommandModelSet(protocol.CommandModelSet{
		Id: "m1", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Model: "auto/deepseek-v4.1-flash", Type: protocol.CommandTypeModelSet,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), modelCmd); err != nil {
		t.Fatal(err)
	}
	frame := waitFrameType(t, outbound, "set_model")
	if frame["type"] != "set_model" || frame["provider"] != "magpie" ||
		frame["modelId"] != "auto/deepseek-v4.1-flash" || frame["model"] != nil {
		t.Fatalf("model frame = %v", frame)
	}

	var thinkingCmd protocol.Command
	if err := thinkingCmd.FromCommandThinkingSet(protocol.CommandThinkingSet{
		Id: "t1", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Level: protocol.ThinkingLevelHigh, Type: protocol.CommandTypeThinkingSet,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), thinkingCmd); err != nil {
		t.Fatal(err)
	}
	frame = waitFrameType(t, outbound, "set_thinking_level")
	if frame["type"] != "set_thinking_level" || frame["level"] != "high" {
		t.Fatalf("thinking frame = %v", frame)
	}

	var renameCmd protocol.Command
	if err := renameCmd.FromCommandSessionRename(protocol.CommandSessionRename{
		Id: "n1", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Title: "Sidebar layout", Type: protocol.CommandTypeSessionRename,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), renameCmd); err != nil {
		t.Fatal(err)
	}
	frame = waitFrameType(t, outbound, "set_session_name")
	if frame["name"] != "Sidebar layout" {
		t.Fatalf("rename frame = %v", frame)
	}

	var bad protocol.Command
	if err := bad.FromCommandModelSet(protocol.CommandModelSet{
		Id: "m2", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Model: "no-provider", Type: protocol.CommandTypeModelSet,
	}); err != nil {
		t.Fatal(err)
	}
	process.modelProvider = ""
	if err := process.Send(context.Background(), bad); err == nil {
		t.Fatal("model without provider succeeded")
	}
}

func waitFrameType(t *testing.T, outbound <-chan json.RawMessage, want string) map[string]interface{} {
	t.Helper()
	for i := 0; i < 10; i++ {
		frame := waitOutbound(t, outbound)
		if frame["type"] == want {
			return frame
		}
	}
	t.Fatalf("no %s frame", want)
	return nil
}

func TestConfirmUIResponseUsesConfirmed(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)

	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer1(protocol.UiAnswer1{Confirmed: false}); err != nil {
		t.Fatal(err)
	}
	var command protocol.Command
	if err := command.FromCommandUiResponse(protocol.CommandUiResponse{
		Id:              "ui-response-1",
		ProtocolVersion: protocol.V1,
		SessionId:       "s-test",
		RequestId:       "ui-1",
		Action:          protocol.UiResponseActionSubmit,
		Answer:          &answer,
		Type:            protocol.CommandTypeUiResponse,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), command); err != nil {
		t.Fatal(err)
	}
	frame := waitFrameType(t, outbound, "extension_ui_response")
	if frame["type"] != "extension_ui_response" || frame["id"] != "ui-1" {
		t.Fatalf("UI response frame = %v", frame)
	}
	if frame["confirmed"] != false {
		t.Fatalf("confirmed = %v, want false", frame["confirmed"])
	}
	if _, ok := frame["value"]; ok {
		t.Fatalf("confirm response carried value: %v", frame)
	}
}

func TestFormRequestIsNormalized(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	frame := []byte(`{"type":"extension_ui_request","id":"form-1","method":"form","title":"Ask","html":"<form><p>Where?</p><label>City <input name=\"city\" required></label></form>"}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed form: %v", err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeUiRequested)
	})
	requested, err := events[len(events)-1].AsEventUiRequested()
	if err != nil {
		t.Fatalf("decode form request: %v", err)
	}
	if requested.Request.Method != protocol.UiMethodForm || requested.Request.Fields == nil || len(*requested.Request.Fields) != 1 {
		t.Fatalf("form request = %+v", requested.Request)
	}
	if field := (*requested.Request.Fields)[0]; field.Name != "city" || field.Label != "City" {
		t.Fatalf("form field = %+v", field)
	}

	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer4(protocol.UiAnswer4{Data: map[string]interface{}{"city": "Beijing"}}); err != nil {
		t.Fatal(err)
	}
	var response protocol.Command
	if err := response.FromCommandUiResponse(protocol.CommandUiResponse{
		Id: "form-response", ProtocolVersion: protocol.V1, SessionId: "s-test",
		RequestId: "form-1", Action: protocol.UiResponseActionSubmit, Answer: &answer,
		Type: protocol.CommandTypeUiResponse,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatal(err)
	}
	out := waitFrameType(t, outbound, "extension_ui_response")
	data, ok := out["data"].(map[string]interface{})
	if !ok || data["city"] != "Beijing" {
		t.Fatalf("form response = %v", out)
	}
}

func TestFormWithoutFieldsIsCancelled(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	_, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	frame := []byte(`{"type":"extension_ui_request","id":"form-1","method":"form","title":"Ask","html":"<form><p>No controls</p></form>"}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed form: %v", err)
	}
	response := waitFrameType(t, outbound, "extension_ui_response")
	if response["id"] != "form-1" || response["cancelled"] != true {
		t.Fatalf("form cancellation = %v", response)
	}
}
