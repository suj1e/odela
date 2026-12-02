package relay

import (
	"context"
	"net/http"

	"github.com/coder/websocket"
)

// maxWSMessage covers workspace snapshots, which legitimately exceed the
// library's 32 KiB default. Relay still never decodes frames.
const maxWSMessage = 72 << 20

// proxyWebSocket dials the upstream event stream with the bearer token and
// copies whole messages in both directions.
func (s *Server) proxyWebSocket(w http.ResponseWriter, r *http.Request, path string) {
	target := s.targetURL(path, r.URL.RawQuery, wsScheme(s.upstream.Scheme))
	upstream, response, err := websocket.Dial(r.Context(), target, &websocket.DialOptions{
		HTTPClient: s.client,
		HTTPHeader: http.Header{"Authorization": []string{"Bearer " + s.token}},
	})
	if err != nil {
		if response != nil {
			response.Body.Close()
		}
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "upstream unavailable"})
		return
	}
	upstream.SetReadLimit(maxWSMessage)

	client, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		// The path token is the authorization boundary; Expo web Origins vary.
		InsecureSkipVerify: true,
	})
	if err != nil {
		upstream.CloseNow()
		return
	}
	client.SetReadLimit(maxWSMessage)

	ctx, cancel := context.WithCancel(r.Context())
	defer func() {
		cancel()
		client.CloseNow()
		upstream.CloseNow()
	}()

	errs := make(chan error, 2)
	go forwardMessages(ctx, client, upstream, errs)
	go forwardMessages(ctx, upstream, client, errs)
	<-errs
}

// forwardMessages copies text and binary messages unchanged. The first error
// cancels the pair; close status is not interpreted.
func forwardMessages(ctx context.Context, src, dst *websocket.Conn, errs chan<- error) {
	for {
		messageType, payload, err := src.Read(ctx)
		if err != nil {
			errs <- err
			return
		}
		if err := dst.Write(ctx, messageType, payload); err != nil {
			errs <- err
			return
		}
	}
}

func wsScheme(scheme string) string {
	if scheme == "https" {
		return "wss"
	}
	return "ws"
}
