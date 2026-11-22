package desktop

import (
	"context"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// initSpaces restores saved spaces, or seeds the first one from the recovered
// session. The active space always points at a real entry.
func (a *App) initSpaces(sessionID string, snapshot *protocol.SessionSnapshot, root string) {
	if len(a.spaces) == 0 {
		path := root
		if snapshot != nil && snapshot.Session.Cwd != "" {
			path = snapshot.Session.Cwd
		}
		if path == "" {
			path, _ = os.Getwd()
		}
		a.spaces = []shell.Space{{
			ID:        a.newSpaceID(),
			Name:      sessionLabel(path),
			Path:      path,
			Harness:   snapshotHarness(snapshot),
			SessionID: sessionID,
			State:     sessionState(snapshot),
			Expanded:  true,
		}}
		a.activeSpace = a.spaces[0].ID
		a.saveSpaces()
		return
	}
	if !a.hasSpace(a.activeSpace) {
		a.activeSpace = a.spaces[0].ID
	}
	if i := a.spaceIndex(a.activeSpace); i >= 0 && sessionID != "" {
		// A stale saved session was replaced by a fresh one at startup.
		a.spaces[i].SessionID = sessionID
		a.spaces[i].State = sessionState(snapshot)
		if snapshot != nil && snapshot.Session.Cwd != "" {
			a.spaces[i].Path = snapshot.Session.Cwd
		}
	}
	a.saveSpaces()
}

func (a *App) hasSpace(id string) bool { return a.spaceIndex(id) >= 0 }

func (a *App) spaceIndex(id string) int {
	for i := range a.spaces {
		if a.spaces[i].ID == id {
			return i
		}
	}
	return -1
}

func (a *App) currentSpace() (shell.Space, bool) {
	if i := a.spaceIndex(a.activeSpace); i >= 0 {
		return a.spaces[i], true
	}
	if len(a.spaces) > 0 {
		return a.spaces[0], true
	}
	return shell.Space{}, false
}

func (a *App) newSpaceID() string {
	for {
		a.spaceSeq++
		id := fmt.Sprintf("space-%d", a.spaceSeq)
		if !a.hasSpace(id) {
			return id
		}
	}
}

func spaceSession(spaces []shell.Space, active string) string {
	for _, space := range spaces {
		if space.ID == active {
			return space.SessionID
		}
	}
	if len(spaces) > 0 {
		return spaces[0].SessionID
	}
	return ""
}

// activateSpace attaches core and chat to another space, then seeds its
// transcript and points the workspace panes at its folder.
func (a *App) activateSpace(id string) {
	i := a.spaceIndex(id)
	if i < 0 {
		return
	}
	space := a.spaces[i]
	a.activeSpace = id
	a.liveState.Store(-1)
	a.session = space.SessionID
	if a.session != "" {
		a.saveSession(a.session)
	}
	a.shell.SetActiveSpace(id)
	if attacher, ok := a.core.(SessionAttacher); ok && space.SessionID != "" {
		attacher.Attach(space.SessionID)
	}
	if setter, ok := a.chat.(interface{ SetSession(string) }); ok {
		setter.SetSession(space.SessionID)
	}
	a.applyRoot(space.Path)

	if space.SessionID != "" && a.core != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		snapshot, err := a.core.Snapshot(ctx)
		cancel()
		if err == nil && snapshot.Snapshot.Session.Id == space.SessionID {
			if seeder := a.seeder(); seeder != nil {
				seeder.Seed(snapshot.Snapshot)
			}
			a.applySnapshot(&snapshot.Snapshot, space.Path)
		} else {
			a.applySnapshot(nil, space.Path)
		}
	} else {
		a.applySnapshot(nil, space.Path)
	}
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
	a.invalidate()
}

// addSpace opens one core session for the chosen folder and harness and makes
// it active. It does not append a space when core rejects the session.
func (a *App) addSpace(path, harness, approvalMode string) error {
	path = strings.TrimSpace(path)
	if path == "" {
		return fmt.Errorf("请选择文件夹")
	}
	info, err := os.Stat(path)
	if err != nil || !info.IsDir() {
		return fmt.Errorf("文件夹不存在：%s", path)
	}
	var harnessID protocol.HarnessId
	switch strings.ToLower(harness) {
	case "pi":
		harnessID = protocol.HarnessIdPi
	case "omp", "":
		harnessID = protocol.HarnessIdOmp
	default:
		return fmt.Errorf("未知 agent：%s", harness)
	}
	opener, ok := a.core.(SessionOpener)
	if !ok {
		return fmt.Errorf("core 不支持打开新会话")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	snapshot, err := opener.OpenSession(ctx, harnessID, path, approvalMode)
	cancel()
	if err != nil {
		return fmt.Errorf("打开会话失败：%w", err)
	}
	if snapshot.Session.Id == "" {
		return fmt.Errorf("core 没有返回会话")
	}

	space := shell.Space{
		ID:           a.newSpaceID(),
		Name:         sessionLabel(path),
		Path:         path,
		Harness:      string(harnessID),
		SessionID:    snapshot.Session.Id,
		State:        sessionState(&snapshot),
		ApprovalMode: approvalMode,
		Expanded:     true,
	}
	a.spaces = append(a.spaces, space)
	a.activeSpace = space.ID
	a.liveState.Store(-1)
	a.session = space.SessionID
	a.saveSession(space.SessionID)
	if attacher, ok := a.core.(SessionAttacher); ok {
		attacher.Attach(space.SessionID)
	}
	if setter, ok := a.chat.(interface{ SetSession(string) }); ok {
		setter.SetSession(space.SessionID)
	}
	if seeder := a.seeder(); seeder != nil {
		seeder.Seed(snapshot)
	}
	a.applySnapshot(&snapshot, path)
	a.applyRoot(path)
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
	a.invalidate()
	return nil
}

// applyRoot updates workspace panes that expose the narrow root/dir setters.
func (a *App) applyRoot(path string) {
	if path == "" {
		return
	}
	if setter, ok := a.files.(interface{ SetRoot(string) error }); ok {
		if err := setter.SetRoot(path); err != nil {
			log.Printf("desktop: files root: %v", err)
		}
	} else if setter, ok := a.files.(interface{ SetRoot(string) }); ok {
		setter.SetRoot(path)
	}
	if setter, ok := a.terminal.(interface{ SetDir(string) }); ok {
		setter.SetDir(path)
	}
}

func (a *App) openAddSpace(c *ui.Context) {
	a.showAddSpace = true
	a.addPath = ""
	a.addHarness = 0
	a.addApproval = defaultApproval("omp")
	a.addErr = ""
	c.Invalidate()
}

func (a *App) chooseSpaceFolder() (string, error) {
	if a.opts.ChooseFolder != nil {
		return a.opts.ChooseFolder()
	}
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Title:       "选择空间文件夹",
		ButtonLabel: "选择",
		Directory:   true,
	})
	if err != nil {
		return "", err
	}
	if len(paths) == 0 {
		return "", nil
	}
	return paths[0], nil
}

func (a *App) addSpaceView(c *ui.Context) {
	open := a.showAddSpace
	ui.Modal(c, &open, func() {
		t := c.Theme()
		ui.Column(c).Width(480).Padding(18).Gap(12).Radius(12).
			Background(t.Background).Border(1, t.Border).Children(func() {
			ui.Text(c, "Add space").FontSize(16).Bold()
			ui.Text(c, "选择文件夹与 agent；OMP 是默认 agent。").
				FontSize(11.5).TextColor(t.TextMuted)

			ui.Column(c).FillWidth().Gap(6).Children(func() {
				ui.Text(c, "文件夹").FontSize(11).Bold().TextColor(t.TextMuted)
				ui.Row(c).FillWidth().Gap(8).AlignItems(ui.Center).Children(func() {
					if ui.Button(c, "选择文件夹…").FontSize(11).Clicked() {
						if path, err := a.chooseSpaceFolder(); err != nil {
							a.addErr = err.Error()
						} else if path != "" {
							a.addPath = path
							a.addErr = ""
						}
						c.Invalidate()
					}
					label := a.addPath
					if label == "" {
						label = "未选择文件夹"
					}
					ui.Text(c, label).FontSize(11).TextColor(t.TextMuted).Grow(1).SingleLine()
				})
			})

			ui.Column(c).FillWidth().Gap(6).Children(func() {
				ui.Text(c, "Agent").FontSize(11).Bold().TextColor(t.TextMuted)
				agent := ui.Segmented(c, &a.addHarness, "OMP", "Pi").Label("Agent 选择")
				if agent.Changed() {
					harness := "omp"
					if a.addHarness == 1 {
						harness = "pi"
					}
					a.addApproval = defaultApproval(harness)
				}
			})

			ui.Column(c).FillWidth().Gap(6).Children(func() {
				harness := "omp"
				if a.addHarness == 1 {
					harness = "pi"
				}
				ui.Text(c, "权限").FontSize(11).Bold().TextColor(t.TextMuted)
				labels, values := approvalOptions(harness)
				label := approvalLabel(harness, a.addApproval)
				if ui.Select(c, &label, labels).Label("权限模式").Changed() {
					for i, value := range values {
						if labels[i] == label {
							a.addApproval = value
							break
						}
					}
				}
				ui.Text(c, approvalDetail(harness)).FontSize(10.5).TextColor(t.TextMuted)
			})

			if a.addErr != "" {
				ui.Text(c, a.addErr).FontSize(11).TextColor(t.Danger)
			}

			ui.Row(c).FillWidth().Gap(8).Justify(ui.End).Children(func() {
				if ui.Button(c, "取消").FontSize(11).Clicked() {
					open = false
				}
				harness := "omp"
				if a.addHarness == 1 {
					harness = "pi"
				}
				add := ui.Button(c, "添加").FontSize(11).Disabled(a.addPath == "" || a.adding)
				if add.Clicked() && !a.adding {
					a.adding = true
					err := a.addSpace(a.addPath, harness, a.addApproval)
					a.adding = false
					if err != nil {
						a.addErr = err.Error()
					} else {
						open = false
					}
					c.Invalidate()
				}
			})
		})
	})
	a.showAddSpace = open
}

// updateActiveSpace mirrors a snapshot into the active space's persisted row.
func (a *App) updateActiveSpace(info shell.SessionInfo, snapshot *protocol.SessionSnapshot, cwd string) {
	i := a.spaceIndex(a.activeSpace)
	if i < 0 {
		return
	}
	space := &a.spaces[i]
	if a.session != "" {
		space.SessionID = a.session
	}
	if info.Harness != "" {
		space.Harness = info.Harness
	}
	space.State = info.State
	if cwd != "" {
		space.Path = cwd
	}
	if info.Title != "" && (space.Name == "" || space.Name == sessionLabel(space.Path)) {
		space.Name = info.Title
	}
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
	_ = snapshot
}
