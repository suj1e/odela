package session

import (
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestHostUiSnapshotKeepsStatusWidgetAndTitle(t *testing.T) {
	live := newLive(protocol.Session{Id: "s-host"}, nil, nil)
	for _, event := range []protocol.EventUiHost{
		{Type: protocol.EventTypeUiHost, SessionId: "s-host", Method: protocol.UiHostSetStatus, StatusKey: new("build"), StatusText: new("running")},
		{Type: protocol.EventTypeUiHost, SessionId: "s-host", Method: protocol.UiHostSetWidget, WidgetKey: new("build"), WidgetLines: &[]string{"line 1"}, WidgetPlacement: new(protocol.EventUiHostWidgetPlacementUiHostBelowEditor)},
		{Type: protocol.EventTypeUiHost, SessionId: "s-host", Method: protocol.UiHostSetTitle, Title: new("extension title")},
	} {
		var wrapped protocol.Event
		if err := wrapped.FromEventUiHost(event); err != nil {
			t.Fatal(err)
		}
		live.consume(wrapped)
	}

	snapshot := live.snapshot()
	if snapshot.HostUi == nil {
		t.Fatal("host ui missing from snapshot")
	}
	if snapshot.HostUi.Title == nil || *snapshot.HostUi.Title != "extension title" {
		t.Fatalf("title = %v", snapshot.HostUi.Title)
	}
	if snapshot.HostUi.Statuses == nil || (*snapshot.HostUi.Statuses)["build"] != "running" {
		t.Fatalf("statuses = %v", snapshot.HostUi.Statuses)
	}
	widget := (*snapshot.HostUi.Widgets)["build"]
	if len(widget.Lines) != 1 || widget.Placement != protocol.HostWidgetPlacementUiHostBelowEditor {
		t.Fatalf("widget = %+v", widget)
	}

	// Clearing a status and widget removes it from the snapshot.
	for _, event := range []protocol.EventUiHost{
		{Type: protocol.EventTypeUiHost, SessionId: "s-host", Method: protocol.UiHostSetStatus, StatusKey: new("build")},
		{Type: protocol.EventTypeUiHost, SessionId: "s-host", Method: protocol.UiHostSetWidget, WidgetKey: new("build")},
		{Type: protocol.EventTypeUiHost, SessionId: "s-host", Method: protocol.UiHostSetTitle},
	} {
		var wrapped protocol.Event
		if err := wrapped.FromEventUiHost(event); err != nil {
			t.Fatal(err)
		}
		live.consume(wrapped)
	}
	snapshot = live.snapshot()
	if snapshot.HostUi != nil {
		t.Fatalf("host ui should clear: %+v", snapshot.HostUi)
	}
}
