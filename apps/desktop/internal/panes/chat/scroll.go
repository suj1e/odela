package chat

import (
	"math"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// jumpButton floats above the composer while the reader is scrolled away
// from the end, attached to the transcript's bottom edge.
func (p *Pane) jumpButton(c *ui.Context, scroll ui.Element) {
	ui.Overlay(c, func() {
		b := ui.ButtonBase(c).Size(30, 30).Radius(999).
			AlignItems(ui.Center).Justify(ui.Center).
			Background(colRaised).Border(1, colBorderStrong).
			Label("Jump to latest")
		b.Children(func() {
			ui.Icon(c, shell.Glyph("arrow-down")).Size(14, 14).TextColor(colSecondary)
		})
		if b.Hovered() {
			b.Background(colHover)
		}
		b.AttachTo(scroll, ui.AnchorBottomRight, ui.AnchorBottomRight).Margin(0, 10, 10, 0)
		if b.Clicked() {
			p.follow = true
			p.scroll.Y = math.MaxFloat32
			c.Invalidate()
		}
	})
}

// noteScroll runs as the scroll container paints, including frames that only
// paint while the wheel moves it: a change between following the end and
// reading above it rebuilds the view so the jump button follows.
func (p *Pane) noteScroll(c *ui.Context) {
	if p.scroll.MaxY <= 0 {
		return
	}
	atBottom := p.scroll.Y >= p.scroll.MaxY-8
	if atBottom != p.follow {
		p.follow = atBottom
		c.Invalidate()
	}
}
