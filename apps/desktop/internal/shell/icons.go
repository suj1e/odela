package shell

import (
	"fmt"

	"github.com/egoist/mygo/ui"
)

// The icon set is shared by the shell chrome and parsed once at start.
// ui.Icon fills from the text color, so every icon stays monochrome at the
// size the caller asks for.
var icons = map[string]*ui.SVG{
	"plus":        mustIcon(`<path d="M12 5v14M5 12h14"/>`),
	"bolt":        mustIcon(`<path d="M13 3 5 14h6l-1 7 8-11h-6Z"/>`),
	"sword":       mustIcon(`<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/>`),
	"pi":          mustIcon(`<path d="M6 8h12M9 8v10M15 8v10"/>`),
	"branch":      mustIcon(`<circle cx="7" cy="5.5" r="2.5"/><circle cx="7" cy="18.5" r="2.5"/><circle cx="17" cy="9" r="2.5"/><path d="M7 8v8M17 11.5c0 3.5-4 3.5-7 4.5"/>`),
	"arrow-down":  mustIcon(`<path d="M12 5v14M6 13l6 6 6-6"/>`),
	"arrow-up":    mustIcon(`<path d="M12 19V5M6 11l6-6 6 6"/>`),
	"caret":       mustIcon(`<path d="m10 7 5 5-5 5"/>`),
	"terminal":    mustIcon(`<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>`),
	"browser":     mustIcon(`<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 3.8 5.3 3.8 8.5S14.5 18.1 12 20.5C9.5 18.1 8.2 15.2 8.2 12S9.5 5.9 12 3.5Z"/>`),
	"panel-left":  mustIcon(`<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M9 4.5v15"/>`),
	"panel-right": mustIcon(`<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M15 4.5v15"/>`),
	"check":       mustIcon(`<path d="m5 12 4 4 10-10"/>`),
	"grid":        mustIcon(`<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>`),
	"list":        mustIcon(`<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>`),
	"settings":    mustIcon(`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/>`),
	"bot":         mustIcon(`<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4H8"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M9 13v2"/><path d="M15 13v2"/>`),
	"shield":      mustIcon(`<path d="M12 3.5 5.5 6v5.2c0 4 2.7 7.4 6.5 8.8 3.8-1.4 6.5-4.8 6.5-8.8V6Z"/><path d="m9.2 11.8 2 2 3.8-4"/>`),
	"folder":      mustIcon(`<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2.5h8.5A1.5 1.5 0 0 1 21 10v7.5A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5Z"/>`),
	"pencil":      mustIcon(`<path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10Z"/><path d="M13.5 6.5 17.5 10.5"/>`),
	"monitor":     mustIcon(`<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>`),
	"mic":         mustIcon(`<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>`),
	"paperclip":   mustIcon(`<path d="m8 12.5 6.5-6.5a3.5 3.5 0 0 1 5 5L10 20.5a5 5 0 0 1-7-7L12 4.5"/>`),
	"x":           mustIcon(`<path d="m6 6 12 12M18 6 6 18"/>`),
	"stop":        mustIcon(`<rect x="7" y="7" width="10" height="10" rx="1"/>`),
	"more":        mustIcon(`<circle cx="12" cy="6" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="18" r="1"/>`),
	"copy":        mustIcon(`<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>`),
	"grip":        mustIcon(`<circle cx="9" cy="7" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/>`),
	"expand":      mustIcon(`<path d="M14 4h6v6M10 20H4v-6M20 4l-6 6M4 20l6-6"/>`),
	"collapse":    mustIcon(`<path d="M20 10h-6V4M4 14h6v6M14 10l6-6M10 14l-6 6"/>`),
}

// Glyph returns a parsed prototype icon by name. Panes that already import
// the shell (chat does for shell.Pane) use this instead of a second parse.
func Glyph(name string) *ui.SVG {
	s, ok := icons[name]
	if !ok {
		panic("shell: unknown icon " + name)
	}
	return s
}

func mustIcon(body string) *ui.SVG {
	doc := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">%s</svg>`, body)
	return ui.MustParseSVG([]byte(doc))
}
