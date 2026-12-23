package service

import (
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestSniffAttachmentWhitelistAndRejections(t *testing.T) {
	valid := []struct {
		name string
		data []byte
		mime string
		kind string
	}{
		{"x.png", []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1}, "image/png", "image"},
		{"wrong.txt", []byte{0xff, 0xd8, 0xff, 1}, "image/jpeg", "image"},
		{"x.gif", []byte("GIF89a..."), "image/gif", "image"},
		{"x.webp", []byte("RIFF\x00\x00\x00\x00WEBPVP8 "), "image/webp", "image"},
		{"x.pdf", []byte("%PDF-1.4\n"), "application/pdf", "file"},
		{"x.json", []byte(`{"a":1}`), "application/json", "file"},
		{"x.md", []byte("# Title\n\nBody\n"), "text/markdown", "file"},
		{"x.csv", []byte("a,b\n1,2\n"), "text/csv", "file"},
		{"x.txt", []byte("hello 世界\n"), "text/plain", "file"},
		{"noext", []byte("plain text"), "text/plain", "file"},
	}
	for _, tc := range valid {
		mime, kind, err := sniffAttachmentMime(tc.name, tc.data)
		if err != nil || mime != tc.mime || kind != tc.kind {
			t.Errorf("sniff(%q) = %q/%q err=%v, want %q/%q", tc.name, mime, kind, err, tc.mime, tc.kind)
		}
	}
	invalid := []struct {
		name string
		data []byte
	}{
		{"evil.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg"></svg>`)},
		{"safe.txt", []byte(`<!DOCTYPE html><html><body>x</body></html>`)},
		{"safe.txt", []byte(`<html><script>alert(1)</script></html>`)},
		{"script.js", []byte("console.log(1)")},
		{"safe.txt", []byte("#!/bin/sh\necho hi\n")},
		{"x.zip", []byte{0x50, 0x4b, 0x03, 0x04, 1}},
		{"x.bin", []byte{0x1f, 0x8b, 8, 0}},
		{"x.exe", []byte{0x4d, 0x5a, 0x90, 0}},
		{"x.bin", []byte{0xff, 0xfe, 0xfd}},
		{"bad.json", []byte(`{not json}`)},
		{"x.bin", []byte{0, 1, 2, 3}},
	}
	for _, tc := range invalid {
		_, _, err := sniffAttachmentMime(tc.name, tc.data)
		appErr, ok := model.AsError(err)
		if !ok || appErr.Code != model.CodeUnsupportedAttachmentType || appErr.Kind != model.KindUnsupportedAttachmentType {
			t.Errorf("sniff(%q, %q) err=%v, want unsupported_attachment_type", tc.name, tc.data, err)
		}
	}
}

func TestCleanAttachmentName(t *testing.T) {
	if got := cleanAttachmentName("  my\x01\n file →.png  "); got != "my file →.png" {
		t.Fatalf("clean name = %q", got)
	}
	if got := cleanAttachmentName("a/b\\c.txt"); got != "a_b_c.txt" {
		t.Fatalf("separators clean = %q", got)
	}
	if got := cleanAttachmentName(" \n\x00 "); got != "attachment" {
		t.Fatalf("empty clean = %q", got)
	}
	long := cleanAttachmentName(strings.Repeat("你", 300) + ".txt")
	if n := len([]rune(long)); n != 255 {
		t.Fatalf("long name runes = %d, want 255", n)
	}
}
