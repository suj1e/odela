package chat

import (
	"time"

	"github.com/egoist/mygo/ui/shader"
)

// workingShimmer is the light that crosses the running mark and the verb.
// A ColorEffect mixes the glyph's own coverage toward white where a soft band
// lies, so the highlight rides the sword's strokes and the letters instead of
// a rectangle behind them. The band ping-pongs instead of wrapping, so the
// light runs back and forth.
var workingShimmer = shader.MustCompile(`package main

var Time float

func ColorEffect(pos vec2, color vec4) vec4 {
	if color.a <= 0.0 {
		return color
	}
	u := 0.5 - 0.5*cos(2.4*Time)
	w := rectSize().x
	x := mix(-8.0, w+8.0, u)
	d := abs(pos.x + 0.35*pos.y - x)
	lit := smoothstep(7.0, 0.0, d) * 0.9
	return vec4(mix(color.rgb, vec3(color.a), lit), color.a)
}
`)

// workingShimmerEffect returns the shimmer at seconds into the turn. Every
// element it fills gets the same phase, so the mark and the verb flash
// together instead of drifting apart.
func workingShimmerEffect(seconds float64) shader.Effect {
	return workingShimmer.Effect(shader.Options{
		Uniforms: map[string]any{"Time": float32(seconds)},
	})
}

// workingShimmerFor is the shimmer the running line paints this frame, and
// whether it paints it: off under reduced motion, and in a state that asks for
// the user or is already winding down, where a light would read as progress.
func workingShimmerFor(kind workingKind, elapsed time.Duration, reduce bool) (shader.Effect, bool) {
	if reduce || elapsed < 0 {
		return shader.Effect{}, false
	}
	switch kind {
	case workingThinking, workingReplying, workingTool:
		return workingShimmerEffect(elapsed.Seconds()), true
	default:
		return shader.Effect{}, false
	}
}
