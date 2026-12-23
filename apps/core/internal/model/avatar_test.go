package model_test

import (
	"testing"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestAvatarDerivationVectors(t *testing.T) {
	cases := map[string]model.Avatar{
		"odela":          "blob-4",
		"b_0123456789ab": "blob-3",
		"b_9a8b7c6d5e4f": "blob-4",
		"alpha":          "blob-2",
		"z1":             "blob-2",
	}
	for id, want := range cases {
		if got := model.DeriveAvatar(id); got != want {
			t.Errorf("DeriveAvatar(%q) = %s, want %s", id, got, want)
		}
	}
	for _, a := range model.Avatars {
		if !model.ValidAvatar(string(a)) {
			t.Errorf("ValidAvatar(%q) = false", a)
		}
	}
	for _, bad := range []string{"", "blob-5", "blob-", "shape-0", "BLOB-0"} {
		if model.ValidAvatar(bad) {
			t.Errorf("ValidAvatar(%q) = true, want false", bad)
		}
	}
	if got := model.EffectiveAvatar("odela", ""); got != "blob-4" {
		t.Errorf("EffectiveAvatar legacy = %s, want blob-4", got)
	}
	if got := model.EffectiveAvatar("odela", "blob-1"); got != "blob-1" {
		t.Errorf("EffectiveAvatar explicit = %s, want blob-1", got)
	}
}
