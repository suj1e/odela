package i18n

import "testing"

func TestCatalogAndFallback(t *testing.T) {
	SetLanguage(ZH)
	if got := L("设置"); got != "设置" {
		t.Fatalf("zh = %q", got)
	}
	SetLanguage(EN)
	defer SetLanguage(ZH)
	if got := L("设置"); got != "Settings" {
		t.Fatalf("en = %q", got)
	}
	if got := L("没有这个键"); got != "没有这个键" {
		t.Fatalf("fallback = %q", got)
	}
	if got := T("中文", "English"); got != "English" {
		t.Fatalf("T = %q", got)
	}
}
