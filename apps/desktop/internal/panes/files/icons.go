package files

import (
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// fileKind groups the extensions the tree's rows distinguish. Icons are
// decoration only: the row's own texts name the file to assistive
// technology.
type fileKind int

const (
	kindFile fileKind = iota
	kindFolder
	kindGo
	kindMarkdown
	kindData
	kindImage
	kindArchive
	kindShell
	kindWeb
	kindConfig
)

// fileKindOf maps a file name to the icon kind its extension or, for the
// extensionless tooling files, its whole name picks.
func fileKindOf(name string) fileKind {
	base := strings.ToLower(filepath.Base(name))
	switch base {
	case "dockerfile", "makefile", "justfile", "procfile",
		".gitignore", ".gitattributes", ".gitmodules", ".editorconfig", ".npmrc":
		return kindConfig
	}
	if strings.HasPrefix(base, ".env") {
		return kindConfig
	}
	switch filepath.Ext(base) {
	case ".go", ".mod", ".sum":
		return kindGo
	case ".md", ".markdown", ".mdx":
		return kindMarkdown
	case ".json", ".jsonc", ".json5", ".yaml", ".yml":
		return kindData
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".bmp", ".avif", ".tif", ".tiff":
		return kindImage
	case ".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".zst", ".7z", ".rar", ".jar":
		return kindArchive
	case ".sh", ".bash", ".zsh", ".fish", ".ps1", ".bat", ".cmd":
		return kindShell
	case ".html", ".htm", ".css", ".scss", ".sass", ".less", ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".vue", ".svelte":
		return kindWeb
	case ".toml", ".ini", ".cfg", ".conf", ".env", ".properties":
		return kindConfig
	}
	return kindFile
}

// fileIcon returns the glyph for a row: the folder mark for a directory,
// otherwise the file kind's, parsed once at start.
func fileIcon(name string, isDir bool) *ui.SVG {
	if isDir {
		return fileIcons[kindFolder]
	}
	return fileIcons[fileKindOf(name)]
}

// fileIcons reuses the shell's folder and terminal marks, and keeps the
// file marks here in the same 24-unit stroke style.
var fileIcons = map[fileKind]*ui.SVG{
	kindFile:     mustSVG(`<path d="M6.5 3.5h7L19 9v11.5H6.5Z"/><path d="M13.5 3.5V9H19"/>`),
	kindFolder:   shell.Glyph("folder"),
	kindGo:       mustSVG(`<path d="M6.5 3.5h7L19 9v11.5H6.5Z"/><path d="M13.5 3.5V9H19"/><path d="M14.2 13.1a2.6 2.6 0 1 0 .1 4h-2.3"/>`),
	kindMarkdown: mustSVG(`<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M7 15V9l2.5 3L12 9v6"/><path d="M15.5 12.6v2.6M14.2 14l1.3 1.3L16.8 14"/>`),
	kindData:     mustSVG(`<path d="M9.5 4.5c-1.7 0-2 1.2-2 2.8v1.6c0 1.2-.8 1.9-2 2.4 1.2.5 2 1.2 2 2.4v1.6c0 1.6.3 2.8 2 2.8"/><path d="M14.5 4.5c1.7 0 2 1.2 2 2.8v1.6c0 1.2.8 1.9 2 2.4-1.2.5-2 1.2-2 2.4v1.6c0 1.6-.3 2.8-2 2.8"/>`),
	kindImage:    mustSVG(`<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m5 18 4.5-4.5 3 3 3-3L20 18"/>`),
	kindArchive:  mustSVG(`<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M12 3.5v2.5M12 8v2M12 12v2"/><rect x="10.5" y="15.5" width="3" height="3" rx="0.8"/>`),
	kindShell:    shell.Glyph("terminal"),
	kindWeb:      mustSVG(`<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 8.5h17"/><path d="m10 11.5-2.2 2.2L10 15.9M14 11.5l2.2 2.2L14 15.9"/>`),
	kindConfig:   mustSVG(`<path d="M4.5 7.5h9M17.5 7.5h2M4.5 12h4M12.5 12h7M4.5 16.5h9M17.5 16.5h2"/><circle cx="15.5" cy="7.5" r="1.8"/><circle cx="10.5" cy="12" r="1.8"/><circle cx="15.5" cy="16.5" r="1.8"/>`),
}

// mustSVG parses one icon in the shared stroke style, once at start.
func mustSVG(body string) *ui.SVG {
	return ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">` + body + `</svg>`))
}
