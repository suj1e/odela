// Package relay proxies the core remote gateway across the LAN. It verifies
// the pair token, strips /c/<token>, and forwards HTTP and WebSocket traffic
// to one upstream. It stores no sessions, parses no workspace frames, and
// queues nothing while upstream is down.
//
// This is a plaintext LAN MVP: the relay terminates TLS nowhere and adds no
// end-to-end encryption. Treat the token as a LAN secret.
package relay

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// DefaultListen is the LAN bind address from the MVP pairing contract.
const DefaultListen = "0.0.0.0:8787"

// Config configures the relay.
type Config struct {
	// Listen is the TCP bind address. Empty uses DefaultListen.
	Listen string
	// Upstream is the core remote base URL, for example
	// http://127.0.0.1:54321.
	Upstream string
	// Token is the pair token shared with mobile and core.
	Token string
	// APKPath optionally serves a mobile APK at /app.apk.
	APKPath string
}

// Server is an HTTP reverse proxy with a WebSocket passthrough.
type Server struct {
	listen   string
	upstream *url.URL
	token    string
	apkPath  string
	client   *http.Client
	handler  http.Handler
}

// New validates config and builds the route tree.
func New(cfg Config) (*Server, error) {
	if cfg.Token == "" {
		return nil, errors.New("relay: empty token")
	}
	upstream, err := url.Parse(strings.TrimSpace(cfg.Upstream))
	if err != nil {
		return nil, fmt.Errorf("relay: parse upstream: %w", err)
	}
	if upstream.Scheme != "http" && upstream.Scheme != "https" {
		return nil, fmt.Errorf("relay: upstream scheme must be http or https")
	}
	if upstream.Host == "" {
		return nil, errors.New("relay: upstream has no host")
	}
	upstream.Path = strings.TrimSuffix(upstream.Path, "/")
	upstream.RawQuery = ""
	upstream.Fragment = ""

	listen := cfg.Listen
	if listen == "" {
		listen = DefaultListen
	}
	s := &Server{
		listen:   listen,
		upstream: upstream,
		token:    cfg.Token,
		apkPath:  cfg.APKPath,
		client:   newHTTPClient(),
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", s.handleHealthz)
	mux.HandleFunc("/app.apk", s.handleAPK)
	mux.HandleFunc("/c/", s.handleProxy)
	s.handler = withCORS(mux)
	return s, nil
}

// Handler exposes the route tree for tests and embedding.
func (s *Server) Handler() http.Handler { return s.handler }

// ListenAddr returns the configured bind address without resolving it.
func (s *Server) ListenAddr() string { return s.listen }

// UpstreamHost returns the upstream host:port. It is safe to log; the token
// is not part of it.
func (s *Server) UpstreamHost() string { return s.upstream.Host }

// Serve listens until the context is cancelled.
func (s *Server) Serve(ctx context.Context) error {
	listener, err := net.Listen("tcp", s.listen)
	if err != nil {
		return err
	}
	server := &http.Server{
		Handler:           s.handler,
		ReadHeaderTimeout: 10 * time.Second,
		// No WriteTimeout: SSE and WebSocket connections are long-lived.
		IdleTimeout: 120 * time.Second,
	}
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		select {
		case <-ctx.Done():
			_ = server.Close()
		case <-stop:
		}
	}()
	err = server.Serve(listener)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

func (s *Server) handleHealthz(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAPK(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	if s.apkPath == "" {
		http.NotFound(w, r)
		return
	}
	file, err := os.Open(s.apkPath)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/vnd.android.package-archive")
	w.Header().Set("Content-Disposition", `attachment; filename="app.apk"`)
	http.ServeContent(w, r, "app.apk", info.ModTime(), file)
}

// withCORS makes the relay usable from Expo web and browser tooling.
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

func writeJSON(w http.ResponseWriter, status int, value any) {
	payload, err := json.Marshal(value)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(payload)
}
