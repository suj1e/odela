package desktop

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/panes/files"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// applyPreferences turns the stored appearance settings into the frame's
// theme and zoom. The system theme stays the default and keeps following the
// OS; explicit light/dark choices override it.
func (a *App) applyPreferences(c *ui.Context) {
	prefs := a.prefs.Settings()
	i18n.SetLanguage(prefs.General.Language)
	var base *ui.Theme
	switch prefs.Appearance.Theme {
	case settings.ThemeLight:
		base = ui.LightTheme()
	case settings.ThemeDark:
		base = ui.DarkTheme()
	default:
		base = c.Theme()
	}
	theme := *base
	if accent, ok := accentColor(prefs.Appearance.Accent); ok {
		theme = *theme.WithAccent(accent)
	}
	// One thin overlay scrollbar for every surface. MyGo's wheel glide stays
	// intact; views must not pin the offset on every frame.
	theme.ScrollbarWidth = 4
	theme.ScrollbarStyle = ui.ScrollbarStyle{
		TrackWidth: 8, ThumbWidth: 4, Radius: 2, MinLength: 30,
	}
	c.SetTheme(&theme)
	shell.SetPalette(&theme)
	chat.SetPalette(&theme)
	files.SetPalette(&theme)
	autoApprove := false
	if space, ok := a.currentSpace(); ok {
		autoApprove = space.ApprovalMode == "yolo"
	}
	if setter, ok := a.chat.(interface{ SetAutoApprove(bool) }); ok {
		setter.SetAutoApprove(autoApprove)
	}
	if setter, ok := a.chat.(interface{ SetWorkingEffect(string) }); ok {
		setter.SetWorkingEffect(prefs.Appearance.WorkingEffect)
	}
	if setter, ok := a.chat.(interface{ SetReducedMotion(bool) }); ok {
		setter.SetReducedMotion(prefs.Appearance.ReducedMotion)
	}
	if scale := float32(prefs.Appearance.TextScale); scale > 0 && c.Zoom() != scale {
		c.SetZoom(scale)
	}
}

func accentColor(value string) (ui.Color, bool) {
	switch value {
	case settings.AccentBlue:
		return ui.Hex("#3b82f6"), true
	case settings.AccentPurple:
		return ui.Hex("#a855f7"), true
	case settings.AccentGreen:
		return ui.Hex("#22c55e"), true
	case settings.AccentOrange:
		return ui.Hex("#f59e0b"), true
	default:
		return ui.Color{}, false
	}
}
