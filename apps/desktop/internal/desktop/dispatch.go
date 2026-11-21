package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/control"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (a *App) dispatcher() *dispatcher { return &dispatcher{app: a} }

// refresh asks for a frame after a control command changes pane focus or
// visibility. Window methods are safe from any goroutine.
func (d *dispatcher) refresh() { d.app.invalidate() }

type dispatcher struct {
	app *App
}

// Dispatch maps the control contract onto the shell and panes. Optional pane
// capabilities are type assertions; a missing one returns a stable unsupported
// error instead of panicking.
func (d *dispatcher) Dispatch(_ context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error) {
	defer d.refresh()
	switch command {
	case protocol.CommandStatus:
		return d.status()
	case protocol.CommandPaneList:
		return map[string]any{"panes": d.app.shell.Registry.Infos()}, nil
	case protocol.CommandPaneOpen:
		return d.paneOpen(args)
	case protocol.CommandPaneClose:
		return d.paneClose(args)
	case protocol.CommandPaneFocus:
		return d.paneFocus(args)
	}
	if kind, ok := browserCommand(command); ok {
		return d.browser(kind, args)
	}
	switch command {
	case protocol.CommandFilesReveal, protocol.CommandFilesOpen:
		return d.files(command, args)
	}
	return nil, control.NewError(protocol.ControlErrorUnsupported, "unsupported command %q", command)
}

func (d *dispatcher) status() (map[string]any, error) {
	panes := d.app.shell.Registry.Infos()
	sessions := make([]map[string]any, 0, 1)
	if d.app.session != "" {
		sessions = append(sessions, map[string]any{
			"id":     d.app.session,
			"status": sessionStatus(d.app.core),
		})
	}
	return map[string]any{
		"app": map[string]any{
			"running": true,
			"version": control.Version,
		},
		"panes":    panes,
		"sessions": sessions,
	}, nil
}

func sessionStatus(core client.CoreClient) protocol.ControlStatusSessionsStatus {
	if core == nil {
		return protocol.ControlStatusSessionStatusDisconnected
	}
	switch core.Status().State {
	case client.StateConnected:
		return protocol.ControlStatusSessionStatusRunning
	case client.StateConnecting:
		return protocol.ControlStatusSessionStatusIdle
	default:
		return protocol.ControlStatusSessionStatusDisconnected
	}
}

func (d *dispatcher) paneOpen(args map[string]any) (map[string]any, error) {
	name, err := requiredString(args, "name")
	if err != nil {
		return nil, err
	}
	if !d.app.shell.SetVisible(name, true) {
		return nil, control.NewError(protocol.ControlErrorNotFound, "no pane %q", name)
	}
	if !d.app.shell.Focus(name) {
		return nil, control.NewError(protocol.ControlErrorConflict, "cannot focus pane %q", name)
	}
	pane, ok := d.paneInfo(name)
	if !ok {
		return nil, control.NewError(protocol.ControlErrorNotFound, "no pane %q", name)
	}
	return map[string]any{"pane": pane}, nil
}

func (d *dispatcher) paneClose(args map[string]any) (map[string]any, error) {
	name, err := requiredString(args, "name")
	if err != nil {
		return nil, err
	}
	if !d.app.shell.HidePane(name) {
		return nil, control.NewError(protocol.ControlErrorNotFound, "no pane %q", name)
	}
	return map[string]any{}, nil
}

func (d *dispatcher) paneFocus(args map[string]any) (map[string]any, error) {
	name, err := requiredString(args, "name")
	if err != nil {
		return nil, err
	}
	if !d.app.shell.SetVisible(name, true) || !d.app.shell.Focus(name) {
		return nil, control.NewError(protocol.ControlErrorNotFound, "no visible pane %q", name)
	}
	pane, ok := d.paneInfo(name)
	if !ok {
		return nil, control.NewError(protocol.ControlErrorNotFound, "no pane %q", name)
	}
	return map[string]any{"pane": pane}, nil
}

func (d *dispatcher) paneInfo(id string) (protocol.Pane, bool) {
	for _, pane := range d.app.shell.Registry.Infos() {
		if pane.Id == id {
			return pane, true
		}
	}
	return protocol.Pane{}, false
}

// browserKind names the Controller operation, keeping the dispatcher's switch
// readable.
type browserKind string

func browserCommand(command protocol.ControlCommandName) (browserKind, bool) {
	switch command {
	case protocol.CommandBrowserTabsList:
		return "tabs.list", true
	case protocol.CommandBrowserTabsNew:
		return "tabs.new", true
	case protocol.CommandBrowserTabsClose:
		return "tabs.close", true
	case protocol.CommandBrowserTabsSelect:
		return "tabs.select", true
	case protocol.CommandBrowserHistoryList:
		return "history.list", true
	case protocol.CommandBrowserHistoryClear:
		return "history.clear", true
	case protocol.CommandBrowserOpen:
		return "open", true
	case protocol.CommandBrowserNavigate:
		return "navigate", true
	case protocol.CommandBrowserReload:
		return "reload", true
	case protocol.CommandBrowserBack:
		return "back", true
	case protocol.CommandBrowserForward:
		return "forward", true
	case protocol.CommandBrowserFind:
		return "find", true
	case protocol.CommandBrowserZoom:
		return "zoom", true
	case protocol.CommandBrowserClick:
		return "click", true
	case protocol.CommandBrowserFill:
		return "fill", true
	case protocol.CommandBrowserType:
		return "type", true
	case protocol.CommandBrowserPress:
		return "press", true
	case protocol.CommandBrowserSnapshot:
		return "snapshot", true
	case protocol.CommandBrowserScreenshot:
		return "screenshot", true
	case protocol.CommandBrowserEval:
		return "eval", true
	case protocol.CommandBrowserContent:
		return "content", true
	}
	return "", false
}

func (d *dispatcher) browser(kind browserKind, args map[string]any) (map[string]any, error) {
	c := d.app.browser
	if c == nil {
		return nil, control.NewError(protocol.ControlErrorUnsupported, "browser pane is not available")
	}
	// A browser command the user cannot see would hang screenshot and
	// snapshot waits, so every browser command reveals and focuses its pane.
	d.app.shell.SetVisible(c.ID(), true)
	d.app.shell.Focus(c.ID())
	switch kind {
	case "tabs.list":
		return map[string]any{"tabs": c.Tabs()}, nil
	case "tabs.new":
		url, _ := optionalString(args, "url")
		tab, err := c.NewTab(url)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"tab": tab}, nil
	case "tabs.close":
		id, err := requiredString(args, "tabId")
		if err != nil {
			return nil, err
		}
		if err := c.CloseTab(id); err != nil {
			return nil, wrap(err)
		}
		return map[string]any{}, nil
	case "tabs.select":
		id, err := requiredString(args, "tabId")
		if err != nil {
			return nil, err
		}
		tab, err := c.SelectTab(id)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"tab": tab}, nil
	case "history.list":
		limit, err := optionalInt(args, "limit")
		if err != nil {
			return nil, err
		}
		entries, err := c.History(limit)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"entries": entries}, nil
	case "history.clear":
		if err := c.ClearHistory(); err != nil {
			return nil, wrap(err)
		}
		return map[string]any{}, nil
	case "open":
		url, err := requiredString(args, "url")
		if err != nil {
			return nil, err
		}
		tab, err := c.Open(url)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"tab": tab}, nil
	case "navigate":
		url, err := requiredString(args, "url")
		if err != nil {
			return nil, err
		}
		tab, err := c.Navigate(url)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"tab": tab}, nil
	case "reload", "back", "forward":
		id, _ := optionalString(args, "tabId")
		var tab protocol.BrowserTab
		var err error
		switch kind {
		case "reload":
			tab, err = c.Reload(id)
		case "back":
			tab, err = c.Back(id)
		default:
			tab, err = c.Forward(id)
		}
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"tab": tab}, nil
	case "find":
		text, err := requiredString(args, "text")
		if err != nil {
			return nil, err
		}
		forward := true
		if value, ok := args["forward"].(bool); ok {
			forward = value
		}
		result, err := c.Find(text, forward)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{
			"matches":     result.Matches,
			"activeMatch": result.ActiveMatch,
		}, nil
	case "zoom":
		percent, err := requiredInt(args, "percent")
		if err != nil {
			return nil, err
		}
		actual, err := c.Zoom(percent)
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{"percent": actual}, nil
	case "click":
		selector, err := requiredString(args, "selector")
		if err != nil {
			return nil, err
		}
		if err := c.Click(selector); err != nil {
			return nil, wrap(err)
		}
		return map[string]any{}, nil
	case "fill", "type":
		selector, err := requiredString(args, "selector")
		if err != nil {
			return nil, err
		}
		text, err := requiredString(args, "text")
		if err != nil {
			return nil, err
		}
		if kind == "fill" {
			err = c.Fill(selector, text)
		} else {
			err = c.Type(selector, text)
		}
		if err != nil {
			return nil, wrap(err)
		}
		return map[string]any{}, nil
	case "press":
		key, err := requiredString(args, "key")
		if err != nil {
			return nil, err
		}
		if err := c.Press(key); err != nil {
			return nil, wrap(err)
		}
		return map[string]any{}, nil
	case "snapshot":
		snapshot, err := c.Snapshot()
		if err != nil {
			return nil, wrap(err)
		}
		return object(snapshot)
	case "screenshot":
		output, _ := optionalString(args, "output")
		shot, err := c.Screenshot(output)
		if err != nil {
			return nil, wrap(err)
		}
		return object(shot)
	case "eval":
		script, err := requiredString(args, "script")
		if err != nil {
			return nil, err
		}
		result, err := c.Eval(script)
		if err != nil {
			return nil, wrap(err)
		}
		return object(result)
	case "content":
		file, _ := optionalString(args, "file")
		stdin, _ := args["stdin"].(bool)
		switch {
		case file != "":
			if err := c.ContentFile(file); err != nil {
				return nil, wrap(err)
			}
		case stdin:
			html, ok := args["html"].(string)
			if !ok {
				return nil, control.NewError(protocol.ControlErrorInvalidArgument, "browser content --stdin needs html in the request")
			}
			if err := c.ContentHTML(html); err != nil {
				return nil, wrap(err)
			}
		default:
			return nil, control.NewError(protocol.ControlErrorInvalidArgument, "browser content needs a file or stdin")
		}
		return map[string]any{}, nil
	}
	return nil, control.NewError(protocol.ControlErrorUnsupported, "unsupported browser command %q", kind)
}

type revealer interface{ Reveal(string) error }
type opener interface{ Open(string) error }

func (d *dispatcher) files(command protocol.ControlCommandName, args map[string]any) (map[string]any, error) {
	path, err := requiredString(args, "path")
	if err != nil {
		return nil, err
	}
	if d.app.files != nil {
		d.app.shell.SetVisible(d.app.files.ID(), true)
		d.app.shell.Focus(d.app.files.ID())
	}
	switch command {
	case protocol.CommandFilesReveal:
		cap, ok := d.app.files.(revealer)
		if !ok {
			return nil, control.NewError(protocol.ControlErrorUnsupported, "files pane has no Reveal capability yet")
		}
		if err := cap.Reveal(path); err != nil {
			return nil, wrap(err)
		}
	case protocol.CommandFilesOpen:
		cap, ok := d.app.files.(opener)
		if !ok {
			return nil, control.NewError(protocol.ControlErrorUnsupported, "files pane has no Open capability yet")
		}
		if err := cap.Open(path); err != nil {
			return nil, wrap(err)
		}
	}
	return map[string]any{}, nil
}

func requiredString(args map[string]any, name string) (string, error) {
	value, ok := args[name].(string)
	if !ok || value == "" {
		return "", control.NewError(protocol.ControlErrorInvalidArgument, "%s is required", name)
	}
	return value, nil
}

func optionalString(args map[string]any, name string) (string, bool) {
	value, ok := args[name].(string)
	return value, ok && value != ""
}

func requiredInt(args map[string]any, name string) (int, error) {
	value, ok := args[name]
	if !ok {
		return 0, control.NewError(protocol.ControlErrorInvalidArgument, "%s is required", name)
	}
	switch v := value.(type) {
	case int:
		return v, nil
	case float64:
		return int(v), nil
	case json.Number:
		n, err := v.Int64()
		if err != nil {
			return 0, control.NewError(protocol.ControlErrorInvalidArgument, "%s must be an integer", name)
		}
		return int(n), nil
	default:
		return 0, control.NewError(protocol.ControlErrorInvalidArgument, "%s must be an integer", name)
	}
}

func optionalInt(args map[string]any, name string) (int, error) {
	if _, ok := args[name]; !ok {
		return 0, nil
	}
	return requiredInt(args, name)
}

func wrap(err error) error {
	var controlErr *control.Error
	if errors.As(err, &controlErr) {
		return err
	}
	return control.NewError(protocol.ControlErrorInternal, "%v", err)
}

func object(value any) (map[string]any, error) {
	data, err := json.Marshal(value)
	if err != nil {
		return nil, fmt.Errorf("desktop: encode result: %w", err)
	}
	var out map[string]any
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("desktop: decode result: %w", err)
	}
	return out, nil
}
