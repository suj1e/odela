package chat

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"
)

// userTick is one user message in the transcript: the element to scroll to
// and the first line its minimap preview shows.
type userTick struct {
	index   int
	preview string
	el      ui.Element
}

func firstLine(text string) string {
	line := text
	if i := strings.IndexByte(line, '\n'); i >= 0 {
		line = line[:i]
	}
	line = strings.TrimSpace(line)
	if len(line) > 120 {
		line = line[:120] + "…"
	}
	if line == "" {
		return "（空消息）"
	}
	return line
}

// minimap draws one tick per user message at the chat's right edge. Ticks are
// vertically centered, the active one follows the scroll, and a hover shows
// the message's first line. Each tick is its own hit target, so clicking one
// goes to that message rather than to a coordinate estimate.
func (p *Pane) minimap(c *ui.Context, ticks []userTick, scroll ui.Element) {
	if len(ticks) == 0 {
		return
	}
	viewport := scroll.Bounds()
	active := activeUserTick(ticks, viewport, p.scroll.Y, p.scroll.MaxY)
	p.activeTick = active
	p.sparseTicks = len(ticks) == 1
	if viewport.H == 0 {
		// Bounds are a frame behind: ask once more so the active tick has a
		// viewport to follow.
		c.Invalidate()
	}
	available := viewport.H
	if available <= 0 {
		_, h := c.Size()
		available = h - 120
	}
	step := (available - 24) / float32(len(ticks))
	step = minf(maxf(step, 5), 10)
	nav := ui.Column(c).Width(30).FillHeight().Padding(12, 4).
		Justify(ui.Center).AlignItems(ui.End).Label("Message navigator")
	nav.Children(func() {
		for i, tick := range ticks {
			p.minimapTick(c, i, tick, active, p.sparseTicks, step)
		}
	})
	nav.OnClick(func() {
		_, localY, ok := nav.PointerPosition()
		if !ok {
			return
		}
		total := step * float32(len(ticks))
		start := 12 + (available-total)/2
		index := int((localY - start + step/2) / step)
		if index < 0 {
			index = 0
		}
		if index >= len(ticks) {
			index = len(ticks) - 1
		}
		p.scrollTo = ticks[index].index
		c.Invalidate()
	})
}

func (p *Pane) minimapTick(c *ui.Context, position int, tick userTick, active int, sparse bool, step float32) {
	isActive := position == active
	width := float32(14)
	color := colBorderStrong
	if isActive {
		width = 24
		color = colFocus
	}
	el := ui.Box(c).Width(30).Height(step).
		AlignItems(ui.Center).Justify(ui.End).
		Cursor(ui.CursorPointer).Label(fmt.Sprintf("Go to message %d", position+1))
	var bar ui.Element
	el.Children(func() {
		bar = ui.Box(c).Width(width).Height(3).Radius(2).Background(color)
	})
	if el.Hovered() && !isActive {
		bar.Background(colSecondary)
	}
	if sparse && !el.Hovered() {
		el.Opacity(0.35)
	}
	ui.TooltipBase(c, el, func(tip ui.Element) {
		tip.Width(240).Padding(9, 11).Radius(8).
			Background(colRaised).Border(1, colBorderStrong).Children(func() {
			ui.Text(c, "YOU").FontSize(9).Bold().TextColor(colTertiary)
			ui.Text(c, tick.preview).FontSize(11.5).TextColor(colSecondary).MaxLines(3)
		})
	})
}

func activeUserTick(ticks []userTick, viewport ui.Rect, scrollY, maxY float32) int {
	if len(ticks) == 0 {
		return 0
	}
	if viewport.H == 0 {
		return 0
	}
	if maxY > 0 && scrollY >= maxY-8 {
		return len(ticks) - 1
	}
	line := viewport.Y + viewport.H*0.35
	active := 0
	for i, tick := range ticks {
		b := tick.el.Bounds()
		if b.H == 0 {
			continue
		}
		if b.Y <= line {
			active = i
			continue
		}
		break
	}
	return active
}
