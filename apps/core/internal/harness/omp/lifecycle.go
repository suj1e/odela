package omp

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleExtensionError maps OMP's RPC-only extension_error frame to a
// workspace error. An extension failure is reported but does not fail the
// turn; the message names the extension path and hook because they identify
// what must be fixed.
func (p *Process) handleExtensionError(frame *wireFrame) {
	message := responseErrorMessage(frame.Error)
	if message == "" {
		message = "extension handler failed"
	}
	var builder strings.Builder
	builder.WriteString("OMP extension error")
	if frame.ExtensionPath != "" {
		builder.WriteString(" in ")
		builder.WriteString(frame.ExtensionPath)
	}
	if frame.Event != "" {
		builder.WriteString(" during ")
		builder.WriteString(frame.Event)
	}
	builder.WriteString(": ")
	builder.WriteString(message)
	p.emitError(protocol.ErrorCodeInternal, builder.String(), false)
}

// handleNotice forwards OMP's notice frame. An error notice is a workspace
// error; info and warning notices use command.output because the workspace
// contract has no dedicated notice event yet. The level and source are kept in
// the text so a later notice contract can replace this mapping without losing
// information.
func (p *Process) handleNotice(frame *wireFrame) {
	if len(frame.raw) == 0 {
		return
	}
	var notice struct {
		Level   string `json:"level"`
		Message string `json:"message"`
		Source  string `json:"source"`
	}
	if err := json.Unmarshal(frame.raw, &notice); err != nil || notice.Message == "" {
		return
	}
	// Tool registration is session bootstrap, not user-visible output.
	if strings.HasPrefix(strings.TrimSpace(notice.Message), "toolCommands:") {
		return
	}
	if notice.Level == "error" {
		message := "OMP notice"
		if notice.Source != "" {
			message += " (" + notice.Source + ")"
		}
		message += ": " + notice.Message
		p.emitError(protocol.ErrorCodeInternal, message, false)
		return
	}

	text := notice.Message
	if notice.Source != "" {
		text = notice.Source + ": " + text
	}
	p.emit(protocol.EventCommandOutput{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Text:            text,
		Type:            protocol.EventTypeCommandOutput,
	})
}
