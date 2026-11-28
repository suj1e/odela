package omp

import (
	"context"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type outHostURIScheme struct {
	Scheme      string `json:"scheme"`
	Description string `json:"description"`
	Writable    bool   `json:"writable"`
	ContentType string `json:"contentType,omitempty"`
}

type outSetHostURISchemes struct {
	Type    string             `json:"type"`
	Id      string             `json:"id"`
	Schemes []outHostURIScheme `json:"schemes"`
}

type outHostURIResult struct {
	Type        string  `json:"type"`
	Id          string  `json:"id"`
	Content     *string `json:"content,omitempty"`
	ContentType *string `json:"contentType,omitempty"`
	IsError     bool    `json:"isError,omitempty"`
	Error       *string `json:"error,omitempty"`
}

var _ harness.HostURIResponder = (*Process)(nil)

func (p *Process) registerHostURISchemes(_ context.Context) error {
	if len(p.hostURISchemes) == 0 {
		return nil
	}
	schemes := make([]outHostURIScheme, 0, len(p.hostURISchemes))
	for _, scheme := range p.hostURISchemes {
		schemes = append(schemes, outHostURIScheme{
			Scheme: scheme.Scheme, Description: scheme.Description,
			Writable: scheme.Writable, ContentType: scheme.ContentType,
		})
	}
	return p.write(outSetHostURISchemes{
		Type: "set_host_uri_schemes", Id: p.runID + "-host-uri", Schemes: schemes,
	})
}

func (p *Process) handleHostURIRequest(frame *wireFrame) {
	operation := protocol.HostUriRequestOperation(frame.Operation)
	p.emit(protocol.EventHostUriRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Request: protocol.HostUriRequest{
			RequestId: frame.Id, Operation: operation, Url: frame.Url, Content: frame.Content, Cwd: p.cwd,
		},
		Type: protocol.EventTypeHostUriRequested,
	})
}

func (p *Process) handleHostURICancel(frame *wireFrame) {
	p.emit(protocol.EventHostUriCancelled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       frame.TargetId,
		Type:            protocol.EventTypeHostUriCancelled,
	})
}

func (p *Process) RespondHostURI(ctx context.Context, cmd protocol.CommandHostUriResult) error {
	return p.write(outHostURIResult{
		Type: "host_uri_result", Id: cmd.RequestId, Content: cmd.Content,
		ContentType: cmd.ContentType, IsError: cmd.IsError != nil && *cmd.IsError, Error: cmd.Error,
	})
}
