// Package terminal is the terminal pane: a libghostty-vt terminal from the
// MyGo terminal plugin, running the user's shell in the configured directory.
package terminal

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"

	term "github.com/egoist/mygo/plugins/terminal"

	"github.com/egoist/mygo/ui"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// Config configures a terminal pane. Zero values run the user's shell in the
// process working directory.
type Config struct {
	// Command is the program to run and its arguments; empty runs the
	// user's shell as a login shell.
	Command []string
	// Dir is the working directory; empty uses the process working
	// directory.
	Dir string
	// Env adds "KEY=value" entries to the program's environment.
	Env []string
	// ShellIntegration marks a local zsh prompt so resizing redraws it
	// cleanly, as terminal apps do.
	ShellIntegration bool
}

// Pane is the built-in terminal pane. The terminal starts on the first
// frame, so constructing the pane never spawns a shell.
type Pane struct {
	mu sync.Mutex

	cfg     Config
	term    *term.Terminal
	started bool
	closed  bool
	err     string
}

// New returns a terminal pane.
func New(configs ...Config) *Pane {
	cfg := Config{}
	if len(configs) > 0 {
		cfg = configs[0]
	}
	return &Pane{cfg: cfg}
}

// ID implements shell.Pane.
func (*Pane) ID() string { return "terminal" }

// Kind implements shell.Pane.
func (*Pane) Kind() protocol.PaneKind { return protocol.PaneKindTerminal }

// Title implements shell.Pane.
func (*Pane) Title() string { return i18n.L("终端") }

// TabTitle names the terminal's working directory.
func (p *Pane) TabTitle() string {
	if name := filepath.Base(filepath.Clean(p.dir())); name != "" && name != "." {
		return name
	}
	return i18n.L("终端")
}

// Colors and type from the desktop prototype's terminal token.
var (
	termBackground = ui.Hex("#111110")
	termForeground = ui.Hex("#deded9")
	termText       = ui.Hex("#f1f1ee")
	termMuted      = ui.Hex("#b3b3ad")
	termTertiary   = ui.Hex("#969690")
	termBorder     = ui.Hex("#343431")
	termDanger     = ui.Hex("#ed8a82")
)

func terminalTheme() *term.Theme {
	theme := term.DarkTheme()
	theme.Background = termBackground
	theme.Foreground = termForeground
	return theme
}

// View implements shell.Pane: a standalone header above the dock body.
func (p *Pane) View(c *ui.Context) {
	p.ensure()
	status := p.status()
	ui.Column(c).Fill().Background(termBackground).Children(func() {
		p.header(c, status)
		p.Content(c)
	})
}

// Content implements shell.PaneContent: the terminal card's body without a
// second pane header, as the dock prototype draws it.
func (p *Pane) Content(c *ui.Context) {
	tt := p.ensure()
	ui.Column(c).Fill().Background(termBackground).Children(func() {
		if msg := p.message(); msg != "" {
			ui.Text(c, msg).FontSize(10.5).TextColor(termDanger).
				Padding(8, 12).FillWidth()
		}
		if tt == nil {
			ui.Column(c).Fill().Center().Gap(8).Children(func() {
				ui.Text(c, i18n.L("终端未运行")).FontSize(14).Bold().TextColor(termText)
				ui.Text(c, p.emptyHint()).FontSize(11).TextColor(termMuted)
				if ui.Button(c, i18n.L("重新打开")).Clicked() {
					p.reopen()
					c.Invalidate()
				}
			})
			return
		}
		term.View(c, tt).Grow(1).FillWidth()
	})
}

func (p *Pane) header(c *ui.Context, status string) {
	ui.Row(c).FillWidth().Padding(8, 12).Gap(8).AlignItems(ui.Center).
		BorderWidth(0, 0, 1, 0).BorderColor(termBorder).Children(func() {
		ui.Text(c, i18n.L("终端")).FontSize(12).Bold().TextColor(termText)
		ui.Text(c, p.dir()).FontSize(10.5).TextColor(termTertiary)
		ui.Text(c, status).FontSize(10.5).TextColor(termMuted)
		ui.Spacer(c).Grow(1)
		if p.running() {
			if ui.Button(c, i18n.L("关闭")).FontSize(10.5).Clicked() {
				_ = p.Close()
				c.Invalidate()
			}
		}
	})
}

// SetDir changes the terminal's working directory. A terminal that already
// has a process closes, and the next frame starts a new one in dir; one not
// started yet just remembers dir.
func (p *Pane) SetDir(dir string) {
	p.mu.Lock()
	p.cfg.Dir = dir
	tt := p.term
	if tt != nil {
		// Forget the old terminal so ensure starts a new one; Close would
		// mark the pane closed instead.
		p.term = nil
		p.started = false
		p.closed = false
		p.err = ""
	}
	p.mu.Unlock()
	if tt != nil {
		_ = tt.Close()
	}
}

// Close stops the program (SIGHUP, then a kill after a moment), frees the
// terminal and marks the pane closed. The shell calls it when it closes the
// pane; Close is safe to call more than once and before the first frame.
func (p *Pane) Close() error {
	p.mu.Lock()
	tt := p.term
	p.term = nil
	p.closed = true
	p.err = ""
	p.mu.Unlock()
	if tt != nil {
		return tt.Close()
	}
	return nil
}

// reopen forgets the closed state so the next frame starts a new terminal.
// Call Close first when a terminal still runs.
func (p *Pane) reopen() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closed = false
	p.started = false
	p.err = ""
	p.term = nil
}

// ensure starts the terminal once, on the first frame.
func (p *Pane) ensure() *term.Terminal {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.started || p.closed {
		return p.term
	}
	p.started = true
	cfg := p.cfg
	if cfg.Dir == "" {
		cfg.Dir, _ = os.Getwd()
	}
	tt, err := term.New(term.Options{
		Command:          append([]string(nil), cfg.Command...),
		Dir:              cfg.Dir,
		Env:              append([]string(nil), cfg.Env...),
		ShellIntegration: cfg.ShellIntegration,
		Font:             term.Font{Size: 10.5},
		Padding:          term.Padding{X: 10, Y: 10},
		Theme:            terminalTheme(),
	})
	if err != nil {
		p.err = err.Error()
		return nil
	}
	p.term = tt
	return tt
}

func (p *Pane) running() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.term == nil {
		return false
	}
	select {
	case <-p.term.Done():
		return false
	default:
		return true
	}
}

// status is the pane's one-line state: running, exited with the program's
// code, closed, or the reason it could not start.
func (p *Pane) status() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.err != "" {
		return i18n.L("启动失败")
	}
	if p.term == nil {
		if p.closed {
			return i18n.L("已关闭")
		}
		return i18n.L("未启动")
	}
	select {
	case <-p.term.Done():
		return fmt.Sprintf("已退出（退出码 %d）", p.term.ExitCode())
	default:
		return i18n.L("运行中")
	}
}

func (p *Pane) message() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.err == "" {
		return ""
	}
	return "终端启动失败：" + p.err
}

func (p *Pane) emptyHint() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.err != "" {
		return "请确认 libghostty-vt 可用；打包应用由 mygo build 提供。"
	}
	return "终端已关闭。"
}

func (p *Pane) dir() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.cfg.Dir != "" {
		return p.cfg.Dir
	}
	dir, _ := os.Getwd()
	return dir
}

var _ shell.Pane = (*Pane)(nil)

var _ shell.PaneContent = (*Pane)(nil)
