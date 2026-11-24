package chat

import (
	"math"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

const (
	orbitDuration = 4800 * time.Millisecond

	// The plane is small enough to ride the border without reaching the
	// prompt: its wings stay inside composerPlaneInside, the band the clip
	// allows within the border line.
	orbitPlaneSize  = float32(6)
	orbitPlaneTail  = float32(.9)
	orbitPlaneWing  = float32(.62)
	orbitPlaneNotch = float32(.25)
)

type orbitSegment struct {
	line     bool
	ax, ay   float32
	bx, by   float32
	cx, cy   float32
	radius   float32
	from, to float32
	length   float32
}

type orbitPath struct {
	segments []orbitSegment
	length   float32
}

func newOrbitPath(r ui.Rect, radius float32) *orbitPath {
	o := &orbitPath{}
	addLine := func(x1, y1, x2, y2 float32) {
		dx, dy := x2-x1, y2-y1
		o.segments = append(o.segments, orbitSegment{
			line: true, ax: x1, ay: y1, bx: x2, by: y2,
			length: float32(math.Hypot(float64(dx), float64(dy))),
		})
	}
	addArc := func(cx, cy, from, to float32) {
		o.segments = append(o.segments, orbitSegment{
			cx: cx, cy: cy, radius: radius, from: from, to: to,
			length: radius * (to - from),
		})
	}
	x, y, w, h := r.X, r.Y, r.W, r.H
	addLine(x+radius, y, x+w-radius, y)
	addArc(x+w-radius, y+radius, -math.Pi/2, 0)
	addLine(x+w, y+radius, x+w, y+h-radius)
	addArc(x+w-radius, y+h-radius, 0, math.Pi/2)
	addLine(x+w-radius, y+h, x+radius, y+h)
	addArc(x+radius, y+h-radius, math.Pi/2, math.Pi)
	addLine(x, y+h-radius, x, y+radius)
	addArc(x+radius, y+radius, math.Pi, 3*math.Pi/2)
	for _, seg := range o.segments {
		o.length += seg.length
	}
	return o
}

func (o *orbitPath) point(distance float32) (x, y, tx, ty float32) {
	if o.length <= 0 {
		return 0, 0, 1, 0
	}
	d := float32(math.Mod(float64(distance), float64(o.length)))
	if d < 0 {
		d += o.length
	}
	for _, seg := range o.segments {
		if d > seg.length {
			d -= seg.length
			continue
		}
		at := float32(1)
		if seg.length > 0 {
			at = d / seg.length
		}
		if seg.line {
			x = seg.ax + (seg.bx-seg.ax)*at
			y = seg.ay + (seg.by-seg.ay)*at
			dx, dy := seg.bx-seg.ax, seg.by-seg.ay
			n := float32(math.Hypot(float64(dx), float64(dy)))
			if n > 0 {
				return x, y, dx / n, dy / n
			}
			return x, y, 1, 0
		}
		angle := seg.from + (seg.to-seg.from)*at
		x = seg.cx + seg.radius*float32(math.Cos(float64(angle)))
		y = seg.cy + seg.radius*float32(math.Sin(float64(angle)))
		return x, y, -float32(math.Sin(float64(angle))), float32(math.Cos(float64(angle)))
	}
	last := o.segments[len(o.segments)-1]
	return last.cx, last.cy, 1, 0
}

// drawWorkingOrbit paints the paper plane along the composer's own border,
// above its children, so it flies on the same frame as the neon border.
func (p *Pane) drawWorkingOrbit(c *ui.Context, paint *ui.Painter, r ui.Rect, phase composerBorder, effect string) {
	if effect != settings.WorkingEffectPaperPlane {
		return
	}
	if phase.kind != composerBorderWorking && phase.kind != composerBorderThinking {
		return
	}
	reduce := c.Preferences().ReduceMotion || p.reducedMotionEnabled()
	now := c.Now()
	progress := float32(.16)
	if !reduce {
		start := phase.start
		if start.IsZero() {
			start = now
		}
		elapsed := now.Sub(start).Seconds()
		if elapsed < 0 {
			elapsed = 0
		}
		progress = float32(math.Mod(elapsed, orbitDuration.Seconds()) / orbitDuration.Seconds())
		paint.AnimationFrameRate(60)
	}
	orbit := composerFrameRect(r)
	if orbit.W <= 2 || orbit.H <= 2 {
		return
	}
	path := newOrbitPath(orbit, composerFrameRadius-composerFrameInset)
	factor := float32(1)
	if phase.kind == composerBorderThinking {
		factor = .72
	}

	// Paint only in a narrow band around the border, so neither the trail
	// nor the plane can cover the prompt or the toolbar.
	paint.ClipPath(composerPlaneBand(r), func() {
		trail := float32(math.Min(float64(path.length)*.12, 110))
		head := progress * path.length
		steps := 14
		prevX, prevY, _, _ := path.point(head - trail)
		for i := 1; i <= steps; i++ {
			at := float32(i) / float32(steps)
			x, y, _, _ := path.point(head - trail + trail*at)
			color := ui.RGB(98, 184, 255).Mix(ui.RGB(167, 139, 250), at)
			paint.StrokePolyline([][2]float32{{prevX, prevY}, {x, y}}, 1.6,
				color.Alpha(.62*at*factor))
			prevX, prevY = x, y
		}

		px, py, tx, ty := path.point(head)
		glow := float32(4)
		paint.FillRadialGradient(ui.Rect{X: px - glow, Y: py - glow, W: glow * 2, H: glow * 2},
			ui.RadialGradient{
				Stops: []ui.GradientStop{
					{Color: ui.RGB(98, 184, 255).Alpha(.20 * factor), At: 0},
					{Color: ui.Transparent, At: 1},
				},
				Radius: glow,
			}, glow)
		drawOrbitPlane(paint, px, py, float32(math.Atan2(float64(ty), float64(tx))), orbitPlaneSize, factor)
	})
}

func drawOrbitPlane(paint *ui.Painter, cx, cy, angle, size, alpha float32) {
	c, s := float32(math.Cos(float64(angle))), float32(math.Sin(float64(angle)))
	point := func(x, y float32) [2]float32 {
		return [2]float32{cx + x*c - y*s, cy + x*s + y*c}
	}
	nose := point(size, 0)
	tailTop := point(-size*orbitPlaneTail, -size*orbitPlaneWing)
	tailBottom := point(-size*orbitPlaneTail, size*orbitPlaneWing)
	notch := point(-size*orbitPlaneNotch, 0)

	left := &ui.Path{}
	left.MoveTo(nose[0], nose[1]).LineTo(tailTop[0], tailTop[1]).
		LineTo(notch[0], notch[1]).Close()
	paint.FillPath(left, ui.RGB(244, 248, 255).Alpha(alpha))

	right := &ui.Path{}
	right.MoveTo(nose[0], nose[1]).LineTo(notch[0], notch[1]).
		LineTo(tailBottom[0], tailBottom[1]).Close()
	paint.FillPath(right, ui.RGB(98, 184, 255).Alpha(.88*alpha))
}
