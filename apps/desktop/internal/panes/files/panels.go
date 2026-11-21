package files

import (
	"fmt"

	"github.com/egoist/mygo/ui"

	"github.com/egoist/mygo/ui/editor"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// editorPanel is the real editing surface: save, the buffer, and its diff.
func (p *Pane) editorPanel(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().FillHeight().Children(func() {
		p.toolbar(c)
		if p.showDiff && p.diff != nil {
			editor.DiffView(c, p.diff).Grow(1).FillWidth()
			return
		}
		editor.View(c, p.state).Grow(1).FillWidth()
	})
}

func (p *Pane) toolbar(c *ui.Context) {
	ui.Row(c).FillWidth().Padding(6, 10).Gap(6).AlignItems(ui.Center).
		BorderWidth(0, 0, 1, 0).BorderColor(colBorder).Children(func() {
		if p.action(c, i18n.L("文件")) {
			p.showTree = true
			c.Invalidate()
		}
		ui.Text(c, p.rel(p.openPath)).FontSize(10.5).TextColor(colTextTertiary)
		ui.Spacer(c).Grow(1)
		if p.showDiff {
			if p.action(c, i18n.L("编辑")) {
				p.showDiff = false
				c.Invalidate()
			}
			layout := i18n.L("并排")
			if p.diff != nil && p.diff.Layout == editor.DiffUnified {
				layout = i18n.L("统一")
			}
			if p.action(c, "视图："+layout) {
				if p.diff != nil {
					if p.diff.Layout == editor.DiffSplit {
						p.diff.Layout = editor.DiffUnified
					} else {
						p.diff.Layout = editor.DiffSplit
					}
				}
				c.Invalidate()
			}
			return
		}
		if p.action(c, "Diff") {
			p.showDiff = true
			c.Invalidate()
		}
		if p.action(c, i18n.L("保存")) {
			p.save()
			c.Invalidate()
		}
	})
}

// diffPanel lists the open file's unsaved changes, as the prototype's
// diff-row tokens: the path, then added and deleted counts.
func (p *Pane) diffPanel(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Padding(8).Gap(4).Children(func() {
		if p.buffer == nil {
			ui.Text(c, i18n.L("打开文件后在这里查看更改。")).FontSize(11).TextColor(colTextTertiary)
			return
		}
		added, deleted := 0, 0
		if p.diff != nil {
			added, deleted = p.diff.Stats()
		}
		if added == 0 && deleted == 0 {
			ui.Text(c, i18n.L("没有未保存的更改。")).FontSize(11).TextColor(colTextTertiary)
			return
		}
		row := ui.ButtonBase(c).FillWidth().Padding(6, 7).Radius(6).Gap(8).
			AlignItems(ui.Center).Background(colSurfaceSubtle)
		if row.Hovered() {
			row.Background(colSurfaceHover)
		}
		row.Children(func() {
			ui.Text(c, p.rel(p.openPath)).Font("monospace").FontSize(10).
				TextColor(colTextSecondary).Grow(1)
			ui.Text(c, fmt.Sprintf("+%d", added)).FontSize(10).TextColor(colSuccess)
			ui.Text(c, fmt.Sprintf("−%d", deleted)).FontSize(10).TextColor(colDanger)
		})
		if row.Clicked() {
			p.tab = tabFolder
			p.showTree = false
			p.showDiff = true
			c.Invalidate()
		}
	})
}

// branchPanel lists the repository's local branches, the current one with
// the prototype's current tag.
func (p *Pane) branchPanel(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Padding(8).Gap(2).Children(func() {
		if len(p.branches) == 0 {
			ui.Text(c, i18n.L("没有可显示的 git 分支。")).FontSize(11).TextColor(colTextTertiary)
			return
		}
		for _, name := range p.branches {
			current := p.hasBranch && name == p.branch
			row := ui.Row(c).FillWidth().MinHeight(28).Padding(0, 8).Radius(6).
				Gap(8).AlignItems(ui.Center)
			if row.Hovered() {
				row.Background(colSurfaceHover)
			}
			row.Children(func() {
				ui.Text(c, "⑂").FontSize(11).TextColor(colTextTertiary)
				color := colTextSecondary
				if current {
					color = colText
				}
				ui.Text(c, name).FontSize(11.5).TextColor(color).Grow(1)
				if current {
					ui.Text(c, "current").FontSize(9).TextColor(colTextTertiary).
						Padding(1, 6).BorderWidth(1).BorderColor(colBorder).Radius(999)
				}
			})
		}
	})
}
