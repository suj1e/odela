package onboarding

import (
	"fmt"
	"time"

	"github.com/egoist/mygo/ui"
)

// Step is one page of the welcome flow.
type Step struct {
	Title string
	Body  string
}

var steps = []Step{
	{
		Title: "本地优先",
		Body:  "odela 在你的电脑上运行。代码、会话与工具调用默认不离开本机，只有你明确连接的服务才会收到内容。",
	},
	{
		Title: "会话由 core 持久化",
		Body:  "core 持有会话与 harness 进程。关闭窗口不会结束会话；重新打开时，desktop 会 attach 回同一个会话继续。",
	},
	{
		Title: "OMP 与 Pi",
		Body:  "内置 OMP 与 Pi 两个 adapter，用同一套 workspace 协议驱动。harness 通过 odela --skills 发现 desktop 的能力。",
	},
}

// Flow is the first-run welcome view. It owns only navigation and completion;
// the shell decides whether to show it by asking the store's ShouldShow.
type Flow struct {
	store *Store
	state State

	step int
	done bool

	status    string
	statusErr bool
}

// NewFlow returns a flow backed by store. A read error is shown inside the
// flow instead of blocking startup; the user can still finish, and a failed
// write is reported rather than claiming completion.
func NewFlow(store *Store) *Flow {
	f := &Flow{store: store, state: Default()}
	if store == nil {
		f.status = "未配置引导状态存储，完成状态不会保存"
		f.statusErr = true
		return f
	}
	st, err := store.Load()
	if err != nil {
		f.status = "读取引导状态失败：" + err.Error()
		f.statusErr = true
		return f
	}
	f.state = st
	f.done = st.Completed
	return f
}

// Step reports the current step index.
func (f *Flow) Step() int { return f.step }

// Done reports whether the flow has completed.
func (f *Flow) Done() bool { return f.done }

// State returns the persisted state the flow last loaded or wrote.
func (f *Flow) State() State { return f.state }

// Complete marks the flow finished and persists it. It is idempotent.
func (f *Flow) Complete() error {
	if f.done {
		return nil
	}
	st := f.state
	st.Version = Version
	st.Completed = true
	st.CompletedAt = time.Now().UTC()
	if f.store != nil {
		if err := f.store.Save(st); err != nil {
			return err
		}
	}
	f.state = st
	f.done = true
	return nil
}

// View renders the welcome flow.
func (f *Flow) View(c *ui.Context) {
	t := c.Theme()
	ui.Column(c).Fill().Padding(40).Gap(16).Children(func() {
		ui.Text(c, "欢迎使用 odela").FontSize(26).Bold()

		if f.done {
			ui.Text(c, "引导已完成").FontSize(17).Bold()
			ui.Text(c, "你可以在设置里随时调整语言、外观与提醒。").
				TextColor(t.TextMuted)
			f.statusLine(c)
			return
		}

		step := steps[f.step]
		ui.Text(c, fmt.Sprintf("第 %d / %d 步", f.step+1, len(steps))).
			FontSize(12).TextColor(t.TextMuted)
		ui.Divider(c)
		ui.Text(c, step.Title).FontSize(20).Bold()
		ui.Text(c, step.Body).FontSize(15).TextColor(t.TextMuted)

		ui.Column(c).Grow(1)
		ui.Row(c).FillWidth().Gap(10).Children(func() {
			if ui.Button(c, "跳过引导").Label("跳过引导").Clicked() {
				f.finish(c)
			}
			ui.Row(c).Grow(1)
			if f.step > 0 {
				if ui.Button(c, "上一步").Label("上一步").Clicked() {
					f.step--
					c.Invalidate()
				}
			}
			if f.step < len(steps)-1 {
				if ui.Button(c, "下一步").Label("下一步").Clicked() {
					f.step++
					c.Invalidate()
				}
			} else if ui.Button(c, "开始使用").Label("开始使用").Clicked() {
				f.finish(c)
			}
		})
		f.statusLine(c)
	})
}

func (f *Flow) finish(c *ui.Context) {
	if err := f.Complete(); err != nil {
		f.status = "保存引导状态失败：" + err.Error()
		f.statusErr = true
		c.Invalidate()
		return
	}
	f.status = ""
	f.statusErr = false
	c.Invalidate()
}

func (f *Flow) statusLine(c *ui.Context) {
	if f.status == "" {
		return
	}
	color := c.Theme().TextMuted
	if f.statusErr {
		color = c.Theme().Danger
	}
	ui.Text(c, f.status).FontSize(12).TextColor(color)
}
