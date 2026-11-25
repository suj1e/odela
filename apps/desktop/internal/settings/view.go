package settings

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

var (
	languageValues = []string{LanguageZH, LanguageEN}
	languageLabels = []string{"中文", "English"}

	themeValues = []string{ThemeSystem, ThemeLight, ThemeDark}
	themeLabels = []string{"跟随系统", "浅色", "深色"}

	accentValues = []string{AccentBlue, AccentPurple, AccentGreen, AccentOrange}
	accentLabels = []string{"蓝色", "紫色", "绿色", "橙色"}

	// The order follows the desktop prototype: general, appearance, alerts,
	// machines, updates, and then the keyboard shortcuts editor.
	tabLabels = []string{"常规", "外观", "提醒", "本机", "更新", "快捷键"}
)

// Page indices in navigation order. Search results and the content switch
// share them, so a new page needs one entry here and one tab label.
const (
	pageGeneral = iota
	pageAppearance
	pageAlerts
	pageMachines
	pageUpdates
	pageShortcuts
)

// UpdateController is the app's updater integration. The settings package
// stays free of MyGo's updater plugin; desktop supplies the real one.
type UpdateController interface {
	CheckForUpdates()
	AutomaticChecks() bool
	SetAutomaticChecks(on bool)
	AutomaticDownloads() bool
	SetAutomaticDownloads(on bool)
	AvailableVersion() string
	LastCheck() time.Time
}

// View is the native settings surface. Every control writes through to the
// store on change, so there is no unsaved state and no save button to forget.
// The status line below the form says whether the last write reached disk.
type View struct {
	store     *Store
	settings  Settings
	updateCtl UpdateController

	tab       int
	language  int
	theme     int
	accent    string
	textScale float64
	working   string
	search    string

	// recording is the action ID whose shortcut is being captured; "" when
	// nothing is being recorded. shortcutNote feedback stays under the list.
	recording    string
	shortcutNote string
	shortcutErr  bool

	status    string
	statusErr bool

	onBack func()
	snap   atomic.Pointer[Settings]
}

// New returns a settings view backed by store. A missing or unreadable file
// falls back to defaults; read errors are shown in the view instead of
// preventing the settings pane from opening.
func New(store *Store) *View {
	v := &View{store: store, settings: Default()}
	defer v.publish()
	if store == nil {
		v.status = i18n.L("未配置设置存储，改动不会保存")
		v.statusErr = true
		v.sync()
		return v
	}
	loaded, err := store.Load()
	if err != nil {
		v.status = i18n.L("读取设置失败，已使用默认值")
		v.statusErr = true
	} else {
		v.settings = loaded
	}
	v.sync()
	return v
}

// NewDefault opens the platform's default settings file.
func NewDefault() (*View, error) {
	path, err := DefaultPath()
	if err != nil {
		return nil, err
	}
	return New(NewStore(path)), nil
}

// SetBack sets the action for the sidebar's back button.
func (v *View) SetBack(fn func()) { v.onBack = fn }

// SetUpdateController connects the settings page to the app's updater.
func (v *View) SetUpdateController(u UpdateController) { v.updateCtl = u }

// Settings returns a copy of the settings currently shown. Notifications may
// call it off the UI thread, so it reads the last published snapshot.
func (v *View) Settings() Settings {
	if snap := v.snap.Load(); snap != nil {
		return *snap
	}
	return v.settings
}

func (v *View) publish() {
	snap := v.settings
	v.snap.Store(&snap)
}

// Tab reports the selected tab index.
func (v *View) Tab() int { return v.tab }

// Recording reports whether a shortcut is being captured. The window must not
// dispatch actions from keys while the recorder needs them.
func (v *View) Recording() bool { return v.recording != "" }

func (v *View) sync() {
	v.language = indexOf(languageValues, v.settings.General.Language)
	v.theme = indexOf(themeValues, v.settings.Appearance.Theme)
	v.accent = v.settings.Appearance.Accent
	v.textScale = v.settings.Appearance.TextScale
	v.working = v.settings.Appearance.WorkingEffect
}

// View implements the settings pane. Navigation lives on the left so the
// content column stays stable when a section's form changes.
func (v *View) View(c *ui.Context) {
	t := c.Theme()
	ui.Row(c).Fill().ObserveInput(v.observeShortcutInput).Children(func() {
		ui.Column(c).Width(168).FillHeight().Padding(12, 10).Gap(2).
			Background(t.Surface).BorderWidth(0, 1, 0, 0).
			BorderColor(t.Border).Label(i18n.L("设置分栏")).Children(func() {
			ui.Text(c, i18n.L("设置")).FontSize(18).Bold().Padding(4, 6, 14, 6)
			for i := range tabLabels {
				v.navItem(c, i, pageLabel(i))
			}
			ui.Spacer(c).Grow(1)
			if v.onBack != nil {
				back := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 8).
					Radius(7).AlignItems(ui.Center).Label(i18n.L("返回"))
				back.Children(func() {
					ui.Text(c, i18n.L("返回")).FontSize(12).TextColor(t.TextMuted)
				})
				if back.Hovered() {
					back.Background(t.SurfaceHover)
				}
				if back.Clicked() {
					v.onBack()
					c.Invalidate()
				}
			}
		})
		ui.Column(c).Grow(1).FillHeight().Children(func() {
			ui.Column(c).FillWidth().Padding(26, 24, 6, 24).Children(func() {
				v.searchField(c)
			})
			ui.Scroll(c).Grow(1).FillWidth().Children(func() {
				ui.Column(c).FillWidth().Padding(26, 24).Gap(14).Children(func() {
					if query := strings.TrimSpace(v.search); query != "" {
						v.searchResults(c, query)
					} else {
						switch v.tab {
						case pageAppearance:
							v.appearance(c)
						case pageAlerts:
							v.alerts(c)
						case pageMachines:
							v.machines(c)
						case pageUpdates:
							v.updates(c)
						case pageShortcuts:
							v.shortcuts(c)
						default:
							v.general(c)
						}
					}
					ui.Column(c).Grow(1)
					if v.status != "" {
						color := t.TextMuted
						if v.statusErr {
							color = t.Danger
						}
						ui.Text(c, i18n.L(v.status)).FontSize(12).TextColor(color)
					}
				})
			})
		})
	})
}

func (v *View) navItem(c *ui.Context, index int, label string) {
	t := c.Theme()
	b := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 9).Radius(7).
		AlignItems(ui.Center).Justify(ui.Start).Label(label)
	b.Children(func() {
		color := t.TextMuted
		if v.tab == index {
			color = t.Text
		}
		ui.Text(c, label).FontSize(12.5).TextColor(color)
	})
	if v.tab == index {
		b.Background(t.SurfaceHover)
		b.BorderWidth(0, 0, 0, 2).BorderColor(t.Accent)
	} else if b.Hovered() {
		b.Background(t.SurfaceHover)
	}
	if b.Clicked() {
		v.tab = index
		// Picking a section leaves search results, so the section shows.
		v.search = ""
		v.recording = ""
		c.Invalidate()
	}
}

func (v *View) general(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, i18n.L("常规")).FontSize(16).Bold()
	ui.Text(c, i18n.L("语言")).FontSize(13).Bold()
	if ui.Segmented(c, &v.language, languageLabels...).Label(i18n.L("语言选择")).Changed() {
		v.settings.General.Language = languageValues[v.language]
		v.commit(c)
	}
	ui.Text(c, i18n.L("界面默认中文；切换后立即生效。")).
		FontSize(12).TextColor(t.TextMuted)
}

func (v *View) appearance(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, i18n.L("外观")).FontSize(16).Bold()

	ui.Text(c, i18n.L("主题")).FontSize(13).Bold()
	themeLabels := localized(themeLabels)
	if ui.Segmented(c, &v.theme, themeLabels...).Label(i18n.L("主题选择")).Changed() {
		v.settings.Appearance.Theme = themeValues[v.theme]
		v.commit(c)
	}
	ui.Text(c, i18n.L("跟随系统会随操作系统的浅色 / 深色切换。")).
		FontSize(12).TextColor(t.TextMuted)

	ui.Text(c, i18n.L("强调色")).FontSize(13).Bold()
	accent := accentLabel(v.accent)
	accentLabels := localized(accentLabels)
	if ui.Select(c, &accent, accentLabels).Label(i18n.L("强调色选择")).Changed() {
		if code, ok := accentValue(accent); ok {
			v.accent = code
			v.settings.Appearance.Accent = code
			v.commit(c)
		}
	}

	ui.Row(c).FillWidth().Gap(10).Children(func() {
		ui.Column(c).Grow(1).Children(func() {
			ui.Text(c, i18n.L("减少动效"))
			ui.Text(c, i18n.L("关闭转场与流式动画，保留状态变化。")).
				FontSize(12).TextColor(t.TextMuted)
		})
		if ui.Switch(c, &v.settings.Appearance.ReducedMotion).
			Label(i18n.L("减少动效开关")).Changed() {
			v.commit(c)
		}
	})

	v.workingEffects(c)

	ui.Text(c, i18n.L("文本缩放")).FontSize(13).Bold()
	ui.Row(c).FillWidth().Gap(12).Children(func() {
		if ui.Slider(c, &v.textScale, minTextScale, maxTextScale).
			Width(260).Label(i18n.L("文本缩放滑块")).Changed() {
			v.settings.Appearance.TextScale = roundScale(v.textScale)
			v.commit(c)
		}
		ui.Text(c, scaleLabel(v.textScale)).FontSize(12).TextColor(t.TextMuted)
	})
	ui.Text(c, i18n.L("应用于 chat、文件和设置里的正文。")).
		FontSize(12).TextColor(t.TextMuted)
}

func (v *View) alerts(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, i18n.L("提醒")).FontSize(16).Bold()
	ui.Text(c, i18n.L("通知只在应用不在前台时发送。")).
		FontSize(12).TextColor(t.TextMuted)
	v.alertRow(c, t.TextMuted, i18n.L("回合完成"), i18n.L("harness 完成一次回合时提醒。"),
		&v.settings.Alerts.TurnComplete, i18n.L("回合完成通知"))
	v.alertRow(c, t.TextMuted, i18n.L("需要审批"), i18n.L("工具调用等待你批准时提醒。"),
		&v.settings.Alerts.ApprovalNeeded, i18n.L("需要审批通知"))
	v.alertRow(c, t.TextMuted, i18n.L("后台失败"), i18n.L("后台会话或 core 出错时提醒。"),
		&v.settings.Alerts.BackgroundFailure, i18n.L("后台失败通知"))
}

func (v *View) machines(c *ui.Context) {
	t := c.Theme()
	m := CurrentMachine()
	ui.Text(c, i18n.L("本机信息")).FontSize(16).Bold()
	ui.Text(c, i18n.L("这台电脑")).FontSize(13).Bold()
	v.infoRow(c, i18n.L("主机名"), m.Hostname)
	v.infoRow(c, i18n.L("操作系统"), m.OS)
	v.infoRow(c, i18n.L("架构"), m.Arch)
	v.infoRow(c, i18n.L("应用版本"), m.Version)
	ui.Text(c, i18n.L("远程机器与配对在 M2 提供；M1 只显示运行 odela 的这台电脑。")).
		FontSize(12).TextColor(t.TextMuted)
}

func (v *View) updates(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, i18n.L("版本与更新")).FontSize(16).Bold()
	v.infoRow(c, i18n.L("当前版本"), Version)
	if v.updateCtl == nil {
		ui.Text(c, i18n.L("更新服务暂不可用，请稍后重试。")).
			FontSize(13).TextColor(t.TextMuted)
		return
	}

	available := v.updateCtl.AvailableVersion()
	if available != "" {
		ui.Text(c, i18n.L("发现新版本")+" "+available).
			FontSize(13).Bold().TextColor(t.Success)
	}
	check := ui.Button(c, i18n.L("检查更新…")).Label(i18n.L("检查更新"))
	if check.Clicked() {
		v.updateCtl.CheckForUpdates()
	}

	automatic := v.updateCtl.AutomaticChecks()
	if ui.Switch(c, &automatic).Label(i18n.L("自动检查更新")).Changed() {
		v.updateCtl.SetAutomaticChecks(automatic)
	}
	ui.Text(c, i18n.L("启动后和运行期间自动查找新版本。")).
		FontSize(12).TextColor(t.TextMuted)
	if automatic {
		downloads := v.updateCtl.AutomaticDownloads()
		if ui.Switch(c, &downloads).Label(i18n.L("自动下载并安装")).Changed() {
			v.updateCtl.SetAutomaticDownloads(downloads)
		}
		ui.Text(c, i18n.L("发现新版本后自动下载，并在下次启动时生效。")).
			FontSize(12).TextColor(t.TextMuted)
	}

	last := v.updateCtl.LastCheck()
	if last.IsZero() {
		ui.Text(c, i18n.L("尚未检查更新。")).FontSize(12).TextColor(t.TextMuted)
	} else {
		ui.Text(c, i18n.L("上次检查")+"："+last.Local().Format("2006-01-02 15:04")).
			FontSize(12).TextColor(t.TextMuted)
	}
}

// shortcuts lists every action with its effective accelerator. Clicking a
// chip records the next key press; Esc leaves recording, and a binding
// another action already uses is reported instead of assigned.
func (v *View) infoRow(c *ui.Context, label, value string) {
	t := c.Theme()
	ui.Row(c).FillWidth().Gap(12).Children(func() {
		ui.Text(c, label).Width(96).FontSize(13).Bold()
		ui.Text(c, value).FontSize(13).TextColor(t.TextMuted)
	})
}

func (v *View) alertRow(c *ui.Context, muted ui.Color, label, detail string, on *bool, accessible string) {
	ui.Row(c).FillWidth().Gap(10).Children(func() {
		ui.Column(c).Grow(1).Children(func() {
			ui.Text(c, label)
			ui.Text(c, detail).FontSize(12).TextColor(muted)
		})
		if ui.Switch(c, on).Label(accessible).Changed() {
			v.commit(c)
		}
	})
}

// commit writes immediately and redraws. Saving from the view keeps the
// on-disk file in step with what the user just did; a failure is visible,
// never silent.
func (v *View) commit(c *ui.Context) {
	v.save()
	c.Invalidate()
}

// save publishes the settings snapshot and writes the file. Input handlers
// that run outside a build, as shortcut recording, call it directly.
func (v *View) save() {
	v.publish()
	if v.store == nil {
		v.status = i18n.L("未配置设置存储，改动不会保存")
		v.statusErr = true
		return
	}
	if err := v.store.Save(v.settings); err != nil {
		v.status = i18n.L("保存失败：") + err.Error()
		v.statusErr = true
	} else {
		v.status = i18n.L("已保存")
		v.statusErr = false
	}
}

func indexOf(values []string, value string) int {
	if i := slices.Index(values, value); i >= 0 {
		return i
	}
	return 0
}

func localized(labels []string) []string {
	out := make([]string, len(labels))
	for i, label := range labels {
		out[i] = i18n.L(label)
	}
	return out
}

func accentLabel(code string) string {
	if i := slices.Index(accentValues, code); i >= 0 {
		return i18n.L(accentLabels[i])
	}
	return i18n.L(accentLabels[0])
}

func accentValue(label string) (string, bool) {
	for i, source := range accentLabels {
		if i18n.L(source) == label {
			return accentValues[i], true
		}
	}
	return "", false
}

func roundScale(v float64) float64 {
	return math.Round(v*100) / 100
}

func scaleLabel(v float64) string {
	return fmt.Sprintf("%d%%", int(math.Round(v*100)))
}
