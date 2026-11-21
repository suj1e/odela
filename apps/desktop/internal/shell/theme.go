package shell

import "github.com/egoist/mygo/ui"

// The prototype's palette. Keeping it here (rather than restyling the theme)
// leaves the built-in panes on their own theme while the shell frame matches
// .prototypes/desktop.
var (
	colCanvas       = ui.Hex("#171716")
	colFrame        = ui.Hex("#121211")
	colSidebar      = ui.Hex("#1b1b1a")
	colSubtle       = ui.Hex("#242423")
	colHover        = ui.Hex("#2b2b29")
	colSelected     = ui.Hex("#333330")
	colRaised       = ui.Hex("#222220")
	colText         = ui.Hex("#f1f1ee")
	colSecondary    = ui.Hex("#b3b3ad")
	colTertiary     = ui.Hex("#969690")
	colBorder       = ui.Hex("#343431")
	colBorderStrong = ui.Hex("#474743")
	colFocus        = ui.Hex("#82b5ff")
	colPrime        = ui.Hex("#a595ff")
	colSuccess      = ui.Hex("#75c897")
	colWarning      = ui.Hex("#deb967")
	colDanger       = ui.Hex("#ed8a82")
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
