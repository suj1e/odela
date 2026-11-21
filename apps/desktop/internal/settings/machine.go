package settings

import (
	"os"
	"runtime"
)

// Version is the desktop application version shown in the Machines and
// Updates sections. It mirrors mygo.json; the integration owner keeps the two
// in step at release time.
const Version = "0.1.0"

// Machine describes the computer running this instance of the app. M1 has no
// remote machines, so this is the only machine the settings view can show.
type Machine struct {
	Hostname string
	OS       string
	Arch     string
	Version  string
}

// localMachine is read once: hostname, OS and architecture do not change while
// the app runs.
var localMachine = readMachine()

// CurrentMachine reports the local machine's identity from the standard
// library, not from a configured or remote source.
func CurrentMachine() Machine { return localMachine }

func readMachine() Machine {
	host, err := os.Hostname()
	if err != nil || host == "" {
		host = "未知"
	}
	return Machine{
		Hostname: host,
		OS:       osLabel(runtime.GOOS),
		Arch:     runtime.GOARCH,
		Version:  Version,
	}
}

func osLabel(goos string) string {
	switch goos {
	case "darwin":
		return "macOS"
	case "windows":
		return "Windows"
	case "linux":
		return "Linux"
	default:
		return goos
	}
}
