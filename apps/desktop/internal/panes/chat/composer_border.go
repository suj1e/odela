package chat

import (
	"math"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

type composerFlash int

const (
	composerFlashNone composerFlash = iota
	composerFlashDone
	composerFlashError
)

type composerBorderKind int

const (
	composerBorderIdle composerBorderKind = iota
	composerBorderThinking
	composerBorderWorking
	composerBorderWaiting
	composerBorderDone
	composerBorderError
)

type composerBorder struct {
	kind  composerBorderKind
	start time.Time
}

const (
	composerFlashDuration = 1400 * time.Millisecond

	// composerFrameRadius and composerFrameInset describe the border path
	// both working effects paint on: one pixel inside the surface edge.
	composerFrameRadius = float32(16)
	composerFrameInset  = float32(1)
)

// composerFrameRect is the rounded rectangle of the composer's own border.
func composerFrameRect(r ui.Rect) ui.Rect {
	return ui.Rect{
		X: r.X + composerFrameInset,
		Y: r.Y + composerFrameInset,
		W: r.W - 2*composerFrameInset,
		H: r.H - 2*composerFrameInset,
	}
}

const (
	// composerPlaneOutside and composerPlaneInside bound the strip around
	// the border the plane may paint in: 4 DIPs beyond the surface edge and
	// 5 DIPs into it. The border line sits 1 DIP in, so the plane keeps 5
	// DIPs outside it and 4 inside, clear of the prompt and toolbar.
	composerPlaneOutside = float32(4)
	composerPlaneInside  = float32(5)
)

// composerPlaneBand is the ring the paper plane is clipped to. Both edges
// share the border's corner centers, so the band is an even strip at the
// straight sides and at the corners.
func composerPlaneBand(r ui.Rect) *ui.Path {
	outer := ui.Rect{
		X: r.X - composerPlaneOutside,
		Y: r.Y - composerPlaneOutside,
		W: r.W + 2*composerPlaneOutside,
		H: r.H + 2*composerPlaneOutside,
	}
	inner := ui.Rect{
		X: r.X + composerPlaneInside,
		Y: r.Y + composerPlaneInside,
		W: r.W - 2*composerPlaneInside,
		H: r.H - 2*composerPlaneInside,
	}
	band := roundedRectPath(outer, composerFrameRadius+composerPlaneOutside)
	appendRoundedRect(band, inner, composerFrameRadius-composerPlaneInside)
	return band.FillRule(ui.EvenOdd)
}

func (p *Pane) flashComposerLocked(kind composerFlash) {
	p.composerFlash = kind
	p.composerFlashAt = time.Now()
}

// composerBorderPhase derives the border from the live turn, not from a
// separate animation timer. The painter asks for more frames only while a
// phase moves.
func (p *Pane) composerBorderPhase(active bool) composerBorder {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, req := range p.pending {
		if req.Kind != nil && *req.Kind == protocol.UiKindApproval ||
			req.Method == protocol.UiMethodConfirm {
			return composerBorder{kind: composerBorderWaiting}
		}
	}
	if p.composerFlash != composerFlashNone {
		elapsed := time.Since(p.composerFlashAt)
		if elapsed < composerFlashDuration {
			switch p.composerFlash {
			case composerFlashDone:
				return composerBorder{kind: composerBorderDone, start: p.composerFlashAt}
			case composerFlashError:
				return composerBorder{kind: composerBorderError, start: p.composerFlashAt}
			}
		}
		p.composerFlash = composerFlashNone
		p.composerFlashAt = time.Time{}
	}
	if !active {
		return composerBorder{kind: composerBorderIdle}
	}
	start := p.workingAt
	if start.IsZero() {
		start = time.Now()
		p.workingAt = start
	}
	for _, e := range p.entries {
		if e.kind == entryTool && e.toolStatus == string(protocol.ToolStatusRunning) {
			return composerBorder{kind: composerBorderWorking, start: start}
		}
	}
	if p.streamThinking >= 0 && p.streamText < 0 {
		return composerBorder{kind: composerBorderThinking, start: start}
	}
	return composerBorder{kind: composerBorderWorking, start: start}
}

func (p *Pane) drawComposerBorder(c *ui.Context, paint *ui.Painter, r ui.Rect, phase composerBorder, effect string, dragOver bool) {
	rr := composerFrameRect(r)
	path := roundedRectPath(rr, composerFrameRadius-composerFrameInset)
	reduce := c.Preferences().ReduceMotion || p.reducedMotionEnabled()
	now := c.Now()
	if dragOver {
		paint.StrokePath(path, 1.8, colPrime)
		return
	}
	switch phase.kind {
	case composerBorderThinking:
		if effect != settings.WorkingEffectNeon {
			paint.StrokePath(path, 1, colComposerLine)
			return
		}
		alpha := float32(.42)
		if !reduce {
			breath := float32(0.5 + 0.5*sinSeconds(now, 2.4))
			alpha = .34 + .20*breath
			paint.AnimationFrameRate(30)
		}
		paint.StrokePath(path, 1.6, ui.RGB(167, 139, 250).Alpha(alpha))
	case composerBorderWorking:
		if effect != settings.WorkingEffectNeon {
			paint.StrokePath(path, 1, colComposerLine)
			return
		}
		angle := float32(0)
		if !reduce {
			period := 2.6
			elapsed := now.Sub(phase.start).Seconds()
			if elapsed < 0 {
				elapsed = 0
			}
			angle = float32(math.Mod(elapsed, period)/period) * 360
			paint.AnimationFrameRate(30)
		}
		gradient := composerWorkGradient(angle, 1)
		paint.StrokePathConicGradient(path, 7, composerWorkGradient(angle, .05))
		paint.StrokePathConicGradient(path, 3.5, composerWorkGradient(angle, .10))
		paint.StrokePathConicGradient(path, 1.6, gradient)
	case composerBorderWaiting:
		alpha := float32(.62)
		if !reduce {
			breath := float32(0.5 + 0.5*sinSeconds(now, 2.8))
			alpha = .48 + .22*breath
			paint.AnimationFrameRate(30)
		}
		paint.StrokePath(path, 1.6, ui.RGB(255, 173, 85).Alpha(alpha))
	case composerBorderDone:
		if phase.start.IsZero() {
			phase.start = now
		}
		elapsed := now.Sub(phase.start)
		if elapsed >= composerFlashDuration {
			paint.StrokePath(path, 1, colComposerLine)
			return
		}
		if reduce {
			paint.After(composerFlashDuration - elapsed)
			paint.StrokePath(path, 1.8, colSuccess)
			return
		}
		ratio := float64(elapsed) / float64(composerFlashDuration)
		alpha := 1 - float32(ratio)
		alpha *= alpha
		paint.AnimationFrameRate(30)
		paint.StrokePath(path, 1.8, colSuccess.Alpha(alpha))
	case composerBorderError:
		if phase.start.IsZero() {
			phase.start = now
		}
		elapsed := now.Sub(phase.start)
		if elapsed >= composerFlashDuration {
			paint.StrokePath(path, 1, colComposerLine)
			return
		}
		if reduce {
			paint.After(composerFlashDuration - elapsed)
			paint.StrokePath(path, 1.8, colDanger)
			return
		}
		ratio := float64(elapsed) / float64(composerFlashDuration)
		alpha := 1 - float32(ratio)
		alpha *= alpha
		paint.AnimationFrameRate(30)
		paint.StrokePath(path, 1.8, colDanger.Alpha(alpha))
	default:
		paint.StrokePath(path, 1, colComposerLine)
	}
}

func composerWorkGradient(angle, alpha float32) ui.ConicGradient {
	return ui.ConicGradient{
		Angle: angle,
		Stops: []ui.GradientStop{
			{Color: ui.RGB(255, 173, 85).Alpha(alpha), At: 0},
			{Color: ui.RGB(167, 139, 250).Alpha(alpha), At: .33},
			{Color: ui.RGB(98, 184, 255).Alpha(alpha), At: .66},
			{Color: ui.RGB(255, 173, 85).Alpha(alpha), At: 1},
		},
	}
}

func sinSeconds(t time.Time, period float64) float64 {
	seconds := float64(t.UnixNano()) / float64(time.Second)
	return math.Sin(seconds * 2 * math.Pi / period)
}

func roundedRectPath(r ui.Rect, radius float32) *ui.Path {
	p := &ui.Path{}
	appendRoundedRect(p, r, radius)
	return p
}

// appendRoundedRect adds one rounded rectangle subpath, leaving the path's
// other subpaths and fill rule alone, so a ring can share corner centers.
func appendRoundedRect(p *ui.Path, r ui.Rect, radius float32) {
	x, y, w, h := r.X, r.Y, r.W, r.H
	p.MoveTo(x+radius, y)
	p.LineTo(x+w-radius, y)
	p.QuadTo(x+w, y, x+w, y+radius)
	p.LineTo(x+w, y+h-radius)
	p.QuadTo(x+w, y+h, x+w-radius, y+h)
	p.LineTo(x+radius, y+h)
	p.QuadTo(x, y+h, x, y+h-radius)
	p.LineTo(x, y+radius)
	p.QuadTo(x, y, x+radius, y)
	p.Close()
}
