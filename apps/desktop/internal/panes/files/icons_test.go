package files

import (
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestFileKindOf(t *testing.T) {
	cases := []struct {
		name string
		want fileKind
	}{
		{"main.go", kindGo},
		{"go.mod", kindGo},
		{"checksums.sum", kindGo},
		{"README.md", kindMarkdown},
		{"notes.markdown", kindMarkdown},
		{"page.mdx", kindMarkdown},
		{"data.json", kindData},
		{"lints.jsonc", kindData},
		{"config.yaml", kindData},
		{"photo.PNG", kindImage},
		{"icon.svg", kindImage},
		{"backup.tar.gz", kindArchive},
		{"bundle.zip", kindArchive},
		{"run.sh", kindShell},
		{"init.ps1", kindShell},
		{"index.html", kindWeb},
		{"app.tsx", kindWeb},
		{"styles.css", kindWeb},
		{"Cargo.toml", kindConfig},
		{"app.ini", kindConfig},
		{"Dockerfile", kindConfig},
		{"Makefile", kindConfig},
		{".gitignore", kindConfig},
		{".env.local", kindConfig},
		{"LICENSE", kindFile},
		{"noextension", kindFile},
		{"mystery.xyz", kindFile},
		{"trailingdot.", kindFile},
	}
	for _, tc := range cases {
		if got := fileKindOf(tc.name); got != tc.want {
			t.Errorf("fileKindOf(%q) = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestFileIconsDistinguishKinds(t *testing.T) {
	goIcon := fileIcon("main.go", false)
	mdIcon := fileIcon("README.md", false)
	unknownIcon := fileIcon("mystery.xyz", false)
	if goIcon == nil || mdIcon == nil || unknownIcon == nil {
		t.Fatal("every file kind must resolve an icon")
	}
	if goIcon == mdIcon || goIcon == unknownIcon || mdIcon == unknownIcon {
		t.Fatal("Go, Markdown and unknown files must show different icons")
	}
	if unknownIcon != fileIcons[kindFile] {
		t.Fatal("an unknown extension must use the generic file icon")
	}
	if fileIcon("main.go", true) != fileIcons[kindFolder] {
		t.Fatal("a directory must use the folder icon whatever its name")
	}
	if fileIcons[kindFolder] == nil || fileIcons[kindShell] == nil {
		t.Fatal("the folder and shell icons must reuse the shell's glyphs")
	}
}

func TestTreeRendersFileTypeIcons(t *testing.T) {
	root := t.TempDir()
	names := []string{"main.go", "README.md", "notes.xyz"}
	for _, name := range names {
		writeFile(t, filepath.Join(root, name), name)
	}

	p := New(Config{Root: root})
	tester := ui.NewTester(p.Content, 420, 640)
	tester.Frame()

	for _, name := range names {
		named := false
		for _, a := range tester.AccessAll() {
			if a.Role == ui.RoleTreeItem && strings.Contains(a.Name, name) {
				named = true
				break
			}
		}
		if !named {
			t.Fatalf("tree item %q must keep its accessible name; got %+v", name, tester.AccessAll())
		}
	}
	for _, label := range []string{"main.go", "README.md", "notes.xyz"} {
		if !tester.HasText(label) {
			t.Fatalf("tree must show %q; texts: %v", label, tester.Texts())
		}
	}

	img := tester.Image()
	scale := float32(img.Bounds().Dx()) / 420
	bg := ui.Hex("#1b1b1a")
	for _, name := range names {
		r, ok := tester.Find(name)
		if !ok {
			t.Fatalf("file name %q has no text box", name)
		}
		ink := 0
		x0, x1 := int((r.X-19)*scale), int((r.X-7)*scale)
		cy := int((r.Y + r.H/2) * scale)
		for y := cy - int(6*scale); y <= cy+int(6*scale); y++ {
			for x := x0; x < x1; x++ {
				if x < 0 || y < 0 || x >= img.Bounds().Dx() || y >= img.Bounds().Dy() {
					continue
				}
				c := img.RGBAAt(x, y)
				if channelDiff(c.R, bg.R)+channelDiff(c.G, bg.G)+channelDiff(c.B, bg.B) > 12 {
					ink++
				}
			}
		}
		if ink == 0 {
			t.Fatalf("%q must paint an icon left of its name", name)
		}
	}
}

func channelDiff(a, b uint8) int {
	if a > b {
		return int(a - b)
	}
	return int(b - a)
}
