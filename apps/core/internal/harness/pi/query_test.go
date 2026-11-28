package pi

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSessionQueryStatsAppliesUsage(t *testing.T) {
	process, collector := newWritableProcess(t)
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

	request := waitOutboundFrame(t, collector, "get_session_stats")
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("stats request has no id")
	}
	feed(t, process, `{"id":"`+id+`","type":"response","command":"get_session_stats","success":true,"data":{"messageCount":4,"contextUsage":{"tokens":1200,"contextWindow":200000,"percent":0.6}}}`)

	select {
	case result := <-done:
		if result["messageCount"] != float64(4) {
			t.Fatalf("result = %v", result)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("query timed out")
	}
	process.mu.Lock()
	usage := process.state.ContextUsage
	process.mu.Unlock()
	if usage == nil || usage.Tokens != 1200 {
		t.Fatalf("context usage = %+v", usage)
	}
}
