package files

import (
	"path/filepath"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// tree draws the folder list with the prototype's row rhythm.
func (p *Pane) tree(c *ui.Context) {
	tree := ui.TreeBase(c)
	tree.Root.FillWidth().Children(func() {
		p.dirNode(c, p.root, tree)
	})
}

// dirNode builds one directory and, while it is open, its children. ui only
// builds them while open, so an unopened directory is never read.
func (p *Pane) dirNode(c *ui.Context, dir string, tree ui.TreeParts) {
	open := p.openFlag(dir)
	c.Key(dir)
	item := tree.Item(open)
	row := p.treeRow(c, item)

	label := displayName(dir)
	if label != string(filepath.Separator) {
		label += "/"
	}
	row.Children(func() {
		arrow := "▸"
		if *open {
			arrow = "▾"
		}
		ui.Text(c, arrow).Width(10).FontSize(10).TextColor(colTextTertiary)
		ui.Icon(c, fileIcon(dir, true)).Size(12, 12).TextColor(colTextTertiary)
		ui.Text(c, label).FontSize(11.5).TextColor(colTextSecondary)
	})
	if row.Clicked() {
		*open = !*open
		c.Invalidate()
	}

	item.Group(func() {
		for _, entry := range p.entries(dir) {
			if entry.IsDir {
				p.dirNode(c, entry.Path, tree)
			} else {
				p.fileNode(c, entry, tree)
			}
		}
		if msg := p.listErr[dir]; msg != "" {
			ui.Text(c, msg).FontSize(10.5).TextColor(colDanger)
		}
	})
	p.revealItem(row, dir)
}

func (p *Pane) fileNode(c *ui.Context, entry Entry, tree ui.TreeParts) {
	c.Key(entry.Path)
	item := tree.Item(nil)
	row := p.treeRow(c, item)
	active := entry.Path == p.openPath
	if active {
		row.Background(colSurfaceSelect)
	}
	hovered := row.Hovered() || row.FocusVisible()
	previewed := false
	row.Children(func() {
		// The first cell stands in for a directory row's chevron so names
		// line up across files and folders at the same depth.
		ui.Box(c).Size(10, 10)
		color := colTextTertiary
		if active {
			color = colTextSecondary
		}
		ui.Icon(c, fileIcon(entry.Name, false)).Size(12, 12).TextColor(color)
		text := ui.Text(c, entry.Name).FontSize(11.5)
		if active {
			text.TextColor(colText)
		} else {
			text.TextColor(colTextSecondary)
		}
		if hovered {
			ui.Spacer(c).Grow(1)
			previewed = p.previewAction(c)
		}
	})
	if previewed {
		p.openPreview(entry.Path, c)
	} else if row.Clicked() {
		p.selectFile(entry.Path, c)
	}
	if hovered && !p.previewOpen {
		p.hoverPreview(c, row, entry.Path)
	}
	p.revealItem(row, entry.Path)
}

// previewAction is the row's explicit preview affordance, shown while the
// row is hovered or has the keyboard focus. It opens the centered modal;
// the rest of the row still opens the editor.
func (p *Pane) previewAction(c *ui.Context) bool {
	b := ui.ButtonBase(c).Padding(1, 6).Radius(5).AlignItems(ui.Center)
	if b.Hovered() {
		b.Background(colSurfaceHover)
	}
	b.Children(func() {
		ui.Text(c, i18n.L("预览")).FontSize(9.5).TextColor(colTextTertiary)
	})
	return b.Clicked()
}

// treeRow styles an item's row as the prototype's tree-row token.
func (p *Pane) treeRow(c *ui.Context, item ui.TreeItemParts) ui.Element {
	row := item.Row.FillWidth().MinHeight(27).Radius(6).Gap(7).
		AlignItems(ui.Center).Padding(0, 7).
		PaddingStart(7 + 14*float32(item.Depth()))
	if row.Hovered() {
		row.Background(colSurfaceHover)
	}
	return row
}

// selectFile opens path unless it is already the buffer's, which keeps
// unsaved edits and just returns to the editor.
func (p *Pane) selectFile(path string, c *ui.Context) {
	if path == p.openPath && p.buffer != nil {
		p.showTree = false
		p.showDiff = false
	} else if err := p.openFile(path); err != nil {
		// openFile keeps the error for the card body.
	}
	c.Invalidate()
}

// revealItem scrolls the tree to the revealed path the first frame it is
// built.
func (p *Pane) revealItem(item ui.Element, path string) {
	if p.scrollReveal && path == p.revealed {
		item.ScrollIntoView()
		p.scrollReveal = false
	}
}
