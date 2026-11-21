package chat

import "github.com/egoist/mygo/ui"

// The shell's prototype palette, repeated here because panes never import the
// shell's internals.
var (
	colCanvas       = ui.Hex("#171716")
	colSubtle       = ui.Hex("#242423")
	colRaised       = ui.Hex("#222220")
	colText         = ui.Hex("#f1f1ee")
	colSecondary    = ui.Hex("#b3b3ad")
	colTertiary     = ui.Hex("#969690")
	colBorderStrong = ui.Hex("#474743")
)

var (
	colSelected = ui.Hex("#333330")
	colHover    = ui.Hex("#2b2b29")
	colSuccess  = ui.Hex("#75c897")
	colWarning  = ui.Hex("#deb967")
	colDanger   = ui.Hex("#ed8a82")
	colPrime    = ui.Hex("#a595ff")
	colFocus    = ui.Hex("#82b5ff")
)

func maxf(a, b float32) float32 {
	if a > b {
		return a
	}
	return b
}

func minf(a, b float32) float32 {
	if a < b {
		return a
	}
	return b
}
