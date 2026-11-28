package omp

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSessionQueryCorrelatesStats(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)
	done := make(chan map[string]interface{}, 1)
	go func() {
		result, err := process.SessionQuery(context.Background(), protocol.CommandSessionQuery{
			Op: protocol.SessionQueryStats,
		})
		if err != nil {
			t.Errorf("SessionQuery: %v", err)
			return
		}
		done <- result
	}()

	sent := waitOutbound(t, outbound)
	if sent["type"] != "get_session_stats" || sent["id"] == "" {
		t.Fatalf("stats frame = %v", sent)
	}
	id, _ := sent["id"].(string)
	writeFrame(t, input, `{"type":"response","id":"`+id+`","command":"get_session_stats","success":true,"data":{"tokens":1200,"messages":4}}`)

	select {
	case result := <-done:
		if result["tokens"] != float64(1200) {
			t.Fatalf("result = %v", result)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("query timed out")
	}
}

func TestSessionQueryExportUsesOutputPath(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)
	output := "/tmp/session.html"
	done := make(chan error, 1)
	go func() {
		_, err := process.SessionQuery(context.Background(), protocol.CommandSessionQuery{
			Op:         protocol.SessionQueryExport,
			OutputPath: &output,
		})
		done <- err
	}()

	sent := waitOutbound(t, outbound)
	if sent["type"] != "export_html" || sent["outputPath"] != output {
		t.Fatalf("export frame = %v", sent)
	}
	id, _ := sent["id"].(string)
	writeFrame(t, input, `{"type":"response","id":"`+id+`","command":"export_html","success":true,"data":{"path":"`+output+`"}}`)
	if err := <-done; err != nil {
		t.Fatalf("export: %v", err)
	}
}
