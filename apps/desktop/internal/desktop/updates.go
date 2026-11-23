package desktop

import (
	"time"

	"github.com/egoist/mygo/plugins/updater"
)

// updaterController adapts MyGo's updater plugin to settings' narrow interface.
type updaterController struct{}

func (updaterController) CheckForUpdates() { updater.CheckForUpdates() }

func (updaterController) AutomaticChecks() bool { return updater.AutomaticChecks() }

func (updaterController) SetAutomaticChecks(on bool) { updater.SetAutomaticChecks(on) }

func (updaterController) AutomaticDownloads() bool { return updater.AutomaticDownloads() }

func (updaterController) SetAutomaticDownloads(on bool) { updater.SetAutomaticDownloads(on) }

func (updaterController) AvailableVersion() string { return updater.AvailableVersion() }

func (updaterController) LastCheck() time.Time { return updater.LastCheck() }
