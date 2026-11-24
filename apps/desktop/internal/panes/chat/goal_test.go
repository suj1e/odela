package chat

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type goalCall struct {
	op        protocol.CommandGoalOp
	objective string
}

// goalTestClient records goal commands and answers with fn. Send is still
// captured by the embedded captureClient, so a test can prove goal commands
// never go through the prompt path.
type goalTestClient struct {
	captureClient

	mu    sync.Mutex
	calls []goalCall
	fn    func(protocol.CommandGoalOp, string) (client.GoalResult, error)
}

func (c *goalTestClient) Goal(_ context.Context, op protocol.CommandGoalOp, objective string) (client.GoalResult, error) {
	c.mu.Lock()
	c.calls = append(c.calls, goalCall{op: op, objective: objective})
	fn := c.fn
	c.mu.Unlock()
	if fn != nil {
		return fn(op, objective)
	}
	return client.GoalResult{}, nil
}

func (c *goalTestClient) callCount() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.calls)
}

func (c *goalTestClient) lastCall(t *testing.T) goalCall {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.calls) == 0 {
		t.Fatal("no goal call captured")
	}
	return c.calls[len(c.calls)-1]
}

func waitGoal(t *testing.T, what string, fn func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if fn() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func waitGoalCall(t *testing.T, c *goalTestClient, want int) goalCall {
	t.Helper()
	waitGoal(t, "goal call", func() bool { return c.callCount() >= want })
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.calls[want-1]
}

func goalFixture(objective string, status protocol.GoalStatus) (protocol.Goal, protocol.GoalState) {
	now := time.Now()
	budget := 200000
	goal := protocol.Goal{
		Id: "goal-1", Objective: objective, Status: status,
		TokenBudget: &budget, CreatedAt: now, UpdatedAt: now,
	}
	state := protocol.GoalState{
		Enabled: status == protocol.GoalStatusActive,
		Goal:    goal,
		Mode:    protocol.GoalModeActive,
	}
	return goal, state
}

func goalEvent(t *testing.T, seq int, goal protocol.Goal, state protocol.GoalState) protocol.Event {
	t.Helper()
	return testEvent(t, func(e *protocol.Event) error {
		return e.FromEventGoalUpdated(protocol.EventGoalUpdated{
			Goal:            &goal,
			ProtocolVersion: protocol.V1,
			Seq:             seq,
			SessionId:       "session-1",
			State:           &state,
			Type:            protocol.EventTypeGoalUpdated,
		})
	})
}

func TestGoalCreateSendsGoalCommandWithoutPrompt(t *testing.T) {
	core := &goalTestClient{fn: func(_ protocol.CommandGoalOp, objective string) (client.GoalResult, error) {
		goal, state := goalFixture(objective, protocol.GoalStatusActive)
		return client.GoalResult{Goal: goal, State: state}, nil
	}}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("目标"); err != nil {
		t.Fatalf("open goal control: %v", err)
	}
	tt.Frame()
	field, ok := tt.AccessByRole(ui.RoleTextField, "目标描述")
	if !ok {
		t.Fatalf("texts %q have no goal objective field", tt.Texts())
	}
	tt.ClickAt(field.Bounds.X+field.Bounds.W/2, field.Bounds.Y+field.Bounds.H/2)
	tt.Type("Ship P1 parity")
	tt.Frame()
	if err := tt.Click("创建目标"); err != nil {
		t.Fatalf("create goal: %v", err)
	}

	call := waitGoalCall(t, core, 1)
	if call.op != protocol.GoalOpCreate || call.objective != "Ship P1 parity" {
		t.Fatalf("goal call = %+v", call)
	}
	if got := core.count(); got != 0 {
		t.Fatalf("goal create sent %d transcript commands, want 0", got)
	}
	waitGoal(t, "goal state", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.goal != nil && pane.goal.Status == protocol.GoalStatusActive
	})
	tt.Frame()
	for _, want := range []string{"当前目标", "Ship P1 parity", "进行中", "0 / 200.0k tok"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
}

func TestGoalPauseResumeDropFromControl(t *testing.T) {
	status := protocol.GoalStatusActive
	core := &goalTestClient{fn: func(op protocol.CommandGoalOp, _ string) (client.GoalResult, error) {
		switch op {
		case protocol.GoalOpPause:
			status = protocol.GoalStatusPaused
		case protocol.GoalOpResume:
			status = protocol.GoalStatusActive
		case protocol.GoalOpDrop:
			status = protocol.GoalStatusDropped
		}
		goal, state := goalFixture("Ship P1 parity", status)
		return client.GoalResult{Goal: goal, State: state}, nil
	}}
	pane := New(core, "session-1")
	defer pane.Close()
	initialGoal, initialState := goalFixture("Ship P1 parity", protocol.GoalStatusActive)
	applyTest(pane, goalEvent(t, 1, initialGoal, initialState))
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("目标 · 进行中"); err != nil {
		t.Fatalf("open goal control: %v", err)
	}
	tt.Frame()
	if err := tt.Click("暂停目标"); err != nil {
		t.Fatalf("pause goal: %v", err)
	}
	if call := waitGoalCall(t, core, 1); call.op != protocol.GoalOpPause {
		t.Fatalf("pause call = %+v", call)
	}
	waitGoal(t, "paused state", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.goal != nil && pane.goal.Status == protocol.GoalStatusPaused
	})
	tt.Frame()
	if !tt.HasText("已暂停") {
		t.Fatalf("texts %q missing paused state", tt.Texts())
	}

	if err := tt.Click("继续目标"); err != nil {
		t.Fatalf("resume goal: %v", err)
	}
	if call := waitGoalCall(t, core, 2); call.op != protocol.GoalOpResume {
		t.Fatalf("resume call = %+v", call)
	}
	waitGoal(t, "resumed state", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.goal != nil && pane.goal.Status == protocol.GoalStatusActive
	})
	tt.Frame()

	if err := tt.Click("放弃目标"); err != nil {
		t.Fatalf("drop goal: %v", err)
	}
	if call := waitGoalCall(t, core, 3); call.op != protocol.GoalOpDrop {
		t.Fatalf("drop call = %+v", call)
	}
	waitGoal(t, "dropped state", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.goal == nil
	})
	if got := core.count(); got != 0 {
		t.Fatalf("goal actions sent %d transcript commands, want 0", got)
	}
	tt.Frame()
	if tt.HasText("当前目标") {
		t.Fatalf("dropped goal still shows a card: %q", tt.Texts())
	}
}

func TestGoalUpdatedEventStatuses(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)

	active, activeState := goalFixture("Ship P1 parity", protocol.GoalStatusActive)
	applyTest(pane, goalEvent(t, 1, active, activeState))
	tt.Frame()
	for _, want := range []string{"当前目标", "Ship P1 parity", "进行中"} {
		if !tt.HasText(want) {
			t.Fatalf("active texts %q missing %q", tt.Texts(), want)
		}
	}

	paused, pausedState := goalFixture("Ship P1 parity", protocol.GoalStatusPaused)
	applyTest(pane, goalEvent(t, 2, paused, pausedState))
	tt.Frame()
	if !tt.HasText("已暂停") {
		t.Fatalf("paused texts %q missing state", tt.Texts())
	}

	complete, completeState := goalFixture("Ship P1 parity", protocol.GoalStatusComplete)
	completeState.Mode = protocol.GoalModeExiting
	reason := protocol.GoalModeReasonCompleted
	completeState.Reason = &reason
	applyTest(pane, goalEvent(t, 3, complete, completeState))
	tt.Frame()
	if !tt.HasText("已完成") {
		t.Fatalf("complete texts %q missing state", tt.Texts())
	}

	var clearedGoal protocol.Goal
	clearedState := protocol.GoalState{Enabled: false, Mode: protocol.GoalModeActive}
	applyTest(pane, goalEvent(t, 4, clearedGoal, clearedState))
	tt.Frame()
	if tt.HasText("当前目标") {
		t.Fatalf("cleared goal still shows a card: %q", tt.Texts())
	}
}

func TestGoalPendingAndErrorStatesAreVisible(t *testing.T) {
	release := make(chan struct{})
	core := &goalTestClient{fn: func(op protocol.CommandGoalOp, _ string) (client.GoalResult, error) {
		if op == protocol.GoalOpCreate {
			<-release
			return client.GoalResult{}, errors.New("core rejected the goal")
		}
		return client.GoalResult{}, nil
	}}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.goalDraft = "Ship P1 parity"
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("目标"); err != nil {
		t.Fatalf("open goal control: %v", err)
	}
	tt.Frame()
	if err := tt.Click("创建目标"); err != nil {
		t.Fatalf("create goal: %v", err)
	}
	waitGoalCall(t, core, 1)
	tt.Frame()
	if !tt.HasText("当前目标") || !tt.HasText("提交中…") {
		t.Fatalf("pending texts %q missing progress state", tt.Texts())
	}

	close(release)
	waitGoal(t, "goal error", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.goalErr != ""
	})
	tt.Frame()
	for _, want := range []string{"出错", "目标出错：core rejected the goal"} {
		if !tt.HasText(want) {
			t.Fatalf("error texts %q missing %q", tt.Texts(), want)
		}
	}
}
