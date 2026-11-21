package files

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// Colors and sizes from the desktop prototype's tokens.
var (
	colSidebar       = ui.Hex("#1b1b1a")
	colSurfaceSubtle = ui.Hex("#242423")
	colSurfaceHover  = ui.Hex("#2b2b29")
	colSurfaceSelect = ui.Hex("#333330")
	colSurfaceRaised = ui.Hex("#222220")
	colText          = ui.Hex("#f1f1ee")
	colTextSecondary = ui.Hex("#b3b3ad")
	colTextTertiary  = ui.Hex("#969690")
	colBorder        = ui.Hex("#343431")
	colBorderStrong  = ui.Hex("#474743")
	colSuccess       = ui.Hex("#75c897")
	colWarning       = ui.Hex("#deb967")
	colDanger        = ui.Hex("#ed8a82")
)

var subTabs = []string{"文件夹", "diff", "branches"}

func fileTabs() []string {
	out := make([]string, len(subTabs))
	for i, label := range subTabs {
		out[i] = i18n.L(label)
	}
	return out
}

// View implements shell.Pane: a standalone header above the dock body.
func (p *Pane) View(c *ui.Context) {
	ui.Column(c).Fill().Background(colSidebar).Children(func() {
		p.header(c)
		p.Content(c)
	})
}

// Content implements shell.PaneContent: the card body below the shell's
// header, as the dock prototype draws it.
func (p *Pane) Content(c *ui.Context) {
	defer func() { p.scrollReveal = false }()
	ui.Column(c).Fill().Background(colSidebar).Children(func() {
		p.tabs(c)
		if p.lastError != "" {
			ui.Text(c, p.lastError).FontSize(10.5).TextColor(colDanger).
				Padding(6, 12).FillWidth()
		}
		if p.notice != "" {
			ui.Text(c, p.notice).FontSize(10.5).TextColor(colTextTertiary).
				Padding(6, 12).FillWidth()
		}
		p.panel(c)
		p.footer(c)
		p.previewModal(c)
	})
}

func (p *Pane) header(c *ui.Context) {
	ui.Row(c).FillWidth().Padding(8, 12).Gap(8).AlignItems(ui.Center).
		BorderWidth(0, 0, 1, 0).BorderColor(colBorder).Children(func() {
		ui.Text(c, displayName(p.root)).FontSize(12).Bold().TextColor(colText)
		ui.Text(c, p.root).FontSize(10.5).TextColor(colTextTertiary)
		ui.Spacer(c).Grow(1)
		if p.buffer != nil && p.buffer.Modified() {
			ui.Text(c, i18n.L("未保存")).FontSize(10.5).TextColor(colWarning)
		}
		if p.action(c, i18n.L("刷新")) {
			p.refresh()
			c.Invalidate()
		}
	})
}

// tabs draws the sub-tabs, the one chosen on the surface-selected token.
func (p *Pane) tabs(c *ui.Context) {
	tabs := ui.TabsBase(c, &p.tab, len(subTabs))
	tabs.List.FillWidth().Padding(6, 8).Gap(2).AlignItems(ui.Center).
		BorderWidth(0, 0, 1, 0).BorderColor(colBorder)
	tabs.List.Children(func() {
		for i, name := range fileTabs() {
			tab := tabs.Tab(i)
			tab.Height(24).Padding(0, 8).Radius(6).AlignItems(ui.Center)
			switch {
			case i == p.tab:
				tab.Background(colSurfaceSelect)
			case tab.Hovered():
				tab.Background(colSurfaceHover)
			}
			tab.Children(func() {
				text := ui.Text(c, name).FontSize(10.5)
				if i == p.tab {
					text.TextColor(colText)
				} else {
					text.TextColor(colTextTertiary)
				}
			})
		}
	})
	if tabs.List.Changed() {
		c.Invalidate()
	}
}

// panel draws the body of the chosen sub-tab.
func (p *Pane) panel(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Children(func() {
		switch p.tab {
		case tabDiff:
			p.diffPanel(c)
		case tabBranches:
			p.branchPanel(c)
		default:
			p.folderPanel(c)
		}
	})
}

// folderPanel shows the tree, or the editor once a file is open. 文件 in the
// editor's toolbar brings the tree back without dropping the buffer.
func (p *Pane) folderPanel(c *ui.Context) {
	if p.buffer != nil && !p.showTree {
		p.editorPanel(c)
		return
	}
	ui.Scroll(c).Grow(1).FillWidth().Children(func() {
		ui.Column(c).FillWidth().Padding(6).Children(func() {
			p.tree(c)
		})
	})
}

// footer is the card's foot: the branch the workspace is on.
func (p *Pane) footer(c *ui.Context) {
	branch := "—"
	if p.hasBranch {
		branch = p.branch
	}
	ui.Row(c).FillWidth().Height(34).Padding(0, 12).Gap(6).AlignItems(ui.Center).
		Justify(ui.End).BorderWidth(1, 0, 0, 0).BorderColor(colBorder).
		Children(func() {
			ui.RichText(c,
				ui.Span{Text: i18n.L("当前分支 ·"), Size: 10, Color: colTextTertiary},
				ui.Span{Text: " " + branch, Font: "monospace", Size: 10, Color: colTextSecondary},
			)
		})
}

// action is a quiet text button, as the prototype's toolbar affordances.
func (p *Pane) action(c *ui.Context, label string) bool {
	b := ui.ButtonBase(c).Padding(2, 7).Radius(6).Gap(4).AlignItems(ui.Center)
	if b.Hovered() {
		b.Background(colSurfaceHover)
	}
	b.Children(func() {
		ui.Text(c, label).FontSize(10.5).TextColor(colTextSecondary)
	})
	return b.Clicked()
}

// SetPalette applies the window theme to the files pane.
func SetPalette(t *ui.Theme) {
	colSidebar = t.Surface
	colSurfaceSubtle = t.Surface
	colSurfaceHover = t.SurfaceHover
	colSurfaceSelect = t.SurfacePressed
	colSurfaceRaised = t.Surface
	colText = t.Text
	colTextSecondary = t.TextMuted
	colTextTertiary = t.TextMuted.Mix(t.Background, 0.25)
	colBorder = t.Border
	colBorderStrong = t.Border.Mix(t.TextMuted, 0.35)
	colSuccess = t.Success
	colWarning = t.Warning
	colDanger = t.Danger
}
