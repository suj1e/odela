package desktop

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os/exec"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type titleResult struct {
	spaceID string
	title   string
}

// chatTitle starts a background model call that turns the first user prompt
// into a short session title. The folder-derived default stays visible until
// the title is ready; manual renames win.
func (a *App) chatTitle(prompt string) {
	prompt = strings.TrimSpace(prompt)
	if prompt == "" || strings.HasPrefix(prompt, "/") {
		return
	}
	i := a.spaceIndex(a.activeSpace)
	if i < 0 {
		return
	}
	space := a.spaces[i]
	if space.SessionID == "" || (space.Name != "" && space.Name != sessionLabel(space.Path)) {
		return
	}
	a.titleMu.Lock()
	if a.titlePending == nil {
		a.titlePending = make(map[string]bool)
	}
	if a.titlePending[space.ID] {
		a.titleMu.Unlock()
		return
	}
	a.titlePending[space.ID] = true
	a.titleMu.Unlock()

	harness := strings.ToLower(strings.TrimSpace(space.Harness))
	if harness == "" {
		harness = strings.ToLower(strings.TrimSpace(a.shell.Session.Harness))
	}
	model := strings.TrimSpace(a.shell.Session.Model)
	go a.generateTitle(space.ID, space.SessionID, space.Path, harness, model, prompt)
}

func (a *App) generateTitle(spaceID, sessionID, path, harness, model, prompt string) {
	defer func() {
		a.titleMu.Lock()
		delete(a.titlePending, spaceID)
		a.titleMu.Unlock()
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	title := generateTitleWith(ctx, harness, model, path, prompt)
	if title == "" {
		log.Printf("desktop: title generation failed for %s/%s", harness, model)
		return
	}
	log.Printf("desktop: title for %s = %q", spaceID, title)
	a.liveTitle.Store(&titleResult{spaceID: spaceID, title: title})
	if a.core != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		var cmd protocol.Command
		if err := cmd.FromCommandSessionRename(protocol.CommandSessionRename{
			Id:              fmt.Sprintf("rename-%d", time.Now().UnixNano()),
			ProtocolVersion: protocol.V1,
			SessionId:       sessionID,
			Title:           title,
			Type:            protocol.CommandTypeSessionRename,
		}); err == nil {
			_ = a.core.Send(ctx, cmd)
		}
	}
	a.invalidate()
}

func generateTitleWith(ctx context.Context, harness, model, dir, prompt string) string {
	prompts := []string{
		"Give this coding task a specific 3-6 word title. Use the same language as the user. " +
			"Reply with only the title; never use the words title, request, session, or instructions.\n\nTask:\n" + prompt,
		"Summarize the task below as a short noun phrase for a sidebar tab. Reply with only the phrase.\n\n" + prompt,
	}
	for _, instruction := range prompts {
		title := runTitleCommand(ctx, harness, model, dir, instruction)
		if validTitle(title) {
			return title
		}
	}
	return ""
}

func runTitleCommand(ctx context.Context, harness, model, dir, instruction string) string {
	binary := "omp"
	args := []string{"-p", "--mode", "json", "--no-session", "--no-tools", "--no-context-files",
		"--no-skills", "--no-rules", "--no-extensions", "--no-lsp", "--thinking", "off"}
	if harness == "pi" {
		binary = "pi"
		args = []string{"-p", "--mode", "json", "--no-session", "--no-tools", "--no-extensions",
			"--no-skills", "--no-prompt-templates", "--thinking", "off"}
	}
	if model != "" {
		args = append(args, "--model", model)
	}
	args = append(args, "--", instruction)

	cmd := exec.CommandContext(ctx, binary, args...)
	hideConsole(cmd)
	if dir != "" {
		cmd.Dir = dir
	}
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return parseTitleOutput(out)
}

func parseTitleOutput(out []byte) string {
	var title string
	scanner := bufio.NewScanner(strings.NewReader(string(out)))
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var frame struct {
			Type    string `json:"type"`
			Message struct {
				Role    string          `json:"role"`
				Content json.RawMessage `json:"content"`
			} `json:"message"`
		}
		if json.Unmarshal([]byte(line), &frame) == nil && frame.Type == "message_end" && frame.Message.Role == "assistant" {
			var parts []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			}
			if json.Unmarshal(frame.Message.Content, &parts) == nil {
				for _, part := range parts {
					if part.Type == "text" && strings.TrimSpace(part.Text) != "" {
						title = part.Text
					}
				}
			}
			continue
		}
		if title == "" {
			title = line
		}
	}
	return normalizeTitle(title)
}

func isMetaTitle(title string) bool {
	lower := strings.ToLower(strings.TrimSpace(title))
	for _, bad := range []string{"coding session title", "title request"} {
		if strings.Contains(lower, bad) {
			return true
		}
	}
	return false
}

func validTitle(title string) bool {
	title = strings.TrimSpace(title)
	if title == "" || len([]rune(title)) > 80 {
		return false
	}
	lower := strings.ToLower(title)
	for _, bad := range []string{
		"coding session title", "title request", "return only",
		"user message", "do not use", "title for this", "sidebar tab",
	} {
		if strings.Contains(lower, bad) {
			return false
		}
	}
	words := strings.Fields(title)
	ascii := true
	for _, r := range title {
		if r > 127 {
			ascii = false
			break
		}
	}
	if ascii && (len(words) < 2 || len(words) > 10) {
		return false
	}
	return true
}

func normalizeTitle(title string) string {
	title = strings.TrimSpace(title)
	if i := strings.IndexByte(title, '\n'); i >= 0 {
		title = title[:i]
	}
	title = strings.Trim(title, " \t\"'`“”")
	title = strings.TrimPrefix(title, "Title:")
	title = strings.TrimSpace(title)
	if title == "" {
		return ""
	}
	runes := []rune(title)
	if len(runes) > 60 {
		title = strings.TrimSpace(string(runes[:60])) + "…"
	}
	return title
}

func (a *App) applyLiveTitle() {
	result := a.liveTitle.Swap(nil)
	if result == nil {
		return
	}
	i := a.spaceIndex(result.spaceID)
	if i < 0 {
		return
	}
	space := &a.spaces[i]
	if space.Name != "" && space.Name != sessionLabel(space.Path) {
		// A manual rename wins over a late model title.
		return
	}
	space.Name = result.title
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
}
