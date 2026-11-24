package chat

import (
	"sort"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/markdown"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// recapButton sits in the composer meta row. It asks the fixed recap question
// without touching the prompt draft or queue.
func (p *Pane) recapButton(c *ui.Context) {
	p.mu.Lock()
	disabled := p.capabilities != nil && !p.capabilities.Btw
	busy := p.btwAsking
	p.mu.Unlock()
	label := i18n.T("回顾", "Recap")
	b := ui.ButtonBase(c).Height(20).Padding(0, 7).Radius(5).
		Border(1, colBorderStrong).Background(colSubtle).
		AlignItems(ui.Center).Gap(4).Label(label)
	b.Children(func() {
		ui.Icon(c, shell.Glyph("bolt")).Size(10, 10).TextColor(colPrime)
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary)
	})
	if disabled || busy {
		b.Disabled(true)
	}
	if b.Clicked() {
		p.askBtw(btwRecapQuestion, "")
		c.Invalidate()
	}
}

// btwHistoryButton opens the recap card on its history list without asking a
// new question, so a session's earlier side questions stay reachable.
func (p *Pane) btwHistoryButton(c *ui.Context) {
	p.mu.Lock()
	disabled := p.capabilities != nil && !p.capabilities.Btw
	p.mu.Unlock()
	label := i18n.T("历史", "History")
	b := ui.ButtonBase(c).Height(20).Padding(0, 7).Radius(5).
		Border(1, colBorderStrong).Background(colSubtle).
		AlignItems(ui.Center).Label(label)
	b.Children(func() {
		ui.Icon(c, shell.Glyph("list")).Size(10, 10).TextColor(colTertiary)
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary)
	})
	if disabled {
		b.Disabled(true)
	}
	if b.Clicked() {
		p.mu.Lock()
		p.btwHistoryOpen = true
		p.btwOpen = true
		p.mu.Unlock()
		p.loadBtwHistory()
		c.Invalidate()
	}
}

// btwCard is the compact side-question surface above the composer. It is
// independent of transcript entries, so streaming answers never disturb the
// turn or queue UI.
func (p *Pane) btwCard(c *ui.Context) {
	p.mu.Lock()
	records := append([]protocol.BtwRecord(nil), p.btwRecords...)
	live := make(map[string]string, len(p.btwLive))
	for id, text := range p.btwLive {
		live[id] = text
	}
	selectedID := p.btwSelected
	open := p.btwOpen
	historyOpen := p.btwHistoryOpen
	asking := p.btwAsking
	errText := p.btwErr
	historyErr := p.btwHistoryErr
	p.mu.Unlock()
	if len(records) == 0 && !asking && errText == "" && !historyOpen {
		return
	}

	record, found := btwSelectedRecord(records, selectedID)
	answer := btwRecordText(record, live[record.Id])
	status := record.Status
	if !found {
		status = ""
	}
	ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
		ui.Column(c).WidthPercent(100).MaxWidth(760).Children(func() {
			card := ui.Column(c).FillWidth().Padding(7, 9).Radius(10).Gap(5).
				Background(colCard).Border(1, colBorder)
			card.Children(func() {
				ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
					ui.Icon(c, shell.Glyph("bolt")).Size(11, 11).TextColor(colPrime)
					ui.Text(c, i18n.T("回顾", "Recap")).FontSize(10.5).Bold().
						TextColor(colSecondary)
					if found && status != "" {
						btwStatusChip(c, status)
					} else if asking {
						btwStatusChipText(c, i18n.T("请求中…", "Asking…"), colWarning)
					}
					ui.Spacer(c).Grow(1)
					if len(records) > 0 || historyOpen {
						historyLabel := i18n.T("历史", "History")
						if historyOpen {
							historyLabel = i18n.T("隐藏历史", "Hide history")
						}
						btwCardButton(c, historyLabel, func() {
							p.mu.Lock()
							p.btwHistoryOpen = !p.btwHistoryOpen
							opening := p.btwHistoryOpen
							p.mu.Unlock()
							if opening {
								p.loadBtwHistory()
							}
							c.Invalidate()
						})
					}
					if found && status == protocol.BtwStatusRunning {
						btwCardButton(c, i18n.T("取消回顾", "Cancel recap"), func() {
							p.cancelBtw(record.Id)
							c.Invalidate()
						})
					}
					if found && status != protocol.BtwStatusRunning {
						btwCardButton(c, i18n.T("追问", "Follow up"), func() {
							p.askBtw(btwFollowUpQuestion, record.Id)
							c.Invalidate()
						})
					}
					toggle := ui.ButtonBase(c).Size(18, 18).Radius(4).
						AlignItems(ui.Center).Justify(ui.Center).Label("Toggle recap")
					toggle.Children(func() {
						icon := ui.Icon(c, shell.Glyph("caret")).Size(9, 9).TextColor(colTertiary)
						if open {
							icon.Rotate(90)
						}
					})
					if toggle.Hovered() {
						toggle.Background(colHover)
					}
					if toggle.Clicked() {
						p.mu.Lock()
						p.btwOpen = !p.btwOpen
						p.mu.Unlock()
						c.Invalidate()
					}
				})

				if !open {
					return
				}
				if found && strings.TrimSpace(record.Question) != "" {
					ui.Text(c, record.Question).FontSize(10.5).
						TextColor(colTertiary).FillWidth()
				}
				switch {
				case answer != "":
					markdown.View(c, answer, nil).FillWidth()
				case found && status == protocol.BtwStatusRunning:
					ui.Text(c, i18n.T("正在整理回顾…", "Writing the recap…")).
						FontSize(11.5).TextColor(colTertiary)
				case !found && asking:
					ui.Text(c, i18n.T("正在整理回顾…", "Writing the recap…")).
						FontSize(11.5).TextColor(colTertiary)
				}
				if found && record.Error != nil && strings.TrimSpace(*record.Error) != "" {
					ui.Text(c, *record.Error).FontSize(11.5).TextColor(colDanger).
						FillWidth()
				}
				if errText != "" {
					ui.Text(c, i18n.T("回顾失败：", "Recap failed: ")+errText).
						FontSize(11.5).TextColor(colDanger).FillWidth()
				}
				if historyOpen {
					btwHistoryList(c, p, records, selectedID, historyErr)
				}
			})
		})
	})
}

func btwHistoryList(c *ui.Context, p *Pane, records []protocol.BtwRecord, selectedID, errText string) {
	ui.Box(c).FillWidth().Height(1).Background(colBorder)
	if errText != "" {
		ui.Text(c, i18n.T("历史加载失败：", "Could not load history: ")+errText).
			FontSize(10.5).TextColor(colDanger).FillWidth()
		return
	}
	if len(records) == 0 {
		ui.Text(c, i18n.T("暂无回顾记录", "No recaps yet")).FontSize(10.5).
			TextColor(colTertiary)
		return
	}
	now := time.Now()
	list := append([]protocol.BtwRecord(nil), records...)
	sort.SliceStable(list, func(i, j int) bool {
		return list[i].UpdatedAt.After(list[j].UpdatedAt)
	})
	for _, record := range list {
		row := ui.ButtonBase(c).FillWidth().Padding(3, 4).Radius(5).Gap(6).
			AlignItems(ui.Center).Label(i18n.T("回顾记录", "Recap record") + " " + record.Id)
		if record.Id == selectedID {
			row.Background(colHover)
		}
		row.Children(func() {
			ui.Box(c).Size(5, 5).Radius(999).Background(btwStatusColor(record.Status))
			text := strings.TrimSpace(record.Question)
			if text == "" {
				text = i18n.T("未命名回顾", "Untitled recap")
			}
			ui.Text(c, firstLine(text)).FontSize(10.5).TextColor(colSecondary).
				Grow(1).SingleLine().Ellipsis("…")
			if updated := relativeTime(record.UpdatedAt, now); updated != "" {
				ui.Text(c, updated).FontSize(9.5).TextColor(colTertiary)
			}
			ui.Text(c, btwStatusLabel(record.Status)).FontSize(9.5).
				TextColor(btwStatusColor(record.Status))
		})
		if row.Hovered() && record.Id != selectedID {
			row.Background(colHover)
		}
		if row.Clicked() {
			p.selectBtw(record.Id)
			c.Invalidate()
		}
	}
}

func btwCardButton(c *ui.Context, label string, onClick func()) {
	b := ui.ButtonBase(c).Height(18).Padding(0, 5).Radius(4).
		AlignItems(ui.Center).Label(label)
	b.Children(func() {
		ui.Text(c, label).FontSize(9.5).TextColor(colTertiary)
	})
	if b.Hovered() {
		b.Background(colHover)
	}
	if b.Clicked() {
		onClick()
	}
}

func btwStatusChip(c *ui.Context, status protocol.BtwRecordStatus) {
	btwStatusChipText(c, btwStatusLabel(status), btwStatusColor(status))
}

func btwStatusChipText(c *ui.Context, label string, color ui.Color) {
	ui.Row(c).Height(16).Padding(0, 5).Radius(999).Background(colSelected).
		Gap(4).AlignItems(ui.Center).Children(func() {
		ui.Box(c).Size(4, 4).Radius(999).Background(color)
		ui.Text(c, label).FontSize(9.5).TextColor(color)
	})
}
