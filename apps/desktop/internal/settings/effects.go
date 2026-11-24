package settings

import (
	"math"

	"github.com/egoist/mygo/ui"
)

type workingEffectOption struct {
	value  string
	name   string
	detail string
}

var workingEffectOptions = []workingEffectOption{
	{
		value:  WorkingEffectNeon,
		name:   "Neon Border",
		detail: "Animated gradient glow around the composer.",
	},
	{
		value:  WorkingEffectPaperPlane,
		name:   "Paper Plane Orbit",
		detail: "A paper plane flies around the composer while your agent is working.",
	},
	{
		value:  WorkingEffectNone,
		name:   "None",
		detail: "Disable working animations.",
	},
}

func (v *View) workingEffects(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, "Agent Working Effects").FontSize(13).Bold()
	ui.Text(c, "Customize how the composer behaves while your agent is working.").
		FontSize(12).TextColor(t.TextMuted)
	ui.Row(c).FillWidth().Gap(10).Children(func() {
		v.workingEffectCard(c, workingEffectOptions[0], true)
		v.workingEffectCard(c, workingEffectOptions[1], true)
	})
	v.workingEffectCard(c, workingEffectOptions[2], false)
}

func (v *View) workingEffectCard(c *ui.Context, option workingEffectOption, half bool) {
	t := c.Theme()
	selected := v.working == option.value
	height := float32(140)
	if !half {
		height = 70
	}
	card := ui.ButtonBase(c).Height(height).Padding(10).Radius(10).
		Border(1, t.Border).Background(t.Surface).Label("Working effect " + option.name)
	if half {
		card.Grow(1)
	} else {
		card.FillWidth()
	}
	if selected {
		card.BorderColor(t.Accent).Background(t.SurfacePressed)
	} else if card.Hovered() {
		card.Background(t.SurfaceHover)
	}
	card.Children(func() {
		if half {
			ui.Column(c).FillWidth().Gap(6).Children(func() {
				v.workingPreview(c, option.value)
				ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(6).Children(func() {
					ui.Text(c, option.name).FontSize(12).Bold().TextColor(t.Text)
					ui.Spacer(c).Grow(1)
					selectionDot(c, t, selected)
				})
				ui.Text(c, option.detail).FontSize(10).TextColor(t.TextMuted)
			})
			return
		}
		ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(10).Children(func() {
			ui.Column(c).Width(68).Height(48).Children(func() {
				v.workingPreview(c, option.value)
			})
			ui.Column(c).Grow(1).Gap(2).Children(func() {
				ui.Text(c, option.name).FontSize(12).Bold().TextColor(t.Text)
				ui.Text(c, option.detail).FontSize(10).TextColor(t.TextMuted)
			})
			selectionDot(c, t, selected)
		})
	})
	if card.Clicked() {
		v.working = option.value
		v.settings.Appearance.WorkingEffect = option.value
		v.commit(c)
	}
}

func selectionDot(c *ui.Context, t *ui.Theme, selected bool) {
	dot := ui.Box(c).Size(10, 10).Radius(999).
		Border(1, t.Border).Background(t.Background)
	if selected {
		dot.Background(t.Accent).BorderColor(t.Accent)
	}
}

func (v *View) workingPreview(c *ui.Context, effect string) {
	preview := ui.Box(c).FillWidth().Height(48).Radius(7).
		Background(c.Theme().Background)
	preview.Draw(func(p *ui.Painter, r ui.Rect) {
		drawWorkingPreview(p, r, effect, c.Theme())
	})
}

func drawWorkingPreview(p *ui.Painter, r ui.Rect, effect string, t *ui.Theme) {
	box := ui.Rect{X: r.X + 5, Y: r.Y + 6, W: maxf(r.W-10, 1), H: maxf(r.H-12, 1)}
	radius := float32(6)
	path := previewRoundedPath(box, radius)
	switch effect {
	case WorkingEffectNeon:
		p.StrokePathConicGradient(path, 3, ui.ConicGradient{
			Angle: 20,
			Stops: []ui.GradientStop{
				{Color: ui.RGB(255, 173, 85), At: 0},
				{Color: ui.RGB(167, 139, 250), At: .4},
				{Color: ui.RGB(98, 184, 255), At: .75},
				{Color: ui.RGB(255, 173, 85), At: 1},
			},
		})
	case WorkingEffectPaperPlane:
		p.StrokePath(path, 1, t.Border)
		orbit := ui.Rect{X: box.X + 2, Y: box.Y + 2, W: maxf(box.W-4, 1), H: maxf(box.H-4, 1)}
		p.StrokePath(previewRoundedPath(orbit, radius), 1, ui.RGB(98, 184, 255).Alpha(.35))
		drawPreviewPlane(p,
			orbit.X+orbit.W*.72, orbit.Y,
			0, 9, t.Text, ui.RGB(98, 184, 255))
	default:
		p.StrokePath(path, 1, t.TextMuted.Alpha(.35))
	}
}

func drawPreviewPlane(p *ui.Painter, cx, cy, angle, size float32, body, accent ui.Color) {
	c, s := float32(math.Cos(float64(angle))), float32(math.Sin(float64(angle)))
	point := func(x, y float32) [2]float32 {
		return [2]float32{cx + x*c - y*s, cy + x*s + y*c}
	}
	nose := point(size*.8, 0)
	tailTop := point(-size*.75, -size*.55)
	tailBottom := point(-size*.75, size*.55)
	notch := point(-size*.2, 0)

	left := &ui.Path{}
	left.MoveTo(nose[0], nose[1]).LineTo(tailTop[0], tailTop[1]).
		LineTo(notch[0], notch[1]).Close()
	p.FillPath(left, body)

	right := &ui.Path{}
	right.MoveTo(nose[0], nose[1]).LineTo(notch[0], notch[1]).
		LineTo(tailBottom[0], tailBottom[1]).Close()
	p.FillPath(right, accent)
}

func previewRoundedPath(r ui.Rect, radius float32) *ui.Path {
	p := &ui.Path{}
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
	return p
}

func maxf(a, b float32) float32 {
	if a > b {
		return a
	}
	return b
}
