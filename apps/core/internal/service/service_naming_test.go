package service

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestNamingRulesColorsAndContainment(t *testing.T) {
	valid := []string{"odela", "a", "a-b_c9", strings.Repeat("a", 32)}
	for _, name := range valid {
		if !ValidBotName(name) {
			t.Errorf("ValidBotName(%q) = false, want true", name)
		}
	}
	invalid := []string{"", "Default", "-a", "_a", "a/b", "../x", "a b", "a.b", strings.Repeat("a", 33), "中文"}
	for _, name := range invalid {
		if ValidBotName(name) {
			t.Errorf("ValidBotName(%q) = true, want false", name)
		}
	}
	color, err := normalizeColor(" #ABCDEF ")
	if err != nil || color != "#abcdef" {
		t.Fatalf("normalizeColor = %q, %v", color, err)
	}
	for _, bad := range []string{"red", "#12345", "#1234567", "#gggggg", ""} {
		_, err := normalizeColor(bad)
		appErr, ok := model.AsError(err)
		if !ok || appErr.Code != model.CodeInvalidColor || appErr.Kind != model.KindInvalidColor {
			t.Errorf("normalizeColor(%q) err = %v, want invalid_color", bad, err)
		}
	}
	root := filepath.Join(t.TempDir(), "root")
	if !withinRoot(root, filepath.Join(root, "odela")) || !withinRoot(root, filepath.Join(root, "a", "b")) {
		t.Fatal("inside workspace should be within root")
	}
	for _, bad := range []string{root, filepath.Join(root, "..", "other"), filepath.Join(root, "..", "root2")} {
		if withinRoot(root, bad) {
			t.Errorf("withinRoot(%q, %q) = true, want false", root, bad)
		}
	}
	if got := truncateRunes("你好世界", 2); got != "你好…" {
		t.Fatalf("truncateRunes = %q", got)
	}
}

func TestSuggestReturnsUnoccupiedValidNameWithoutSideEffects(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "b_existing", "nimbus", "")
	before, err := h.store.ListMeta()
	if err != nil {
		t.Fatal(err)
	}
	fakeBefore := h.fakeState(t)
	sug, err := h.svc.SuggestBot(context.Background(), "")
	if err != nil {
		t.Fatalf("SuggestBot: %v", err)
	}
	if !ValidBotName(sug.Name) || sug.Name == "nimbus" {
		t.Fatalf("suggested name invalid/occupied: %q", sug.Name)
	}
	if !filepath.IsAbs(sug.Workspace) || sug.Workspace != filepath.Join(h.wsRoot, sug.Name) {
		t.Fatalf("suggested workspace = %q (root %q)", sug.Workspace, h.wsRoot)
	}
	if _, statErr := os.Stat(sug.Workspace); !errors.Is(statErr, os.ErrNotExist) {
		t.Fatalf("suggest created workspace or stat failed: %v", statErr)
	}
	if !paletteHas(sug.Color) {
		t.Fatalf("suggested color %q not in palette", sug.Color)
	}
	after, err := h.store.ListMeta()
	if err != nil || !reflect.DeepEqual(before, after) {
		t.Fatalf("suggest mutated bots: before=%+v after=%+v err=%v", before, after, err)
	}
	fakeAfter := h.fakeState(t)
	if len(fakeAfter.Calls) != len(fakeBefore.Calls) || len(fakeAfter.Terminals) != 0 {
		t.Fatalf("suggest called hc: calls %d->%d terminals=%d", len(fakeBefore.Calls), len(fakeAfter.Calls), len(fakeAfter.Terminals))
	}
	colored, err := h.svc.SuggestBot(context.Background(), "#ABCDEF")
	if err != nil || colored.Color != "#abcdef" {
		t.Fatalf("SuggestBot color = %+v, err=%v", colored, err)
	}
	_, err = h.svc.SuggestBot(context.Background(), "blue")
	requireAppError(t, err, model.CodeInvalidColor, model.KindInvalidColor)
}

func paletteHas(color string) bool {
	for _, c := range Palette {
		if c == color {
			return true
		}
	}
	return false
}

func TestUniqueNameSuffixesAndLengthLimit(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "b_nimbus", "nimbus", "")
	name, err := h.svc.uniqueNameLocked("nimbus")
	if err != nil || name != "nimbus-2" {
		t.Fatalf("unique name = %q, %v, want nimbus-2", name, err)
	}
	if err := os.MkdirAll(filepath.Join(h.wsRoot, "nimbus-2"), 0o755); err != nil {
		t.Fatal(err)
	}
	name, err = h.svc.uniqueNameLocked("nimbus")
	if err != nil || name != "nimbus-3" {
		t.Fatalf("unique name with dir collision = %q, %v, want nimbus-3", name, err)
	}
	h.seedBot(t, "b_long", strings.Repeat("a", 32), "")
	name, err = h.svc.uniqueNameLocked(strings.Repeat("a", 32))
	if err != nil || !ValidBotName(name) || len(name) > maxBotNameLen || name == strings.Repeat("a", 32) {
		t.Fatalf("long unique name = %q (len %d), err=%v", name, len(name), err)
	}
}

func TestResolveBotIDFirstThenNameAndAmbiguity(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "z1", "other", "")
	h.seedBot(t, "z2", "z1", "")
	h.seedBot(t, "b_alpha", "alpha", "")
	h.seedBot(t, "d1", "dup", "")
	h.seedBot(t, "d2", "dup", "")
	h.seedBot(t, model.DefaultBotID, model.DefaultBotName, "")

	meta, err := h.svc.resolveBot("z1")
	if err != nil || meta.ID != "z1" {
		t.Fatalf("id priority resolve = %+v, %v", meta, err)
	}
	meta, err = h.svc.resolveBot("alpha")
	if err != nil || meta.ID != "b_alpha" {
		t.Fatalf("name resolve = %+v, %v", meta, err)
	}
	_, err = h.svc.resolveBot("missing")
	requireAppError(t, err, model.CodeBotNotFound, model.KindBotNotFound)
	_, err = h.svc.resolveBot("dup")
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.resolveBot("../evil")
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)

	if _, err := h.svc.SendToUser(context.Background(), "alpha", "by name", nil); err != nil {
		t.Fatalf("SendToUser via name: %v", err)
	}
	msgs, err := h.store.ReadMessages("b_alpha")
	if err != nil || len(msgs) != 1 || msgs[0].Text != "by name" {
		t.Fatalf("messages on resolved id = %+v, %v", msgs, err)
	}
	if msgs, _ := h.store.ReadMessages("other"); len(msgs) != 0 {
		t.Fatalf("unexpected messages on other bot: %+v", msgs)
	}
}
