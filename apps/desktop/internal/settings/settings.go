// Package settings holds the desktop application's typed preferences and the
// view that edits them. Settings live in a small JSON file under the user's
// config directory. Update state is owned by MyGo's updater plugin, not this
// preferences document.
package settings

import "strings"

// Languages, themes and accents are stored as stable identifiers so the UI can
// rename their labels without migrating files.
const (
	LanguageZH = "zh"
	LanguageEN = "en"

	ThemeSystem = "system"
	ThemeLight  = "light"
	ThemeDark   = "dark"

	AccentBlue   = "blue"
	AccentPurple = "purple"
	AccentGreen  = "green"
	AccentOrange = "orange"

	// WorkingEffect* are the composer's agent-working animations.
	WorkingEffectNeon       = "neon"
	WorkingEffectPaperPlane = "paper_plane"
	WorkingEffectNone       = "none"

	minTextScale = 0.8
	maxTextScale = 1.6
)

// General holds general preferences.
type General struct {
	// Language is the interface language; zh is the default.
	Language string `json:"language"`
}

// Appearance holds the look-and-feel preferences. Theme and Accent are stable
// identifiers; ReducedMotion and TextScale mirror the platform's accessibility
// settings without overriding them.
type Appearance struct {
	Theme         string  `json:"theme"`
	Accent        string  `json:"accent"`
	ReducedMotion bool    `json:"reduced_motion"`
	TextScale     float64 `json:"text_scale"`
	// WorkingEffect selects the composer animation while the agent works.
	WorkingEffect string `json:"working_effect"`
}

// Alerts holds the desktop notification preferences.
type Alerts struct {
	TurnComplete      bool `json:"turn_complete"`
	ApprovalNeeded    bool `json:"approval_needed"`
	BackgroundFailure bool `json:"background_failure"`
}

// Settings is the complete persisted document. Keep this type free of
// transient UI state; it is what goes to disk.
type Settings struct {
	General    General    `json:"general"`
	Appearance Appearance `json:"appearance"`
	Alerts     Alerts     `json:"alerts"`
	// Shortcuts overrides action accelerators by action ID, in the syntax
	// actions uses (CmdOrCtrl+Shift+P). A missing ID keeps the action's
	// default; an empty value clears the shortcut. The map is nil until the
	// user changes something, and an empty one is left out of the file.
	Shortcuts map[string]string `json:"shortcuts,omitempty"`
}

// Default returns the shipped defaults: Chinese UI, system theme, blue accent,
// platform motion, 100% text, paper-plane working effect, and every alert on.
func Default() Settings {
	return Settings{
		General: General{Language: LanguageZH},
		Appearance: Appearance{
			Theme:         ThemeSystem,
			Accent:        AccentBlue,
			TextScale:     1,
			WorkingEffect: WorkingEffectPaperPlane,
		},
		Alerts: Alerts{
			TurnComplete:      true,
			ApprovalNeeded:    true,
			BackgroundFailure: true,
		},
	}
}

// Normalize replaces unknown or out-of-range values with defaults. It is
// applied on load and before every save so a hand-edited file cannot put the
// view into an invalid state.
func (s *Settings) Normalize() {
	if s.General.Language != LanguageZH && s.General.Language != LanguageEN {
		s.General.Language = LanguageZH
	}
	switch s.Appearance.Theme {
	case ThemeSystem, ThemeLight, ThemeDark:
	default:
		s.Appearance.Theme = ThemeSystem
	}
	if !ValidAccent(s.Appearance.Accent) {
		s.Appearance.Accent = AccentBlue
	}
	if s.Appearance.TextScale == 0 {
		s.Appearance.TextScale = 1
	}
	if s.Appearance.TextScale < minTextScale {
		s.Appearance.TextScale = minTextScale
	}
	if s.Appearance.TextScale > maxTextScale {
		s.Appearance.TextScale = maxTextScale
	}
	if !ValidWorkingEffect(s.Appearance.WorkingEffect) {
		s.Appearance.WorkingEffect = WorkingEffectPaperPlane
	}
	// Hand-edited files can carry blank IDs and stray spaces; drop the
	// former and trim the latter. An empty value stays: it clears the
	// shortcut rather than restoring its default.
	for id, keys := range s.Shortcuts {
		if strings.TrimSpace(id) == "" {
			delete(s.Shortcuts, id)
			continue
		}
		s.Shortcuts[id] = strings.TrimSpace(keys)
	}
}

// ValidWorkingEffect reports whether effect is one the view offers.
func ValidWorkingEffect(effect string) bool {
	switch effect {
	case WorkingEffectNeon, WorkingEffectPaperPlane, WorkingEffectNone:
		return true
	}
	return false
}

// ValidAccent reports whether accent is one the view offers.
func ValidAccent(accent string) bool {
	switch accent {
	case AccentBlue, AccentPurple, AccentGreen, AccentOrange:
		return true
	}
	return false
}
