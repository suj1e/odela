package desktop

import (
	"strings"
	"unicode/utf8"
)

// chatTitle receives the first user prompt from chat. If the session still
// carries the folder-derived default name, it becomes the session title.
func (a *App) chatTitle(title string) {
	title = strings.TrimSpace(title)
	if title == "" {
		return
	}
	a.liveTitle.Store(&title)
	a.invalidate()
}

func (a *App) applyLiveTitle() {
	title := a.liveTitle.Swap(nil)
	if title == nil {
		return
	}
	i := a.spaceIndex(a.activeSpace)
	if i < 0 {
		return
	}
	space := &a.spaces[i]
	defaultName := sessionLabel(space.Path)
	if space.Name != "" && space.Name != defaultName {
		// A manual rename wins over the automatic first-prompt title.
		return
	}
	titleText := strings.Join(strings.Fields(*title), " ")
	runes := []rune(titleText)
	if len(runes) > 48 {
		titleText = strings.TrimSpace(string(runes[:48])) + "…"
	}
	if titleText == "" || utf8.RuneCountInString(titleText) == 0 {
		return
	}
	space.Name = titleText
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
}
