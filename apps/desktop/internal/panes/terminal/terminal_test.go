package terminal

import (
	"runtime"
	"strings"
	"testing"
	"time"

	term "github.com/egoist/mygo/plugins/terminal"
	"github.com/egoist/mygo/ui"
)

func TestPaneMetadataAndCloseBeforeStart(t *testing.T) {
	p := New(Config{Dir: t.TempDir()})
	if p.ID() != "terminal" {
		t.Fatalf("ID = %q", p.ID())
	}
	if got := p.Kind(); got != "terminal" {
		t.Fatalf("Kind = %q", got)
	}
	if p.Title() == "" {
		t.Fatal("Title must not be empty")
	}
	// Closing before the first frame must not start or panic.
	if err := p.Close(); err != nil {
		t.Fatalf("Close before start: %v", err)
	}
	if err := p.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
	if got := p.status(); got != "已关闭" {
		t.Fatalf("status after Close = %q", got)
	}
}

func TestTerminalRunsAndCloses(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("test uses /bin/sh")
	}
	if err := term.Load(); err != nil {
		t.Skipf("libghostty-vt unavailable: %v", err)
	}

	p := New(Config{
		Command: []string{"/bin/sh", "-c", "printf hello-from-terminal; exit 3"},
		Dir:     t.TempDir(),
	})
	tt := p.ensure()
	if tt == nil {
		t.Skipf("terminal could not start: %s", p.message())
	}
	select {
	case <-tt.Done():
	case <-time.After(20 * time.Second):
		_ = p.Close()
		t.Fatal("terminal did not exit")
	}
	if got := tt.ExitCode(); got != 3 {
		t.Errorf("ExitCode = %d, want 3", got)
	}
	if text := tt.Text(); !strings.Contains(text, "hello-from-terminal") {
		t.Errorf("Text = %q, want the program output", text)
	}
	if got := p.status(); !strings.Contains(got, "已退出") {
		t.Errorf("status = %q, want an exit status", got)
	}
	if err := p.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
}

func TestContentRendersClosedTerminalWithoutHeader(t *testing.T) {
	p := New(Config{Dir: t.TempDir()})
	if err := p.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	tester := ui.NewTester(p.Content, 480, 360)
	tester.Frame()

	if !tester.HasText("终端未运行") {
		t.Fatalf("Content must show the closed terminal state; texts: %v", tester.Texts())
	}
	if _, ok := tester.Find("重新打开"); !ok {
		t.Fatalf("Content must offer reopening; texts: %v", tester.Texts())
	}
	if _, ok := tester.Find("终端"); ok {
		t.Fatalf("Content must not draw the pane header; texts: %v", tester.Texts())
	}
}

func TestViewKeepsStandaloneHeader(t *testing.T) {
	p := New(Config{Dir: t.TempDir()})
	if err := p.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	tester := ui.NewTester(p.View, 480, 360)
	tester.Frame()

	if _, ok := tester.Find("终端"); !ok {
		t.Fatalf("View must keep the pane header; texts: %v", tester.Texts())
	}
	if !tester.HasText("已关闭") {
		t.Fatalf("View header must show the status; texts: %v", tester.Texts())
	}
	if !tester.HasText("终端未运行") {
		t.Fatalf("View must include Content; texts: %v", tester.Texts())
	}
}

func TestSetDirBeforeStart(t *testing.T) {
	p := New()
	dir := t.TempDir()
	p.SetDir(dir)

	if p.cfg.Dir != dir {
		t.Fatalf("cfg.Dir = %q, want %q", p.cfg.Dir, dir)
	}
	if got := p.dir(); got != dir {
		t.Fatalf("dir() = %q, want %q", got, dir)
	}
	if p.term != nil || p.started || p.closed {
		t.Fatalf("SetDir before the first frame must not start a terminal")
	}
}

func TestSetDirRestartsTerminalInNewDir(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("test uses /bin/sh")
	}
	if err := term.Load(); err != nil {
		t.Skipf("libghostty-vt unavailable: %v", err)
	}

	first, second := t.TempDir(), t.TempDir()
	p := New(Config{Command: []string{"/bin/sh", "-c", "pwd"}, Dir: first})
	tt := p.ensure()
	if tt == nil {
		t.Skipf("terminal could not start: %s", p.message())
	}
	select {
	case <-tt.Done():
	case <-time.After(20 * time.Second):
		_ = p.Close()
		t.Fatal("first terminal did not exit")
	}
	if text := tt.Text(); !strings.Contains(text, first) {
		t.Fatalf("first terminal Text = %q, want %q", text, first)
	}

	p.SetDir(second)
	if p.cfg.Dir != second {
		t.Fatalf("cfg.Dir = %q, want %q", p.cfg.Dir, second)
	}
	tt = p.ensure()
	if tt == nil {
		t.Fatalf("a new terminal must start after SetDir: %s", p.message())
	}
	select {
	case <-tt.Done():
	case <-time.After(20 * time.Second):
		_ = p.Close()
		t.Fatal("second terminal did not exit")
	}
	if text := tt.Text(); !strings.Contains(text, second) {
		t.Fatalf("second terminal Text = %q, want %q", text, second)
	}
	if err := p.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
}

func TestSetDirClosesRunningTerminal(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("test uses /bin/sh")
	}
	if err := term.Load(); err != nil {
		t.Skipf("libghostty-vt unavailable: %v", err)
	}

	p := New(Config{Command: []string{"/bin/sh", "-c", "sleep 30"}, Dir: t.TempDir()})
	tt := p.ensure()
	if tt == nil {
		t.Skipf("terminal could not start: %s", p.message())
	}
	select {
	case <-tt.Done():
		t.Skip("terminal exited before the switch")
	default:
	}

	next := t.TempDir()
	p.SetDir(next)
	if p.term != nil || p.started || p.closed {
		t.Fatalf("SetDir must forget the old terminal: term=%v started=%v closed=%v",
			p.term != nil, p.started, p.closed)
	}
	select {
	case <-tt.Done():
	case <-time.After(10 * time.Second):
		t.Fatal("the old terminal must close")
	}
	if got := p.dir(); got != next {
		t.Fatalf("dir() = %q, want %q", got, next)
	}
	if fresh := p.ensure(); fresh == nil {
		t.Fatalf("the next frame must start a new terminal: %s", p.message())
	}
	if err := p.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
}
