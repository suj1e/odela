package control

import (
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Process exit codes from ADR-0005 are public API.
const (
	ExitOK               = 0
	ExitError            = 1
	ExitNotRunning       = 2
	ExitInvalidArgument  = 3
	ExitPermissionDenied = 4
)

// Error is a control-plane failure with a stable contract code.
type Error struct {
	Code    protocol.ControlErrorCode
	Message string
}

// Error implements error.
func (e *Error) Error() string {
	if e == nil {
		return ""
	}
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

// NewError builds a stable error.
func NewError(code protocol.ControlErrorCode, format string, args ...any) *Error {
	return &Error{Code: code, Message: fmt.Sprintf(format, args...)}
}

// IsCode reports whether err is an *Error with code.
func IsCode(err error, code protocol.ControlErrorCode) bool {
	var e *Error
	return errors.As(err, &e) && e.Code == code
}

// ExitCode maps any error to the process exit code the CLI must return.
func ExitCode(err error) int {
	if err == nil {
		return ExitOK
	}
	var e *Error
	if !errors.As(err, &e) {
		return ExitError
	}
	return exitCodeFor(e.Code)
}

func exitCodeFor(code protocol.ControlErrorCode) int {
	switch code {
	case protocol.ControlErrorNotRunning:
		return ExitNotRunning
	case protocol.ControlErrorInvalidArgument:
		return ExitInvalidArgument
	case protocol.ControlErrorPermissionDenied:
		return ExitPermissionDenied
	default:
		return ExitError
	}
}

// contractExitCode is the wire form of a code whose exit code is part of the
// contract. Other codes omit exitCode, as the schema requires.
func contractExitCode(code protocol.ControlErrorCode) *protocol.ControlErrorExitCode {
	var value protocol.ControlErrorExitCode
	switch code {
	case protocol.ControlErrorNotRunning:
		value = protocol.ExitCodeNotRunning
	case protocol.ControlErrorInvalidArgument:
		value = protocol.ExitCodeInvalidArgument
	case protocol.ControlErrorPermissionDenied:
		value = protocol.ExitCodePermissionDenied
	default:
		return nil
	}
	return &value
}

func (e *Error) wire() *protocol.ControlError {
	if e == nil {
		return nil
	}
	return &protocol.ControlError{
		Code:     e.Code,
		Message:  e.Message,
		ExitCode: contractExitCode(e.Code),
	}
}
