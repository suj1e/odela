package pi

import "testing"

func TestGetCommandsEmitsCatalog(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"c1","type":"response","command":"get_commands","success":true,"data":{"commands":[
			{"name":"/fix-tests","description":"Fix failing tests","source":"prompt","sourceInfo":{"source":"local","scope":"project"}},
			{"name":"skill:docs","source":"skill"}
		]}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"commands.updated"})
	updated, err := events[0].AsEventCommandsUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if len(updated.Commands) != 2 {
		t.Fatalf("commands = %+v", updated.Commands)
	}
	first := updated.Commands[0]
	if first.Name != "fix-tests" || first.Source != "prompt" {
		t.Fatalf("first command = %+v", first)
	}
	if first.Description == nil || *first.Description != "Fix failing tests" {
		t.Fatalf("description = %v", first.Description)
	}
	second := updated.Commands[1]
	if second.Name != "skill:docs" || second.Source != "skill" {
		t.Fatalf("second command = %+v", second)
	}
	if second.Description != nil {
		t.Fatalf("missing description decoded as %v", *second.Description)
	}
}

func TestGetCommandsFailureEmitsError(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"c1","type":"response","command":"get_commands","success":false,"error":"catalog unavailable"}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	errorEvent, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if errorEvent.Error.Message == "" {
		t.Fatal("empty error message")
	}
}

func TestEmptyCommandCatalogStillUpdates(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"c1","type":"response","command":"get_commands","success":true,"data":{"commands":[]}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"commands.updated"})
	updated, err := events[0].AsEventCommandsUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Commands == nil || len(updated.Commands) != 0 {
		t.Fatalf("commands = %v, want empty slice", updated.Commands)
	}
}
