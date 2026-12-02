package remote

import (
	"encoding/json"
	"net/http"

	"github.com/coder/websocket"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleEvents streams workspace events as JSON text messages. The client is
// read-only; CloseRead detects disconnects and discards any incoming frames.
func (s *Server) handleEvents(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		writeProtocolFailure(w, http.StatusMethodNotAllowed, protocol.ErrorCodeBadRequest, "method not allowed")
		return
	}
	if !s.authorized(r) {
		writeProtocolFailure(w, http.StatusUnauthorized, protocol.ErrorCodeUnauthorized, "missing or invalid token")
		return
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		// Token auth already gated this request. Mobile and Expo web clients
		// send arbitrary Origins, and LAN/relay-MVP is explicitly non-E2EE.
		InsecureSkipVerify: true,
	})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(1 << 20)
	ctx := conn.CloseRead(r.Context())

	events, unsubscribe := s.hub.SubscribeEvents(ctx)
	defer unsubscribe()
	for {
		select {
		case <-ctx.Done():
			return
		case event, ok := <-events:
			if !ok {
				_ = conn.Close(websocket.StatusNormalClosure, "event stream closed")
				return
			}
			payload, err := json.Marshal(event)
			if err != nil {
				continue
			}
			if err := conn.Write(ctx, websocket.MessageText, payload); err != nil {
				return
			}
		}
	}
}
