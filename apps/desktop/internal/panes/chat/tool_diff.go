package chat

import (
	"os"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) toolDiffButton(c *ui.Context, e entry) {
	p.mu.Lock()
	diff := p.toolDiffs[e.toolID]
	open := p.diffOpen[e.toolID]
	p.mu.Unlock()
	if diff == nil || open == nil {
		return
	}
	button := ui.ButtonBase(c).Height(20).Padding(0, 5).Radius(4).
		AlignItems(ui.Center).Label(i18n.L("查看完整 diff"))
	button.Children(func() {
		ui.Text(c, i18n.L("查看完整 diff")).FontSize(9.5).TextColor(colTertiary)
	})
	if button.Clicked() {
		*open = true
		c.Invalidate()
	}
	ui.Modal(c, open, func() {
		ui.Column(c).Width(660).Padding(8).Gap(6).Radius(10).
			Background(colRaised).Border(1, colBorderStrong).Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Children(func() {
				ui.Text(c, i18n.L("修改前 / 修改后")).FontSize(10.5).Bold().TextColor(colText).Grow(1)
				p.mu.Lock()
				writable := p.diffWrite[e.toolID]
				p.mu.Unlock()
				if writable {
					if ui.Button(c, i18n.L("保存修改")).FontSize(10).Clicked() {
						p.saveDiff(e)
						*open = false
						p.requestFrame()
					}
				}
			})
			editor.DiffView(c, diff).Height(320).FillWidth()
		})
	})
}

func (p *Pane) saveDiff(e entry) {
	p.mu.Lock()
	diff := p.toolDiffs[e.toolID]
	path := p.diffPath[e.toolID]
	writable := p.diffWrite[e.toolID]
	p.mu.Unlock()
	if diff == nil || path == "" || !writable {
		return
	}
	mode := os.FileMode(0o644)
	if info, err := os.Stat(path); err == nil {
		mode = info.Mode().Perm()
	}
	_ = os.WriteFile(path, []byte(diff.New.String()), mode)
}

// editSnapshot returns the full before/after texts OMP reports for an edit.
// Only those results are safe to write back after hunk review; partial input
// old_string/new_string pairs are a preview, not the whole file.
func editSnapshot(tool protocol.Tool) (oldText, newText, path string, writable bool) {
	if tool.Result == nil {
		return "", "", "", false
	}
	details, ok := (*tool.Result)["details"].(map[string]interface{})
	if !ok {
		return "", "", "", false
	}
	old, hasOld := details["oldText"].(string)
	newValue, hasNew := details["newText"].(string)
	if !hasOld && !hasNew {
		return "", "", "", false
	}
	path = stringValue(details, "path")
	if path == "" {
		path = stringValue(derefObject(tool.Input), "path", "file")
	}
	return old, newValue, path, hasNew && path != ""
}
