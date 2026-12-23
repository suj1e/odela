package hc

import (
	"context"
	"fmt"
)

// ListFilter selects terminals for terminal.list.
type ListFilter struct {
	All    bool
	Labels map[string]string
}

func runParamsFor(spec LaunchSpec) (RunParams, error) {
	if spec.Name == "" || spec.Workspace == "" || spec.Agent == "" {
		return RunParams{}, fmt.Errorf("hc terminal.run: name, cwd and agent are required")
	}
	if spec.BotID == "" || spec.Socket == "" {
		return RunParams{}, fmt.Errorf("hc terminal.run: bot id and socket are required")
	}
	return RunParams{
		Argv: []string{spec.Agent},
		Name: spec.Name,
		Cwd:  spec.Workspace,
		Env: map[string]string{
			"ODELA_BOT_ID": spec.BotID,
			"ODELA_SOCKET": spec.Socket,
		},
		Labels:        ManagedLabels(spec.BotID),
		NoNotify:      true,
		NoParent:      true,
		OutliveParent: true,
	}, nil
}

// Run starts an agent terminal via official terminal.run with only the two
// odela env overrides, managed labels and parent-isolation flags.
func (c *Client) Run(ctx context.Context, spec LaunchSpec) (Terminal, error) {
	params, err := runParamsFor(spec)
	if err != nil {
		return Terminal{}, err
	}
	var out Terminal
	if err := c.call(ctx, MethodTerminalRun, params, &out); err != nil {
		return Terminal{}, err
	}
	if out.Address == "" {
		return Terminal{}, fmt.Errorf("hc terminal.run: result has no address")
	}
	return out, nil
}

// Get reads one terminal's official facts via terminal.get.
func (c *Client) Get(ctx context.Context, ref string) (Terminal, error) {
	var out Terminal
	err := c.call(ctx, MethodTerminalGet, TerminalRefParams{Terminal: ref}, &out)
	return out, err
}

// List reads terminals via terminal.list (used for startup reconciliation).
func (c *Client) List(ctx context.Context, filter ListFilter) ([]Terminal, error) {
	var out ListResult
	params := ListParams{All: filter.All, Labels: filter.Labels}
	if err := c.call(ctx, MethodTerminalList, params, &out); err != nil {
		return nil, err
	}
	if out.Terminals == nil {
		out.Terminals = []Terminal{}
	}
	return out.Terminals, nil
}

// Send delivers text via terminal.send. Official error data.kind (blocked,
// not_found, finished, ...) is preserved in *Error.
func (c *Client) Send(ctx context.Context, ref, text string) error {
	var out SendResult
	return c.call(ctx, MethodTerminalSend, SendParams{Terminal: ref, Text: text}, &out)
}

// Kill ends the terminal program via terminal.kill.
func (c *Client) Kill(ctx context.Context, ref string) (Terminal, error) {
	var out Terminal
	err := c.call(ctx, MethodTerminalKill, TerminalRefParams{Terminal: ref}, &out)
	return out, err
}

// Remove removes a finished terminal via terminal.rm.
func (c *Client) Remove(ctx context.Context, ref string) error {
	var out RemoveResult
	return c.call(ctx, MethodTerminalRm, TerminalRefParams{Terminal: ref}, &out)
}
