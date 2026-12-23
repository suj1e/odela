package hc

import (
	"errors"
	"fmt"
)

// Error is one official herdr-core JSON-RPC error mapped 1:1:
// {code, message, data.kind}. Kind is empty when the server omitted it.
type Error struct {
	Method  string
	Code    int
	Kind    string
	Message string
}

func (e *Error) Error() string {
	if e.Kind != "" {
		return fmt.Sprintf("hc %s: %s: %s", e.Method, e.Kind, e.Message)
	}
	return fmt.Sprintf("hc %s: %s (code %d)", e.Method, e.Message, e.Code)
}

// KindOf extracts the official error data.kind from a wrapped hc error.
func KindOf(err error) string {
	var apiErr *Error
	if errors.As(err, &apiErr) {
		return apiErr.Kind
	}
	return ""
}

// IsKind reports whether err is an hc JSON-RPC error with the given data.kind.
func IsKind(err error, kind string) bool {
	return KindOf(err) == kind
}
