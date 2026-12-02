package remote

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (s *Server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", s.handleHealthz)
	mux.HandleFunc("/rpc", s.handleRPC)
	mux.HandleFunc("/events", s.handleEvents)
	return withCORS(mux)
}

// withCORS lets Expo web and native fetch/WebSocket clients reach the gateway.
// The bearer token, not the origin, is the authorization boundary.
func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("Access-Control-Allow-Origin", "*")
		header.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		header.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		header.Set("Access-Control-Max-Age", "600")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleHealthz(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "protocolVersion": ProtocolVersion})
}

// handleRPC executes exactly one workspace command. The response is always a
// workspace Response envelope so mobile has one error shape to render.
func (s *Server) handleRPC(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		writeProtocolFailure(w, http.StatusMethodNotAllowed, protocol.ErrorCodeBadRequest, "method not allowed")
		return
	}
	if !s.authorized(r) {
		writeProtocolFailure(w, http.StatusUnauthorized, protocol.ErrorCodeUnauthorized, "missing or invalid token")
		return
	}
	body := http.MaxBytesReader(w, r.Body, s.maxBody)
	payload, err := io.ReadAll(body)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeProtocolFailure(w, http.StatusRequestEntityTooLarge, protocol.ErrorCodeBadRequest, "request body too large")
			return
		}
		writeProtocolFailure(w, http.StatusBadRequest, protocol.ErrorCodeBadRequest, "could not read request body")
		return
	}
	var command protocol.Command
	if err := json.Unmarshal(payload, &command); err != nil {
		writeProtocolFailure(w, http.StatusBadRequest, protocol.ErrorCodeBadRequest, "invalid command frame")
		return
	}
	response := s.hub.Handle(r.Context(), command)
	encoded, err := json.Marshal(response)
	if err != nil {
		writeProtocolFailure(w, http.StatusInternalServerError, protocol.ErrorCodeInternal, "could not encode response")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(encoded)
}

func (s *Server) authorized(r *http.Request) bool {
	return secureEqual(tokenFromRequest(r), s.info.Token)
}

// tokenFromRequest accepts the Authorization header used by /rpc and the query
// token used by WebSocket clients that cannot set headers.
func tokenFromRequest(r *http.Request) string {
	if token := bearerToken(r.Header.Get("Authorization")); token != "" {
		return token
	}
	return r.URL.Query().Get("token")
}

func bearerToken(header string) string {
	const prefix = "Bearer "
	if len(header) < len(prefix) || !strings.EqualFold(header[:len(prefix)], prefix) {
		return ""
	}
	return strings.TrimSpace(header[len(prefix):])
}

func secureEqual(a, b string) bool {
	if len(a) != len(b) || a == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func writeProtocolFailure(w http.ResponseWriter, status int, code protocol.ErrorCode, message string) {
	writeJSON(w, status, protocol.Response{
		Ok:              false,
		ProtocolVersion: protocol.V1,
		Error:           &protocol.Error{Code: code, Message: message},
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	payload, err := json.Marshal(value)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(payload)
}
