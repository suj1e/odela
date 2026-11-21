package settings

import (
	"fmt"
	"math"
	"slices"

	"github.com/egoist/mygo/ui"
)

var (
	languageValues = []string{LanguageZH, LanguageEN}
	languageLabels = []string{"中文", "English"}

	themeValues = []string{ThemeSystem, ThemeLight, ThemeDark}
	themeLabels = []string{"跟随系统", "浅色", "深色"}

	accentValues = []string{AccentBlue, AccentPurple, AccentGreen, AccentOrange}
	accentLabels = []string{"蓝色", "紫色", "绿色", "橙色"}

	// The order follows the desktop prototype: general, appearance, alerts,
	// machines, updates.
	tabLabels = []string{"常规", "外观", "提醒", "本机", "更新"}
)

// View is the native settings surface. Every control writes through to the
// store on change, so there is no unsaved state and no save button to forget.
// The status line below the form says whether the last write reached disk.
type View struct {
	store    *Store
	settings Settings

	tab       int
	language  int
	theme     int
	accent    string
	textScale float64

	status    string
	statusErr bool

	onBack func()
}

// New returns a settings view backed by store. A missing or unreadable file
// falls back to defaults; read errors are shown in the view instead of
// preventing the settings pane from opening.
func New(store *Store) *View {
	v := &View{store: store, settings: Default()}
	if store == nil {
		v.status = "未配置设置存储，改动不会保存"
		v.statusErr = true
		v.sync()
		return v
	}
	loaded, err := store.Load()
	if err != nil {
		v.status = "读取设置失败，已使用默认值"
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

// Settings returns a copy of the settings currently shown.
func (v *View) Settings() Settings { return v.settings }

// Tab reports the selected tab index.
func (v *View) Tab() int { return v.tab }

func (v *View) sync() {
	v.language = indexOf(languageValues, v.settings.General.Language)
	v.theme = indexOf(themeValues, v.settings.Appearance.Theme)
	v.accent = v.settings.Appearance.Accent
	v.textScale = v.settings.Appearance.TextScale
}

// View implements the settings pane. Navigation lives on the left so the
// content column stays stable when a section's form changes.
func (v *View) View(c *ui.Context) {
	t := c.Theme()
	ui.Row(c).Fill().Children(func() {
		ui.Column(c).Width(168).FillHeight().Padding(12, 10).Gap(2).
			Background(t.Surface).BorderWidth(0, 1, 0, 0).
			BorderColor(t.Border).Label("设置分栏").Children(func() {
			ui.Text(c, "设置").FontSize(18).Bold().Padding(4, 6, 14, 6)
			for i, label := range tabLabels {
				v.navItem(c, i, label)
			}
			ui.Spacer(c).Grow(1)
			if v.onBack != nil {
				back := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 8).
					Radius(7).AlignItems(ui.Center).Label("返回")
				back.Children(func() {
					ui.Text(c, "返回").FontSize(12).TextColor(t.TextMuted)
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
			ui.Scroll(c).Grow(1).FillWidth().Children(func() {
				ui.Column(c).FillWidth().Padding(26, 24).Gap(14).Children(func() {
					switch v.tab {
					case 1:
						v.appearance(c)
					case 2:
						v.alerts(c)
					case 3:
						v.machines(c)
					case 4:
						v.updates(c)
					default:
						v.general(c)
					}
					ui.Column(c).Grow(1)
					if v.status != "" {
						color := t.TextMuted
						if v.statusErr {
							color = t.Danger
						}
						ui.Text(c, v.status).FontSize(12).TextColor(color)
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
		c.Invalidate()
	}
}

func (v *View) general(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, "常规").FontSize(16).Bold()
	ui.Text(c, "语言").FontSize(13).Bold()
	if ui.Segmented(c, &v.language, languageLabels...).Label("语言选择").Changed() {
		v.settings.General.Language = languageValues[v.language]
		v.commit(c)
	}
	ui.Text(c, "界面默认中文；切换后立即生效。").
		FontSize(12).TextColor(t.TextMuted)
}

func (v *View) appearance(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, "外观").FontSize(16).Bold()

	ui.Text(c, "主题").FontSize(13).Bold()
	if ui.Segmented(c, &v.theme, themeLabels...).Label("主题选择").Changed() {
		v.settings.Appearance.Theme = themeValues[v.theme]
		v.commit(c)
	}
	ui.Text(c, "跟随系统会随操作系统的浅色 / 深色切换。").
		FontSize(12).TextColor(t.TextMuted)

	ui.Text(c, "强调色").FontSize(13).Bold()
	accent := accentLabel(v.accent)
	if ui.Select(c, &accent, accentLabels).Label("强调色选择").Changed() {
		if code, ok := accentValue(accent); ok {
			v.accent = code
			v.settings.Appearance.Accent = code
			v.commit(c)
		}
	}

	ui.Row(c).FillWidth().Gap(10).Children(func() {
		ui.Column(c).Grow(1).Children(func() {
			ui.Text(c, "减少动效")
			ui.Text(c, "关闭转场与流式动画，保留状态变化。").
				FontSize(12).TextColor(t.TextMuted)
		})
		if ui.Switch(c, &v.settings.Appearance.ReducedMotion).
			Label("减少动效开关").Changed() {
			v.commit(c)
		}
	})

	ui.Text(c, "文本缩放").FontSize(13).Bold()
	ui.Row(c).FillWidth().Gap(12).Children(func() {
		if ui.Slider(c, &v.textScale, minTextScale, maxTextScale).
			Width(260).Label("文本缩放滑块").Changed() {
			v.settings.Appearance.TextScale = roundScale(v.textScale)
			v.commit(c)
		}
		ui.Text(c, scaleLabel(v.textScale)).FontSize(12).TextColor(t.TextMuted)
	})
	ui.Text(c, "应用于 chat、文件和设置里的正文。").
		FontSize(12).TextColor(t.TextMuted)
}

func (v *View) alerts(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, "提醒").FontSize(16).Bold()
	ui.Text(c, "通知只在应用不在前台时发送。").
		FontSize(12).TextColor(t.TextMuted)
	v.alertRow(c, t.TextMuted, "回合完成", "harness 完成一次回合时提醒。",
		&v.settings.Alerts.TurnComplete, "回合完成通知")
	v.alertRow(c, t.TextMuted, "需要审批", "工具调用等待你批准时提醒。",
		&v.settings.Alerts.ApprovalNeeded, "需要审批通知")
	v.alertRow(c, t.TextMuted, "后台失败", "后台会话或 core 出错时提醒。",
		&v.settings.Alerts.BackgroundFailure, "后台失败通知")
}

func (v *View) machines(c *ui.Context) {
	t := c.Theme()
	m := CurrentMachine()
	ui.Text(c, "本机信息").FontSize(16).Bold()
	ui.Text(c, "这台电脑").FontSize(13).Bold()
	v.infoRow(c, "主机名", m.Hostname)
	v.infoRow(c, "操作系统", m.OS)
	v.infoRow(c, "架构", m.Arch)
	v.infoRow(c, "应用版本", m.Version)
	ui.Text(c, "远程机器与配对在 M2 提供；M1 只显示运行 odela 的这台电脑。").
		FontSize(12).TextColor(t.TextMuted)
}

func (v *View) updates(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, "版本与更新").FontSize(16).Bold()
	v.infoRow(c, "当前版本", Version)
	ui.Text(c, "M1 只发布未签名安装包。").
		FontSize(13).TextColor(t.TextMuted)
	ui.Text(c, "没有自动更新：应用不会在后台检查、下载或安装新版本。").
		FontSize(13).TextColor(t.TextMuted)
	ui.Text(c, "签名、公证与自动更新在后续版本提供。").
		FontSize(12).TextColor(t.TextMuted)
}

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

// commit writes immediately. Saving from the view keeps the on-disk file in
// step with what the user just did; a failure is visible, never silent.
func (v *View) commit(c *ui.Context) {
	if v.store == nil {
		v.status = "未配置设置存储，改动不会保存"
		v.statusErr = true
		c.Invalidate()
		return
	}
	if err := v.store.Save(v.settings); err != nil {
		v.status = "保存失败：" + err.Error()
		v.statusErr = true
	} else {
		v.status = "已保存"
		v.statusErr = false
	}
	c.Invalidate()
}

func indexOf(values []string, value string) int {
	if i := slices.Index(values, value); i >= 0 {
		return i
	}
	return 0
}

func accentLabel(code string) string {
	if i := slices.Index(accentValues, code); i >= 0 {
		return accentLabels[i]
	}
	return accentLabels[0]
}

func accentValue(label string) (string, bool) {
	if i := slices.Index(accentLabels, label); i >= 0 {
		return accentValues[i], true
	}
	return "", false
}

func roundScale(v float64) float64 {
	return math.Round(v*100) / 100
}

func scaleLabel(v float64) string {
	return fmt.Sprintf("%d%%", int(math.Round(v*100)))
}
