package chat

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// workingKind is the phase the running line shows. The line exists only while
// a turn is active, so it never has a resting state of its own.
type workingKind int

const (
	workingNone workingKind = iota
	workingThinking
	workingReplying
	workingTool
	workingWaiting
	workingStopping
)

// workingView is one frame of the running line above the composer: the phase,
// its text, and the tool card the line can jump to.
type workingView struct {
	kind      workingKind
	started   time.Time
	verb      string
	subject   string
	extra     int
	agents    int
	toolIndex int
}

// workingViewAt derives the running line from the live turn. It reads like
// composerBorderPhase: no separate animation state, just this turn's events.
func (p *Pane) workingViewAt(now time.Time) workingView {
	p.mu.Lock()
	defer p.mu.Unlock()
	view := workingView{kind: workingNone, toolIndex: -1}
	if !p.turnActive {
		return view
	}
	view.started = p.workingAt
	if view.started.IsZero() {
		view.started = now
	}
	view.agents = runningAgents(p.subagents)
	topic := workingTopic(p.entries)
	if len(p.pending) > 0 {
		view.kind = workingWaiting
		view.verb = i18n.T("等你确认…", "Waiting for you…")
		view.subject = truncate(strings.TrimSpace(p.pending[0].Title), 72)
		return view
	}
	if p.abortSent {
		view.kind = workingStopping
		view.verb = i18n.T("正在停止…", "Stopping…")
		view.subject = topic
		return view
	}
	index, running := lastRunningTool(p.entries)
	if index >= 0 {
		view.kind = workingTool
		view.toolIndex = index
		view.extra = running - 1
		// OMP names the step itself ("Reading release check main flow");
		// when present it is the whole line, not an add-on to a verb.
		if intent := strings.TrimSpace(p.entries[index].toolIntent); intent != "" {
			view.subject = truncate(intent, 72)
			return view
		}
		view.verb = toolWorkingVerb(p.entries[index].toolName)
		// Without an intent, name what the user asked for rather than the
		// file the tool happened to touch; the tool card keeps the path.
		view.subject = topic
		if view.subject == "" {
			view.subject = workingSubject(p.entries[index])
		}
		return view
	}
	if p.streamText >= 0 && p.streamThinking < 0 {
		view.kind = workingReplying
		view.verb = i18n.T("回复中…", "Replying…")
		view.subject = topic
		return view
	}
	view.kind = workingThinking
	view.verb = i18n.T("思考中…", "Thinking…")
	view.subject = topic
	return view
}

// workingTopic is the request this turn is serving: the newest thing the user
// said. It keeps the line about the work instead of about a file path.
func workingTopic(entries []entry) string {
	for i := len(entries) - 1; i >= 0; i-- {
		if entries[i].kind != entryUser {
			continue
		}
		line := strings.TrimSpace(firstLine(entries[i].text))
		if line == "" {
			continue
		}
		return truncate(line, 48)
	}
	return ""
}

// workingRow is the single running line above the composer: the working mark,
// the turn's elapsed time, and what the agent is doing right now. It follows
// the turn only; queued work between turns stays in the queue strip.
func (p *Pane) workingRow(c *ui.Context) {
	now := c.Now()
	view := p.workingViewAt(now)
	if view.kind == workingNone {
		return
	}
	reduce := c.Preferences().ReduceMotion || p.reducedMotionEnabled()
	elapsed := now.Sub(view.started)
	if elapsed < 0 {
		elapsed = 0
	}
	// Repaint exactly when the visible second changes; the breathing mark
	// drives its own frames and would otherwise repaint sixty times a second
	// for a string that changes once.
	tick := elapsed.Truncate(time.Second) + time.Second - elapsed
	if tick < 16*time.Millisecond {
		tick = 16 * time.Millisecond
	}
	alpha := float32(.9)
	if !reduce {
		alpha = .62 + .28*float32(.5+0.5*sinSeconds(now, 1.8))
	}
	shimmer, shimmerOn := workingShimmerFor(view.kind, elapsed, reduce)
	verbColor, subjectColor := colTertiary, colSecondary
	switch view.kind {
	case workingWaiting:
		verbColor, subjectColor = colWarning, colWarning
	case workingStopping:
		verbColor, subjectColor = colSecondary, colTertiary
	}
	ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
		ui.Column(c).WidthPercent(100).MaxWidth(820).Children(func() {
			row := ui.Row(c).FillWidth().Height(22).Padding(0, 2).Radius(6).
				Gap(8).AlignItems(ui.Center)
			row.Draw(func(paint *ui.Painter, _ ui.Rect) {
				if !reduce {
					paint.AnimationFrameRate(30)
					return
				}
				paint.After(tick)
			})
			row.Children(func() {
				mark := ui.Icon(c, shell.Glyph("sword")).Size(15, 15).
					TextColor(colPrime.Alpha(alpha))
				if shimmerOn {
					mark.Effect(shimmer)
				}
				ui.Text(c, workingElapsed(elapsed)).Font("monospace").FontSize(11).
					TextColor(colTertiary)
				ui.Box(c).Width(1).Height(12).Background(colBorderStrong)
				if view.verb != "" {
					verb := ui.Text(c, view.verb).FontSize(12).TextColor(verbColor)
					if shimmerOn {
						verb.Effect(shimmer)
					}
				}
				if view.subject != "" {
					ui.Text(c, view.subject).FontSize(12).TextColor(subjectColor).
						Grow(1).SingleLine().Ellipsis("…")
				} else {
					ui.Spacer(c).Grow(1)
				}
				if view.extra > 0 {
					ui.Text(c, fmt.Sprintf("+%d", view.extra)).FontSize(10).
						TextColor(colTertiary)
				}
				if view.agents > 0 {
					ui.Text(c, i18n.T(
						fmt.Sprintf("· %d 个子代理", view.agents),
						fmt.Sprintf("· %d agents", view.agents),
					)).FontSize(10).TextColor(colTertiary)
				}
			})
			if view.toolIndex >= 0 {
				row.Cursor(ui.CursorPointer).
					Label(strings.TrimSpace(view.verb + " " + view.subject))
				if row.Hovered() {
					row.Background(colHover)
				}
				if row.Clicked() {
					p.mu.Lock()
					p.scrollTo = view.toolIndex
					p.mu.Unlock()
					c.Invalidate()
				}
			}
		})
	})
}

// lastRunningTool returns the newest running tool entry and how many run at
// once. Parallel tools keep the newest one as the subject; the rest become a
// +N counter instead of a rotating line.
func lastRunningTool(entries []entry) (int, int) {
	index, running := -1, 0
	for i := len(entries) - 1; i >= 0; i-- {
		e := entries[i]
		if e.kind != entryTool || e.toolStatus != string(protocol.ToolStatusRunning) {
			continue
		}
		if index < 0 {
			index = i
		}
		running++
	}
	return index, running
}

func runningAgents(agents map[string]protocol.Subagent) int {
	count := 0
	for _, agent := range agents {
		if agent.Status == protocol.SubagentStatusRunning {
			count++
		}
	}
	return count
}

// workingSubject is the tool's subject, shortened to the tail of a path so a
// long absolute path never pushes the activity out of the line.
func workingSubject(e entry) string {
	subject := firstLine(strings.TrimSpace(toolSubject(e.toolInput)))
	if subject == "" {
		return ""
	}
	if strings.Contains(subject, "://") || strings.ContainsAny(subject, " \t") {
		return truncate(subject, 72)
	}
	parts := strings.FieldsFunc(subject, func(r rune) bool {
		return r == '/' || r == '\\'
	})
	if len(parts) > 3 {
		return "…/" + strings.Join(parts[len(parts)-3:], "/")
	}
	return truncate(subject, 72)
}

// toolWorkingVerb turns a tool name into what the agent is doing, not which
// tool ran: "Reading" answers the question the line exists for.
func toolWorkingVerb(name string) string {
	switch name {
	case "read":
		return i18n.T("读取", "Reading")
	case "edit":
		return i18n.T("编辑", "Editing")
	case "write":
		return i18n.T("写入", "Writing")
	case "bash", "terminal":
		return i18n.T("运行", "Running")
	case "grep", "glob":
		return i18n.T("搜索", "Searching")
	case "task", "wait":
		return i18n.T("等待", "Waiting on")
	case "todo":
		return i18n.T("更新待办", "Updating todos")
	case "browser":
		return i18n.T("浏览", "Browsing")
	case "ask":
		return i18n.T("询问", "Asking")
	default:
		return toolLabel(name)
	}
}

// workingElapsed renders a turn duration: 17s, 2m 17s, 1h 02m.
func workingElapsed(d time.Duration) string {
	if d < time.Second {
		return "0s"
	}
	if d < time.Minute {
		return fmt.Sprintf("%ds", int(d.Seconds()))
	}
	if d < time.Hour {
		return fmt.Sprintf("%dm %02ds", int(d.Minutes()), int(d.Seconds())%60)
	}
	return fmt.Sprintf("%dh %02dm", int(d.Hours()), int(d.Minutes())%60)
}
