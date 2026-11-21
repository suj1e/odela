// Package control implements the local control plane between the `odela`
// command-line tool and the running desktop app.
//
// It follows docs/decisions/0005-cli-control-plane.md and the
// contracts/control v1 contract. The transport is one JSON object per line
// over a user-local socket; there is no TCP listener.
//
// # Paths
//
// Both endpoints live in the per-user odela data directory, under run/:
//
//	<user data dir>/run/control.sock
//	<user data dir>/run/control.token
//
// On macOS the user data directory is ~/Library/Application Support/odela; on
// Windows it is %LOCALAPPDATA%\odela; on Linux it is $XDG_RUNTIME_DIR/odela,
// falling back to ~/.local/state/odela. These paths are intentionally separate
// from the core daemon's socket and token (ADR-0006): the control plane is the
// desktop's own socket and the two must never be mixed.
//
// The run directory is created with mode 0700, the socket with 0600 and the
// token with 0600. The server writes 32 random bytes as hex atomically and the
// CLI reads the same file; on Unix it refuses a token readable by other users.
//
// # Handshake
//
// A client first sends a transport-level authentication frame
//
//	{"protocolVersion":"1","token":"..."}
//
// The server answers with {"ok":true,"protocolVersion":"1"} or an auth failure
// carrying a ControlError. Only then do ControlRequest/ControlResponse
// envelopes flow, one frame at a time, correlated by the request id.
//
// # Exit codes
//
// The CLI maps stable error codes to process exit codes:
//
//	0  success
//	2  not_running       (the app is not running)
//	3  invalid_argument  (bad command line or request)
//	4  permission_denied (bad token or insecure token file)
//	1  every other error
package control
