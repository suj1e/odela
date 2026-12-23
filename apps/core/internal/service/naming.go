package service

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// Palette is the default Bot avatar color palette (mirrors the desktop design).
var Palette = []string{
	"#3ecf9a", // mint
	"#9b5cf6", // violet
	"#ec4fa0", // pink
	"#3b82f6", // blue
	"#3fbf6f", // green
	"#f97316", // orange
	"#f2c14e", // amber
	"#ef5f5f", // coral
}

// DefaultColor is the color assigned to the auto-created default Bot.
const DefaultColor = "#3ecf9a"

var nameWords = []string{
	"nimbus", "pebble", "lumen", "ember", "mochi", "quartz", "willow", "atlas",
	"juniper", "clover", "echo", "hazel", "maple", "nori", "opal", "poppy",
	"rune", "sora", "tango", "wren", "yuzu", "zephyr",
}

var (
	namePattern  = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
	colorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
)

const maxBotNameLen = 32

// ValidBotName enforces the name rule shared by workspace directories and hc --name.
func ValidBotName(name string) bool {
	return namePattern.MatchString(name)
}

func randomNameBase() string {
	return nameWords[rand.IntN(len(nameWords))]
}

func randomAvatar() model.Avatar {
	return model.Avatars[rand.IntN(len(model.Avatars))]
}

// uniqueNameLocked resolves collisions by appending -2, -3, ... and checks
// both existing bot names and workspace directories.
func (s *Service) uniqueNameLocked(base string) (string, error) {
	metas, err := s.store.ListMeta()
	if err != nil {
		return "", err
	}
	taken := make(map[string]struct{}, len(metas))
	for _, meta := range metas {
		taken[meta.Name] = struct{}{}
	}
	for i := 1; i <= 10000; i++ {
		candidate := base
		if i > 1 {
			suffix := fmt.Sprintf("-%d", i)
			trimmed := base
			if len(trimmed) > maxBotNameLen-len(suffix) {
				trimmed = trimmed[:maxBotNameLen-len(suffix)]
			}
			candidate = trimmed + suffix
		}
		if !ValidBotName(candidate) {
			continue
		}
		if _, exists := taken[candidate]; exists {
			continue
		}
		if _, err := os.Stat(filepath.Join(s.workspaceRoot, candidate)); err == nil {
			continue
		} else if !errors.Is(err, os.ErrNotExist) {
			return "", err
		}
		return candidate, nil
	}
	return "", errors.New("unable to allocate a unique bot name")
}

func normalizeColor(raw string) (string, error) {
	color := strings.ToLower(strings.TrimSpace(raw))
	if !colorPattern.MatchString(color) {
		return "", model.NewError(model.CodeInvalidColor, model.KindInvalidColor,
			"invalid color "+raw+": expected #rrggbb")
	}
	return color, nil
}

// pickColorLocked chooses an unused palette color, falling back to any palette color.
func (s *Service) pickColorLocked() (string, error) {
	metas, err := s.store.ListMeta()
	if err != nil {
		return "", err
	}
	used := make(map[string]struct{}, len(metas))
	for _, meta := range metas {
		used[meta.Color] = struct{}{}
	}
	candidates := make([]string, 0, len(Palette))
	for _, c := range Palette {
		if _, ok := used[c]; !ok {
			candidates = append(candidates, c)
		}
	}
	if len(candidates) == 0 {
		candidates = Palette
	}
	return candidates[rand.IntN(len(candidates))], nil
}

// withinRoot reports whether target is strictly inside root (after cleaning).
func withinRoot(root, target string) bool {
	rootAbs, err := filepath.Abs(root)
	if err != nil {
		return false
	}
	targetAbs, err := filepath.Abs(target)
	if err != nil {
		return false
	}
	rel, err := filepath.Rel(rootAbs, targetAbs)
	if err != nil || rel == "" || rel == "." || filepath.IsAbs(rel) {
		return false
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return false
	}
	return true
}

func truncateRunes(text string, max int) string {
	runes := []rune(text)
	if len(runes) <= max {
		return text
	}
	return string(runes[:max]) + "…"
}
