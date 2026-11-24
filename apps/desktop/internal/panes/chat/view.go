package chat

import (
	"math"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// View implements shell.Pane. The shell draws the chat header; this is the
// transcript and composer, deliberately not a card.
func (p *Pane) View(c *ui.Context) {
	p.mu.Lock()
	entries := append([]entry(nil), p.entries...)
	meta := p.meta
	active := p.turnActive
	aborted := p.abortSent
	pending := append([]protocol.UiRequest(nil), p.pending...)
	scrollTo := p.scrollTo
	follow := p.follow
	pendingEnd := p.scrollEnd
	p.mu.Unlock()
	if p.scroll.MaxY > 0 {
		if p.scroll.Y < p.scroll.MaxY-8 {
			follow = false
		} else {
			follow = true
		}
	}
	if scrollTo >= 0 {
		// An explicit minimap jump owns this frame; do not pull the view
		// back to the end before ScrollIntoView runs.
		follow = false
	}
	if pendingEnd {
		follow = true
		p.scrollEnd = false
	}
	if follow && pendingEnd {
		p.scroll.Y = math.MaxFloat32
		p.scrollEnd = false
	}
	p.follow = follow
	showJump := !follow && p.scroll.MaxY > 0
	now := c.Now()
	height := p.composerHeight()

	var ticks []userTick
	var scrollEl ui.Element
	ui.Column(c).Fill().Children(func() {
		ui.Row(c).Grow(1).FillWidth().Children(func() {
			scroll := ui.Scroll(c).Grow(1).FillHeight().TrackScroll(&p.scroll).Scrollbars(true).
				ScrollbarStyle(ui.ScrollbarStyle{
					TrackWidth: 8, ThumbWidth: 4, Radius: 2, MinLength: 30,
					Thumb: colBorderStrong, Hover: colTertiary, Active: colSecondary,
				}).
				Draw(func(_ *ui.Painter, _ ui.Rect) { p.noteScroll(c) }).
				Children(func() {
					ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
						ui.Column(c).WidthPercent(100).MaxWidth(820).Padding(24, 26, 10, 26).
							Gap(16).Children(func() {
							if len(entries) == 0 && !active && len(pending) == 0 {
								p.emptyState(c, meta)
								return
							}
							for i, e := range entries {
								if e.text == "" && e.kind != entryTool {
									continue
								}
								if e.kind == entryUser {
									el := userBubble(c, e)
									ticks = append(ticks, userTick{
										index: i, preview: firstLine(e.text), el: el,
									})
									if scrollTo == i {
										el.ScrollIntoView(ui.ScrollIntoViewOptions{Block: ui.ScrollStart})
										scrollTo = -1
									}
									continue
								}
								p.transcriptEntry(c, i, e, now)
							}
							for _, req := range pending {
								p.requestCard(c, req)
							}
						})
					})
				})
			scrollEl = scroll
			p.minimap(c, ticks, scroll)
		})
		p.composer(c, meta, active, aborted, height)
		if showJump {
			p.jumpButton(c, scrollEl)
		}
	})
	if p.scrollTo >= 0 {
		p.mu.Lock()
		p.scrollTo = -1
		p.mu.Unlock()
	}
}
