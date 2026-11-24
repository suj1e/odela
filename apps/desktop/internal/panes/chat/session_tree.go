package chat

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// sessionTreeClient is the session-tree surface of the transport. CoreClient
// stays narrow; chat asserts this on the concrete client, as it does for goal
// and btw. Harnesses that do not implement the commands simply do not satisfy
// it, and the control then reports that instead of hanging.
type sessionTreeClient interface {
	SessionTree(ctx context.Context) (protocol.SessionTree, error)
	SessionBranch(ctx context.Context, entryID string) error
	SessionFork(ctx context.Context, entryID string) error
	SessionNavigate(ctx context.Context, entryID string, summarize bool, instructions string) error
	SessionLabel(ctx context.Context, entryID, label string) error
}

func (p *Pane) treeClient() (sessionTreeClient, bool) {
	p.mu.Lock()
	c := p.client
	p.mu.Unlock()
	if c == nil {
		return nil, false
	}
	tc, ok := c.(sessionTreeClient)
	return tc, ok
}

// treeSupported hides the control when a harness explicitly lacks a session
// tree. An absent capability (old core) keeps the control visible and lets the
// command response report the truth.
func (p *Pane) treeSupported() bool {
	p.mu.Lock()
	capabilities := p.capabilities
	p.mu.Unlock()
	return capabilities == nil || capabilities.SessionTree
}

// treeCapabilitiesLocked reports which mutations the live harness advertises.
func (p *Pane) treeCapabilitiesLocked() (branch, fork bool) {
	capabilities := p.capabilities
	if capabilities == nil {
		return true, true
	}
	return capabilities.Branch, capabilities.Fork
}

// treeControl is the compact composer-row entry to the session tree.
func (p *Pane) treeControl(c *ui.Context) {
	if !p.treeSupported() {
		return
	}
	p.mu.Lock()
	open := p.treeOpen
	count := len(p.treeEntries)
	p.mu.Unlock()

	label := i18n.T("树", "Tree")
	if count > 0 {
		label = fmt.Sprintf("%s %d", label, count)
	}
	b := ui.ButtonBase(c).Height(20).Padding(0, 6).Radius(5).
		Border(1, colBorderStrong).Background(colSubtle).
		AlignItems(ui.Center).Gap(4).Label("Session tree")
	if open {
		b.Border(1, colFocus)
	}
	b.Children(func() {
		ui.Icon(c, shell.Glyph("branch")).Size(10, 10).TextColor(colTertiary)
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary).SingleLine()
	})
	if b.Clicked() {
		p.mu.Lock()
		p.treeOpen = !p.treeOpen
		opened := p.treeOpen
		p.mu.Unlock()
		if opened {
			p.loadSessionTree()
		}
		c.Invalidate()
	}
	p.treePopover(c, b)
}

func (p *Pane) treePopover(c *ui.Context, anchor ui.Element) {
	ui.Popover(c, anchor, &p.treeOpen, func() {
		p.mu.Lock()
		entries := append([]protocol.SessionEntry(nil), p.treeEntries...)
		leaf := p.treeLeaf
		selected := p.treeSelected
		loading := p.treeLoading
		busy := p.treeBusy
		errText := p.treeErr
		labelEdit := p.treeLabelEdit
		branchOK, forkOK := p.treeCapabilitiesLocked()
		p.mu.Unlock()

		panel := ui.Column(c).Width(392).MaxHeight(440).Padding(10).Gap(7).Radius(12).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
				ui.Icon(c, shell.Glyph("branch")).Size(11, 11).TextColor(colPrime)
				ui.Text(c, i18n.T("会话树", "Session tree")).FontSize(11).Bold().
					TextColor(colText)
				if loading || busy {
					ui.Text(c, i18n.T("处理中…", "Working…")).FontSize(9.5).
						TextColor(colTertiary)
				}
				ui.Spacer(c).Grow(1)
				ui.Text(c, fmt.Sprintf("%d", len(entries))).Font("monospace").
					FontSize(9.5).TextColor(colTertiary)
			})
			ui.Text(c, i18n.T("当前叶子：", "Active leaf: ")+treeEntryName(entries, leaf)).
				FontSize(9.5).TextColor(colTertiary).SingleLine().Ellipsis("…")

			if errText != "" {
				ui.Text(c, errText).FontSize(9.5).TextColor(colDanger).FillWidth()
				retry := ui.ButtonBase(c).Height(20).Padding(0, 7).Radius(5).
					Border(1, colBorder).Background(colSubtle).
					AlignItems(ui.Center).Label(i18n.T("重试", "Retry"))
				retry.Children(func() {
					ui.Text(c, i18n.T("重试", "Retry")).FontSize(10).
						TextColor(colSecondary)
				})
				if retry.Clicked() {
					p.loadSessionTree()
				}
			}

			ui.Box(c).FillWidth().Height(1).Background(colBorder)

			switch {
			case len(entries) == 0 && loading:
				ui.Text(c, i18n.T("加载会话条目…", "Loading session entries…")).
					FontSize(10).TextColor(colTertiary)
			case len(entries) == 0:
				ui.Text(c, i18n.T("暂无会话条目", "No session entries")).
					FontSize(10).TextColor(colTertiary)
			default:
				p.treeEntryList(c, entries, leaf, selected)
			}

			if selected != "" {
				p.treeFooter(c, entries, selected, leaf, labelEdit, branchOK, forkOK, busy)
			}
		})
	})
}

func (p *Pane) treeEntryList(c *ui.Context, entries []protocol.SessionEntry, leaf, selected string) {
	ui.Scroll(c).FillWidth().MaxHeight(250).Children(func() {
		ui.Column(c).FillWidth().Gap(2).Children(func() {
			for _, entry := range entries {
				entry := entry
				b := ui.ButtonBase(c).FillWidth().Height(34).Padding(0, 6).Radius(6).
					AlignItems(ui.Center).Gap(7).Label("Tree entry " + entry.Id)
				b.Children(func() {
					color := colBorder
					if entry.Id == leaf {
						color = colPrime
					}
					ui.Box(c).Size(6, 6).Radius(999).Background(color)
					kind := strings.TrimSpace(entry.Kind)
					if kind == "" {
						kind = "entry"
					}
					ui.Text(c, kind).Font("monospace").FontSize(9).
						TextColor(colTertiary).Width(58).SingleLine()
					ui.Column(c).Gap(1).Grow(1).Children(func() {
						if entry.Label != nil && strings.TrimSpace(*entry.Label) != "" {
							ui.Text(c, strings.TrimSpace(*entry.Label)).FontSize(10.5).
								Bold().TextColor(colText).SingleLine().Ellipsis("…")
							ui.Text(c, treeEntryPreview(entry)).FontSize(9.5).
								TextColor(colTertiary).SingleLine().Ellipsis("…")
						} else {
							ui.Text(c, treeEntryPreview(entry)).FontSize(10.5).
								TextColor(colSecondary).SingleLine().Ellipsis("…")
						}
					})
					if entry.Id == leaf {
						ui.Text(c, i18n.T("当前", "Active")).FontSize(8.5).
							TextColor(colPrime)
					}
				})
				switch {
				case entry.Id == selected:
					b.Background(colSelected)
				case b.Hovered():
					b.Background(colHover)
				}
				if b.Clicked() {
					p.mu.Lock()
					p.treeSelected = entry.Id
					p.treeLabelEdit = ""
					p.treeLabelDraft = ""
					p.mu.Unlock()
					c.Invalidate()
				}
			}
		})
	})
}

func (p *Pane) treeFooter(c *ui.Context, entries []protocol.SessionEntry, selected, leaf, labelEdit string, branchOK, forkOK, busy bool) {
	entry, _ := treeFindEntry(entries, selected)
	ui.Box(c).FillWidth().Height(1).Background(colBorder)
	ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(6).Children(func() {
		ui.Text(c, i18n.T("已选：", "Selected: ")+treeEntryName(entries, selected)).
			FontSize(9.5).TextColor(colTertiary).SingleLine().Ellipsis("…")
		if leaf == selected {
			ui.Text(c, i18n.T("（当前叶子）", "(active leaf)")).FontSize(9).
				TextColor(colPrime)
		}
	})

	if labelEdit == selected {
		ui.TextInput(c, &p.treeLabelDraft).FillWidth().FontSize(11).
			Placeholder(i18n.T("标签名称，留空即清除", "Label name, empty clears")).
			Label(i18n.T("标签名称", "Label name"))
		ui.Row(c).FillWidth().Gap(5).Children(func() {
			save := treeActionButton(c, i18n.T("保存标签", "Save label"), busy)
			if save.Clicked() && !busy {
				p.treeLabel(selected, p.treeLabelDraft)
			}
			cancel := treeActionButton(c, i18n.T("取消", "Cancel"), false)
			if cancel.Clicked() {
				p.mu.Lock()
				p.treeLabelEdit = ""
				p.treeLabelDraft = ""
				p.mu.Unlock()
				c.Invalidate()
			}
		})
		return
	}

	ui.Row(c).FillWidth().Gap(5).Wrap().Children(func() {
		if branchOK {
			if choose := treeActionButton(c, i18n.T("分支", "Branch"), busy); choose.Clicked() && !busy {
				p.treeBranch(selected)
			}
		}
		if forkOK {
			if choose := treeActionButton(c, i18n.T("分叉", "Fork"), busy); choose.Clicked() && !busy {
				p.treeFork(selected)
			}
		}
		if branchOK {
			if choose := treeActionButton(c, i18n.T("标签", "Label"), busy); choose.Clicked() && !busy {
				p.mu.Lock()
				p.treeLabelEdit = selected
				p.treeLabelDraft = ""
				if entry.Label != nil {
					p.treeLabelDraft = strings.TrimSpace(*entry.Label)
				}
				p.mu.Unlock()
				c.Invalidate()
			}
			ui.Checkbox(c, &p.treeSummarize, i18n.T("压缩摘要", "Summarize")).FontSize(9.5)
			if choose := treeActionButton(c, i18n.T("跳转", "Navigate"), busy); choose.Clicked() && !busy {
				p.treeNavigate(selected, p.treeSummarize)
			}
		}
	})

	if !branchOK {
		ui.Text(c, i18n.T("当前 harness 不支持分支、跳转或标签",
			"This harness does not support branch, navigate or label")).
			FontSize(9).TextColor(colTertiary).FillWidth()
	}
	if !forkOK {
		ui.Text(c, i18n.T("当前 harness 不支持分叉",
			"This harness does not support forking")).
			FontSize(9).TextColor(colTertiary).FillWidth()
	}
}

func treeActionButton(c *ui.Context, label string, disabled bool) ui.Element {
	b := ui.ButtonBase(c).Height(22).Padding(0, 8).Radius(6).
		Border(1, colBorder).Background(colSubtle).
		AlignItems(ui.Center).Label(label)
	b.Children(func() {
		ui.Text(c, label).FontSize(10).TextColor(colSecondary).SingleLine()
	})
	if disabled {
		b.Disabled(true)
	}
	return b
}

func treeFindEntry(entries []protocol.SessionEntry, id string) (protocol.SessionEntry, bool) {
	for _, entry := range entries {
		if entry.Id == id {
			return entry, true
		}
	}
	return protocol.SessionEntry{}, false
}

func treeEntryName(entries []protocol.SessionEntry, id string) string {
	entry, ok := treeFindEntry(entries, id)
	if !ok {
		return "—"
	}
	if entry.Label != nil && strings.TrimSpace(*entry.Label) != "" {
		return strings.TrimSpace(*entry.Label)
	}
	return treeEntryPreview(entry)
}

func treeEntryPreview(entry protocol.SessionEntry) string {
	if entry.Text == nil {
		if entry.Id != "" {
			return entry.Id
		}
		return "—"
	}
	return firstLine(*entry.Text)
}

// loadSessionTree fetches the full tree. It never blocks the UI thread and a
// failed command surfaces in the popover instead of leaving it spinning.
func (p *Pane) loadSessionTree() {
	tc, ok := p.treeClient()
	if !ok {
		p.mu.Lock()
		p.treeErr = i18n.T("当前 harness 不支持会话树", "This harness does not support a session tree")
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	p.mu.Lock()
	if p.treeLoading {
		p.mu.Unlock()
		return
	}
	p.treeLoading = true
	p.treeErr = ""
	p.mu.Unlock()
	p.requestFrame()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		tree, err := tc.SessionTree(ctx)
		p.mu.Lock()
		p.treeLoading = false
		if err != nil {
			p.treeErr = err.Error()
			p.mu.Unlock()
			p.requestFrame()
			return
		}
		p.treeEntries = append([]protocol.SessionEntry(nil), tree.Entries...)
		p.treeLeaf = ""
		if tree.LeafId != nil {
			p.treeLeaf = *tree.LeafId
		}
		p.treeLoaded = true
		if _, ok := treeFindEntry(p.treeEntries, p.treeSelected); !ok {
			p.treeSelected = p.treeLeaf
			if p.treeSelected == "" && len(p.treeEntries) > 0 {
				p.treeSelected = p.treeEntries[0].Id
			}
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

func (p *Pane) treeBranch(entryID string) {
	p.runTreeAction("branch", func(ctx context.Context, tc sessionTreeClient) error {
		return tc.SessionBranch(ctx, entryID)
	})
}

func (p *Pane) treeFork(entryID string) {
	p.runTreeAction("fork", func(ctx context.Context, tc sessionTreeClient) error {
		return tc.SessionFork(ctx, entryID)
	})
}

func (p *Pane) treeNavigate(entryID string, summarize bool) {
	p.runTreeAction("navigate", func(ctx context.Context, tc sessionTreeClient) error {
		return tc.SessionNavigate(ctx, entryID, summarize, "")
	})
}

func (p *Pane) treeLabel(entryID, label string) {
	p.runTreeAction("label", func(ctx context.Context, tc sessionTreeClient) error {
		return tc.SessionLabel(ctx, entryID, label)
	})
}

// runTreeAction is the one path for branch, fork, navigate and label. Command
// errors stay in the popover so an unsupported adapter never hides a hang.
func (p *Pane) runTreeAction(operation string, work func(context.Context, sessionTreeClient) error) {
	tc, ok := p.treeClient()
	if !ok {
		p.mu.Lock()
		p.treeErr = i18n.T("当前 harness 不支持会话树", "This harness does not support a session tree")
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	p.mu.Lock()
	if p.treeBusy {
		p.mu.Unlock()
		return
	}
	p.treeBusy = true
	p.treeErr = ""
	p.mu.Unlock()
	p.requestFrame()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		err := work(ctx, tc)
		p.mu.Lock()
		p.treeBusy = false
		if err != nil {
			p.treeErr = i18n.T("操作失败：", "Action failed: ") + err.Error()
		} else if operation == "label" {
			p.treeLabelEdit = ""
			p.treeLabelDraft = ""
		}
		p.mu.Unlock()
		p.requestFrame()
		if err == nil {
			p.loadSessionTree()
		}
	}()
}
