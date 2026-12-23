package model_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func contractsDir(t *testing.T) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("runtime.Caller failed")
	}
	return filepath.Join(filepath.Dir(file), "..", "..", "..", "..", "contracts")
}

func TestContractExamplesAlignWithGoTypes(t *testing.T) {
	root := contractsDir(t)
	examples := filepath.Join(root, "examples")

	var cfg model.Config
	readJSON(t, filepath.Join(examples, "config.json"), &cfg)
	if cfg.DefaultAgent != "pi" {
		t.Fatalf("config default_agent = %q", cfg.DefaultAgent)
	}

	var meta model.BotMeta
	readJSON(t, filepath.Join(examples, "bot-meta.json"), &meta)
	if meta.ID == "" || meta.Name == "" || meta.Color == "" || meta.Workspace == "" || meta.Agent == "" || meta.TerminalRef == "" || meta.CreatedAt == "" {
		t.Fatalf("meta example incomplete: %+v", meta)
	}

	msgData, err := os.ReadFile(filepath.Join(examples, "messages.jsonl"))
	if err != nil {
		t.Fatalf("read messages example: %v", err)
	}
	msgLines := nonEmptyLines(string(msgData))
	if len(msgLines) < 3 {
		t.Fatalf("messages example lines = %d", len(msgLines))
	}
	for _, line := range msgLines {
		var msg model.Message
		if err := json.Unmarshal([]byte(line), &msg); err != nil {
			t.Fatalf("message example invalid: %v (%s)", err, line)
		}
		if msg.ID == "" || msg.TS == "" || msg.Role == "" || msg.Kind == "" {
			t.Fatalf("message example incomplete: %+v", msg)
		}
	}

	eventData, err := os.ReadFile(filepath.Join(examples, "events.ndjson"))
	if err != nil {
		t.Fatalf("read events example: %v", err)
	}
	seen := map[string]bool{}
	for _, line := range nonEmptyLines(string(eventData)) {
		var ev model.Event
		if err := json.Unmarshal([]byte(line), &ev); err != nil {
			t.Fatalf("event example invalid: %v (%s)", err, line)
		}
		seen[ev.Type] = true
		if ev.Type == model.EventBotStatus && linesContainNullStatus(line) {
			if ev.Status != nil {
				t.Fatalf("null status example parsed non-nil: %s", line)
			}
			if ev.Reason == "" {
				t.Fatalf("null status example missing reason: %s", line)
			}
		}
	}
	for _, want := range []string{model.EventMessageCreated, model.EventBotCreated, model.EventBotDeleted, model.EventBotStatus} {
		if !seen[want] {
			t.Fatalf("events example missing %s", want)
		}
	}

	var listResp struct {
		Result model.ListBotsResult `json:"result"`
	}
	readJSON(t, filepath.Join(examples, "jsonrpc-response.json"), &listResp)
	if len(listResp.Result.Bots) != 1 || listResp.Result.Bots[0].ID != "odela" {
		t.Fatalf("list response example: %+v", listResp.Result)
	}

	var answerResp struct {
		Result model.AnswerResult `json:"result"`
	}
	readJSON(t, filepath.Join(examples, "jsonrpc-answer-response.json"), &answerResp)
	if !answerResp.Result.Delivered || answerResp.Result.Question.Answered == nil || !*answerResp.Result.Question.Answered {
		t.Fatalf("answer response example: %+v", answerResp.Result)
	}

	var configResp struct {
		Result model.ConfigResult `json:"result"`
	}
	readJSON(t, filepath.Join(examples, "jsonrpc-config-response.json"), &configResp)
	if configResp.Result.DefaultAgent != "pi" || configResp.Result.WorkspaceRoot == "" || configResp.Result.DataDir == "" {
		t.Fatalf("config response example: %+v", configResp.Result)
	}

	var suggestResp struct {
		Result model.SuggestBotResult `json:"result"`
	}
	readJSON(t, filepath.Join(examples, "jsonrpc-suggest-response.json"), &suggestResp)
	if suggestResp.Result.Name == "" || suggestResp.Result.Color == "" || suggestResp.Result.Workspace == "" {
		t.Fatalf("suggest response example: %+v", suggestResp.Result)
	}
}

func TestEventMarshalBotStatusAlwaysIncludesStatus(t *testing.T) {
	data, err := json.Marshal(model.Event{
		Type:   model.EventBotStatus,
		TS:     "2026-01-01T00:00:00.000Z",
		BotID:  "odela",
		Reason: "no_status",
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if !strings.Contains(string(data), `"status":null`) {
		t.Fatalf("bot.status event missing explicit null status: %s", data)
	}
	other, err := json.Marshal(model.Event{
		Type:  model.EventBotDeleted,
		TS:    "2026-01-01T00:00:00.000Z",
		BotID: "odela",
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if strings.Contains(string(other), `"status"`) {
		t.Fatalf("non-status event should omit status: %s", other)
	}
}

func TestContractErrorCodesAreUnique(t *testing.T) {
	codes := map[int]bool{
		model.CodeParseError: true, model.CodeInvalidRequest: true, model.CodeMethodNotFound: true,
		model.CodeInvalidParams: true, model.CodeInternalError: true, model.CodeBotNotFound: true,
		model.CodeMessageNotFound: true, model.CodeInvalidBotName: true, model.CodeInvalidColor: true,
		model.CodeNotAQuestion: true, model.CodeQuestionAnswered: true, model.CodeHCFailed: true,
	}
	if len(codes) != 12 {
		t.Fatalf("error code constants collide: %v", codes)
	}
}

func readJSON(t *testing.T, path string, dst any) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	if err := json.Unmarshal(data, dst); err != nil {
		t.Fatalf("parse %s: %v", path, err)
	}
}

func nonEmptyLines(data string) []string {
	out := []string{}
	for _, line := range strings.Split(data, "\n") {
		if strings.TrimSpace(line) != "" {
			out = append(out, line)
		}
	}
	return out
}

func linesContainNullStatus(line string) bool {
	return strings.Contains(line, `"status":null`)
}
