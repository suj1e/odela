package omp

import (
	"context"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestAskRequestMapsQuestions(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	frame := []byte(`{"type":"extension_ui_request","id":"ask-1","method":"ask","questions":[{"id":"db","question":"Which database?","header":"Database","options":[{"label":"Postgres","description":"SQL","preview":"postgres.example.com"},{"label":"SQLite"}],"recommended":1},{"id":"features","question":"Which features?","options":[{"label":"Auth"},{"label":"Search"}],"multi":true}],"timeout":30000}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed ask: %v", err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeUiRequested)
	})
	requested, err := events[len(events)-1].AsEventUiRequested()
	if err != nil {
		t.Fatalf("decode ask request: %v", err)
	}
	request := requested.Request
	if request.Method != protocol.UiMethodAsk || request.Questions == nil || len(*request.Questions) != 2 {
		t.Fatalf("ask request = %+v", request)
	}
	if request.TimeoutMs == nil || *request.TimeoutMs != 30000 {
		t.Fatalf("timeout = %+v", request.TimeoutMs)
	}
	first := (*request.Questions)[0]
	if first.Id != "db" || first.Question != "Which database?" || first.Header == nil || *first.Header != "Database" {
		t.Fatalf("first question = %+v", first)
	}
	if len(first.Options) != 2 || first.Options[0].Value != "Postgres" || first.Options[0].Description == nil || *first.Options[0].Description != "SQL" {
		t.Fatalf("first options = %+v", first.Options)
	}
	if first.Options[0].Preview == nil || *first.Options[0].Preview != "postgres.example.com" {
		t.Fatalf("first option preview = %+v", first.Options[0].Preview)
	}
	if first.Recommended == nil || *first.Recommended != 1 || first.Multiple != nil {
		t.Fatalf("recommended/multiple = %+v", first)
	}
	second := (*request.Questions)[1]
	if second.Multiple == nil || !*second.Multiple || second.Recommended != nil {
		t.Fatalf("second question = %+v", second)
	}
}

func TestAskAnswerUsesAnswersArray(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	custom := "DuckDB"
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer2(protocol.UiAnswer2{Answers: []protocol.UiAnswerItem{
		{Id: "db", SelectedOptions: []string{}, CustomInput: &custom},
		{Id: "features", SelectedOptions: []string{"Auth", "Search"}},
	}}); err != nil {
		t.Fatal(err)
	}
	var command protocol.Command
	if err := command.FromCommandUiResponse(protocol.CommandUiResponse{
		Id: "ask-response", ProtocolVersion: protocol.V1, SessionId: "s-test",
		RequestId: "ask-1", Action: protocol.UiResponseActionSubmit, Answer: &answer,
		Type: protocol.CommandTypeUiResponse,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), command); err != nil {
		t.Fatalf("send ask answer: %v", err)
	}
	frame := waitFrameType(t, outbound, "extension_ui_response")
	if frame["id"] != "ask-1" {
		t.Fatalf("ask response = %v", frame)
	}
	if _, ok := frame["value"]; ok {
		t.Fatalf("ask response carried value: %v", frame)
	}
	answers, ok := frame["answers"].([]interface{})
	if !ok || len(answers) != 2 {
		t.Fatalf("answers = %v", frame["answers"])
	}
	first := answers[0].(map[string]interface{})
	if first["id"] != "db" || first["customInput"] != "DuckDB" {
		t.Fatalf("first answer = %v", first)
	}
	if selected, ok := first["selectedOptions"].([]interface{}); !ok || len(selected) != 0 {
		t.Fatalf("first selectedOptions = %v", first["selectedOptions"])
	}
	second := answers[1].(map[string]interface{})
	selected, ok := second["selectedOptions"].([]interface{})
	if !ok || len(selected) != 2 || selected[0] != "Auth" || selected[1] != "Search" {
		t.Fatalf("second answer = %v", second)
	}
}

func TestAskWithoutQuestionsIsCancelled(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	_, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	frame := []byte(`{"type":"extension_ui_request","id":"ask-empty","method":"ask","questions":[]}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed ask: %v", err)
	}
	response := waitFrameType(t, outbound, "extension_ui_response")
	if response["id"] != "ask-empty" || response["cancelled"] != true {
		t.Fatalf("ask cancellation = %v", response)
	}
}

func TestSetAskDialogWritesFrameAndSurfacesFailure(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	if err := process.SetAskDialog(true); err != nil {
		t.Fatalf("set ask dialog: %v", err)
	}
	frame := waitFrameType(t, outbound, "set_ask_dialog")
	if frame["enabled"] != true {
		t.Fatalf("set_ask_dialog = %v", frame)
	}
	id, _ := frame["id"].(string)
	if id == "" {
		t.Fatalf("set_ask_dialog id = %v", frame)
	}
	response := []byte(`{"id":"` + id + `","type":"response","command":"set_ask_dialog","success":false,"error":"Unknown command: set_ask_dialog"}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed failure: %v", err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeError)
	})
	failure, err := events[len(events)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(failure.Error.Message, "set_ask_dialog") {
		t.Fatalf("error = %q", failure.Error.Message)
	}
}
