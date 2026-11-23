package settings

import (
	"os"
	"runtime"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
)

func TestCurrentMachineUsesLocalFacts(t *testing.T) {
	host, err := os.Hostname()
	if err != nil {
		t.Fatalf("os.Hostname: %v", err)
	}
	m := CurrentMachine()
	if m.Hostname != host {
		t.Fatalf("hostname = %q, want %q", m.Hostname, host)
	}
	if m.OS != osLabel(runtime.GOOS) || m.OS == "" {
		t.Fatalf("os = %q", m.OS)
	}
	if m.Arch != runtime.GOARCH {
		t.Fatalf("arch = %q, want %q", m.Arch, runtime.GOARCH)
	}
	if m.Version != Version {
		t.Fatalf("version = %q, want %q", m.Version, Version)
	}
}

func TestOSLabel(t *testing.T) {
	cases := map[string]string{
		"darwin":  "macOS",
		"windows": "Windows",
		"linux":   "Linux",
		"plan9":   "plan9",
	}
	for in, want := range cases {
		if got := osLabel(in); got != want {
			t.Errorf("osLabel(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestViewMachinesShowsOnlyThisMachine(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("本机"); err != nil {
		t.Fatalf("click 本机: %v", err)
	}
	tt.Frame()
	host, err := os.Hostname()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"本机信息", "主机名", host, "操作系统", osLabel(runtime.GOOS),
		"架构", runtime.GOARCH, "应用版本", Version, "M2", "远程机器与配对",
	} {
		if !tt.HasText(want) {
			t.Fatalf("machines section missing %q in %q", want, tt.Texts())
		}
	}
	for _, fake := range []string{
		"添加机器", "添加远程机器", "配对新机器", "连接远程", "远程机器列表",
	} {
		if tt.HasText(fake) {
			t.Fatalf("machines section shows fake remote action %q", fake)
		}
	}
}

type fakeUpdateController struct {
	checks    int
	automatic bool
	downloads bool
	available string
	last      time.Time
}

func (f *fakeUpdateController) CheckForUpdates()              { f.checks++ }
func (f *fakeUpdateController) AutomaticChecks() bool         { return f.automatic }
func (f *fakeUpdateController) SetAutomaticChecks(on bool)    { f.automatic = on }
func (f *fakeUpdateController) AutomaticDownloads() bool      { return f.downloads }
func (f *fakeUpdateController) SetAutomaticDownloads(on bool) { f.downloads = on }
func (f *fakeUpdateController) AvailableVersion() string      { return f.available }
func (f *fakeUpdateController) LastCheck() time.Time          { return f.last }

func TestViewUpdatesShowsUserFacingControls(t *testing.T) {
	v := New(testStore(t))
	updates := &fakeUpdateController{
		automatic: true,
		available: "0.2.0",
		last:      time.Date(2026, 11, 23, 12, 0, 0, 0, time.Local),
	}
	v.SetUpdateController(updates)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("更新"); err != nil {
		t.Fatalf("click 更新: %v", err)
	}
	tt.Frame()
	for _, want := range []string{
		"版本与更新", "当前版本", Version, "发现新版本 0.2.0", "检查更新",
		"自动检查更新", "自动下载并安装", "上次检查", "2026-11-23 12:00",
	} {
		if !tt.HasText(want) {
			t.Fatalf("updates section missing %q in %q", want, tt.Texts())
		}
	}
	for _, old := range []string{
		"没有自动更新", "签名、公证与自动更新在后续版本提供",
		"M1 安装包未做系统代码签名",
	} {
		if tt.HasText(old) {
			t.Fatalf("updates section still shows %q", old)
		}
	}
	if err := tt.Click("检查更新…"); err != nil {
		t.Fatalf("click check updates: %v", err)
	}
	if updates.checks != 1 {
		t.Fatalf("check updates calls = %d", updates.checks)
	}
}
