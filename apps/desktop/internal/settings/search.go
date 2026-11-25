package settings

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/actions"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

func (v *View) searchField(c *ui.Context) {
	ui.TextInput(c, &v.search).FillWidth().FontSize(12.5).
		Placeholder(i18n.T("搜索设置…", "Search settings…")).
		Label(i18n.T("设置搜索", "Search settings"))
}

// searchResults replaces the tab body while a query is active: matching
// settings grouped by the page they live on, each one opening that page.
func (v *View) searchResults(c *ui.Context, query string) {
	t := c.Theme()
	results := matchSettings(query)
	ui.Textf(c, i18n.T("搜索结果 · %d", "Search results · %d"), len(results)).
		FontSize(16).Bold()
	if len(results) == 0 {
		ui.Text(c, i18n.T("没有匹配的设置", "No matching settings")).
			FontSize(13).TextColor(t.Text)
		ui.Text(c, i18n.T("换个关键词试试，比如“主题”“通知”或“更新”。",
			"Try another keyword, such as “theme”, “alerts” or “updates”.")).
			FontSize(12).TextColor(t.TextMuted)
		return
	}
	page := -1
	for _, result := range results {
		if result.page != page {
			page = result.page
			ui.Text(c, pageLabel(page)).FontSize(12).Bold().
				TextColor(t.TextMuted).Padding(2, 4)
		}
		v.searchResult(c, result)
	}
}

func (v *View) searchResult(c *ui.Context, result settingEntry) {
	t := c.Theme()
	row := ui.ButtonBase(c).FillWidth().Padding(10).Radius(8).
		Border(1, t.Border).Background(t.Surface).
		AlignItems(ui.Start).Label(i18n.L(result.label))
	row.Children(func() {
		ui.Column(c).FillWidth().Gap(2).Children(func() {
			ui.Text(c, i18n.L(result.label)).FontSize(13).Bold()
			if result.detail != "" {
				ui.Text(c, i18n.L(result.detail)).FontSize(11.5).TextColor(t.TextMuted)
			}
		})
	})
	if row.Hovered() {
		row.Background(t.SurfaceHover)
	}
	if row.Clicked() {
		v.tab = result.page
		v.search = ""
		v.recording = ""
		c.Invalidate()
	}
}

// settingEntry is one searchable setting: the page that owns it and the
// Chinese source strings that page shows, so search follows the interface
// language without a second catalog. labelEN covers actions, whose titles
// are not in the i18n catalog.
type settingEntry struct {
	page    int
	label   string
	labelEN string
	detail  string
}

var settingsIndex = buildSettingsIndex()

func buildSettingsIndex() []settingEntry {
	index := []settingEntry{
		{page: pageGeneral, label: "语言", detail: "界面默认中文；切换后立即生效。"},

		{page: pageAppearance, label: "主题", detail: "跟随系统会随操作系统的浅色 / 深色切换。"},
		{page: pageAppearance, label: "强调色"},
		{page: pageAppearance, label: "减少动效", detail: "关闭转场与流式动画，保留状态变化。"},
		{page: pageAppearance, label: "Agent Working Effects",
			detail: "Neon Border, Paper Plane Orbit or None: the composer's animation while your agent works."},
		{page: pageAppearance, label: "文本缩放", detail: "应用于 chat、文件和设置里的正文。"},

		{page: pageAlerts, label: "回合完成", detail: "harness 完成一次回合时提醒。"},
		{page: pageAlerts, label: "需要审批", detail: "工具调用等待你批准时提醒。"},
		{page: pageAlerts, label: "后台失败", detail: "后台会话或 core 出错时提醒。"},

		{page: pageMachines, label: "主机名"},
		{page: pageMachines, label: "操作系统"},
		{page: pageMachines, label: "架构"},
		{page: pageMachines, label: "应用版本"},

		{page: pageUpdates, label: "当前版本"},
		{page: pageUpdates, label: "检查更新"},
		{page: pageUpdates, label: "自动检查更新", detail: "启动后和运行期间自动查找新版本。"},
		{page: pageUpdates, label: "自动下载并安装", detail: "发现新版本后自动下载，并在下次启动时生效。"},
	}
	for _, action := range actions.All {
		index = append(index, settingEntry{
			page:    pageShortcuts,
			label:   action.Title,
			labelEN: action.TitleEN,
		})
	}
	return index
}

// pageLabel is a page's name from the navigation labels; English comes from
// the catalog, or from i18n.T for pages newer than it.
func pageLabel(page int) string {
	if page == pageShortcuts {
		return i18n.T("快捷键", "Keyboard")
	}
	return i18n.L(tabLabels[page])
}

// matchSettings returns the settings whose label, description or page name
// contains query, ignoring case and surrounding spaces. An empty query
// matches nothing, which keeps the normal tab view in charge.
func matchSettings(query string) []settingEntry {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return nil
	}
	var out []settingEntry
	for _, entry := range settingsIndex {
		if entry.matches(q) {
			out = append(out, entry)
		}
	}
	return out
}

func (e settingEntry) matches(q string) bool {
	texts := [...]string{
		e.label, e.labelEN, e.detail,
		i18n.L(e.label), i18n.L(e.detail),
		pageLabel(e.page),
	}
	for _, text := range texts {
		if text != "" && strings.Contains(strings.ToLower(text), q) {
			return true
		}
	}
	return false
}
