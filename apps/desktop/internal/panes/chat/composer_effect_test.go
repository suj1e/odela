package chat

import (
	"math"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

func TestWorkingEffectDefaultsAndFallsBackToPaperPlane(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	if got := pane.workingEffectValue(); got != settings.WorkingEffectPaperPlane {
		t.Fatalf("default effect = %q", got)
	}
	pane.SetWorkingEffect(settings.WorkingEffectNeon)
	if got := pane.workingEffectValue(); got != settings.WorkingEffectNeon {
		t.Fatalf("neon effect = %q", got)
	}
	pane.SetWorkingEffect("unknown")
	if got := pane.workingEffectValue(); got != settings.WorkingEffectPaperPlane {
		t.Fatalf("fallback effect = %q", got)
	}
}

func TestOrbitPathIsClosedAndTurnsAtCorners(t *testing.T) {
	path := newOrbitPath(ui.Rect{X: 0, Y: 0, W: 400, H: 200}, 16)
	if path.length <= 0 {
		t.Fatal("orbit has no length")
	}
	x0, y0, tx0, ty0 := path.point(0)
	x1, y1, _, _ := path.point(path.length)
	if math.Hypot(float64(x1-x0), float64(y1-y0)) > .01 {
		t.Fatalf("orbit endpoints differ: %v,%v vs %v,%v", x0, y0, x1, y1)
	}
	if tx0 <= .99 || math.Abs(float64(ty0)) > .01 {
		t.Fatalf("top tangent = %v,%v, want right", tx0, ty0)
	}
	// The middle of the right edge heads down.
	dist := (400 - 32) + math.Pi*16/2 + (200-32)/2
	_, _, tx, ty := path.point(float32(dist))
	if math.Abs(float64(tx)) > .01 || ty <= .99 {
		t.Fatalf("right tangent = %v,%v, want down", tx, ty)
	}
}

func TestOrbitTangentsFollowAllFourSides(t *testing.T) {
	path := newOrbitPath(ui.Rect{X: 0, Y: 0, W: 400, H: 200}, 16)
	w, h, r := float64(400), float64(200), float64(16)
	arc := math.Pi * r / 2
	top := (w - 2*r) / 2
	right := (w - 2*r) + arc + (h-2*r)/2
	bottom := (w - 2*r) + arc + (h - 2*r) + arc + (w-2*r)/2
	left := (w - 2*r) + arc + (h - 2*r) + arc + (w - 2*r) + arc + (h-2*r)/2
	for _, tc := range []struct {
		name string
		d    float64
		tx   float64
		ty   float64
	}{
		{"top", top, 1, 0},
		{"right", right, 0, 1},
		{"bottom", bottom, -1, 0},
		{"left", left, 0, -1},
	} {
		_, _, tx, ty := path.point(float32(tc.d))
		if math.Abs(float64(tx)-tc.tx) > .01 || math.Abs(float64(ty)-tc.ty) > .01 {
			t.Fatalf("%s tangent = %v,%v, want %v,%v", tc.name, tx, ty, tc.tx, tc.ty)
		}
	}
}

// The paper plane rides the composer's own border, the same rounded rectangle
// the neon border strokes, instead of an outer track around the container.
func TestPaperPlaneRidesComposerBorder(t *testing.T) {
	r := ui.Rect{X: 30, Y: 40, W: 420, H: 200}
	frame := composerFrameRect(r)
	if frame != (ui.Rect{X: r.X + 1, Y: r.Y + 1, W: r.W - 2, H: r.H - 2}) {
		t.Fatalf("frame = %+v", frame)
	}
	radius := composerFrameRadius - composerFrameInset
	path := newOrbitPath(frame, radius)
	x, y, tx, ty := path.point(5)
	if y != frame.Y || x <= frame.X+radius || x >= frame.X+frame.W-radius {
		t.Fatalf("point on top edge = %v,%v; frame %+v", x, y, frame)
	}
	if tx <= .99 || math.Abs(float64(ty)) > .01 {
		t.Fatalf("top tangent = %v,%v, want right", tx, ty)
	}
}

// The plane's wings must stay within the band the clip allows inside the
// border line, so shrinking or growing it cannot cover the prompt.
func TestPaperPlaneStaysInsideBorderBand(t *testing.T) {
	reach := orbitPlaneSize * orbitPlaneWing
	allowance := composerPlaneInside - composerFrameInset
	if reach >= allowance {
		t.Fatalf("wing reach %v, band allows %v", reach, allowance)
	}
	frame := composerFrameRect(ui.Rect{X: 30, Y: 40, W: 420, H: 200})
	frameCenter := frame.X + composerFrameRadius - composerFrameInset
	innerCenter := 30 + composerPlaneInside + composerFrameRadius - composerPlaneInside
	outerCenter := 30 - composerPlaneOutside + composerFrameRadius + composerPlaneOutside
	if frameCenter != innerCenter || frameCenter != outerCenter {
		t.Fatalf("corner centers differ: frame %v, inner %v, outer %v", frameCenter, innerCenter, outerCenter)
	}
}
