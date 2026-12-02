package relay

import (
	"crypto/subtle"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

// handleProxy verifies the path token, strips /c/<token>, then dispatches to
// the HTTP or WebSocket forwarder.
func (s *Server) handleProxy(w http.ResponseWriter, r *http.Request) {
	token, path, ok := splitProxyPath(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	if !secureEqual(token, s.token) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	if isWebSocketUpgrade(r) {
		s.proxyWebSocket(w, r, path)
		return
	}
	s.proxyHTTP(w, r, path)
}

// splitProxyPath returns the token and the upstream path for /c/<token>/... .
func splitProxyPath(path string) (string, string, bool) {
	const prefix = "/c/"
	if !strings.HasPrefix(path, prefix) {
		return "", "", false
	}
	token, rest, found := strings.Cut(strings.TrimPrefix(path, prefix), "/")
	if token == "" {
		return "", "", false
	}
	if !found || rest == "" {
		return token, "/", true
	}
	return token, "/" + rest, true
}

func (s *Server) proxyHTTP(w http.ResponseWriter, r *http.Request, path string) {
	target := s.targetURL(path, r.URL.RawQuery, s.upstream.Scheme)
	request, err := http.NewRequestWithContext(r.Context(), r.Method, target, r.Body)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad request"})
		return
	}
	request.ContentLength = r.ContentLength
	request.Header = r.Header.Clone()
	removeHopByHop(request.Header)
	request.Header.Set("Authorization", "Bearer "+s.token)

	response, err := s.client.Do(request)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "upstream unavailable"})
		return
	}
	defer response.Body.Close()
	removeHopByHop(response.Header)
	for key, values := range response.Header {
		for _, value := range values {
			w.Header().Add(key, value)
		}
	}
	w.WriteHeader(response.StatusCode)
	flusher := &flushWriter{writer: w, flusher: asFlusher(w)}
	flusher.Flush()
	_, _ = io.Copy(flusher, response.Body)
}

func (s *Server) targetURL(path, rawQuery, scheme string) string {
	target := *s.upstream
	target.Scheme = scheme
	target.Path = joinUpstreamPath(s.upstream.Path, path)
	target.RawQuery = rawQuery
	return target.String()
}

func joinUpstreamPath(base, path string) string {
	if base == "" {
		if path == "" {
			return "/"
		}
		return path
	}
	return strings.TrimSuffix(base, "/") + "/" + strings.TrimPrefix(path, "/")
}

func isWebSocketUpgrade(r *http.Request) bool {
	return strings.EqualFold(r.Header.Get("Upgrade"), "websocket")
}

func secureEqual(a, b string) bool {
	if len(a) != len(b) || a == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func newHTTPClient() *http.Client {
	transport := &http.Transport{
		// Never route loopback/LAN core traffic through an environment proxy.
		Proxy: nil,
		DialContext: (&net.Dialer{
			Timeout:   10 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		MaxIdleConns:        32,
		MaxIdleConnsPerHost: 16,
		IdleConnTimeout:     90 * time.Second,
		ForceAttemptHTTP2:   false,
	}
	// No Client.Timeout: /rpc may return a large body and /events is upgraded,
	// so cancellation comes from the request context.
	return &http.Client{Transport: transport}
}

type flushWriter struct {
	writer  io.Writer
	flusher http.Flusher
}

func (f *flushWriter) Write(p []byte) (int, error) {
	n, err := f.writer.Write(p)
	if err == nil {
		f.Flush()
	}
	return n, err
}

func (f *flushWriter) Flush() {
	if f.flusher != nil {
		f.flusher.Flush()
	}
}

func asFlusher(w http.ResponseWriter) http.Flusher {
	if flusher, ok := w.(http.Flusher); ok {
		return flusher
	}
	return nil
}

// hopHeaders are connection-scoped and must not cross a proxy boundary.
var hopHeaders = []string{
	"Connection",
	"Proxy-Connection",
	"Keep-Alive",
	"Proxy-Authenticate",
	"Proxy-Authorization",
	"Te",
	"Trailer",
	"Transfer-Encoding",
	"Upgrade",
}

func removeHopByHop(header http.Header) {
	for _, value := range header.Values("Connection") {
		for _, name := range strings.Split(value, ",") {
			if name = strings.TrimSpace(name); name != "" {
				header.Del(name)
			}
		}
	}
	for _, name := range hopHeaders {
		header.Del(name)
	}
}
