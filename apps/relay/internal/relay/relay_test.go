package relay

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
)

const testToken = "relay-test-token"

func newTestRelay(t *testing.T, upstream, apk string) *httptest.Server {
	t.Helper()
	server, err := New(Config{Upstream: upstream, Token: testToken, APKPath: apk})
	if err != nil {
		t.Fatalf("new relay: %v", err)
	}
	proxy := httptest.NewServer(server.Handler())
	t.Cleanup(proxy.Close)
	return proxy
}

func TestHealthzAndTokenAuth(t *testing.T) {
	var upstreamHits atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamHits.Add(1)
	}))
	defer upstream.Close()
	proxy := newTestRelay(t, upstream.URL, "")

	response, err := http.Get(proxy.URL + "/healthz")
	if err != nil {
		t.Fatalf("healthz: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("healthz status = %d, want 200", response.StatusCode)
	}

	for _, path := range []string{"/c/wrong/rpc", "/c//rpc", "/rpc"} {
		request, err := http.NewRequest(http.MethodPost, proxy.URL+path, strings.NewReader("{}"))
		if err != nil {
			t.Fatalf("new request: %v", err)
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatalf("%s: %v", path, err)
		}
		response.Body.Close()
		if response.StatusCode == http.StatusOK {
			t.Fatalf("%s reached upstream without a valid token", path)
		}
	}
	if hits := upstreamHits.Load(); hits != 0 {
		t.Fatalf("upstream received %d requests for rejected tokens", hits)
	}
}

func TestHTTPProxyStripsPrefixAndStreamsBody(t *testing.T) {
	type seen struct {
		path   string
		auth   string
		query  string
		method string
	}
	captured := make(chan seen, 1)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("read upstream body: %v", err)
		}
		captured <- seen{
			path:   r.URL.Path,
			auth:   r.Header.Get("Authorization"),
			query:  r.URL.RawQuery,
			method: r.Method,
		}
		w.Header().Set("X-Upstream", "yes")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte("proxied:" + strconv.Itoa(len(body))))
	}))
	defer upstream.Close()
	proxy := newTestRelay(t, upstream.URL, "")

	body := bytes.Repeat([]byte("a"), 1<<20)
	request, err := http.NewRequest(http.MethodPost, proxy.URL+"/c/"+testToken+"/rpc?x=1", bytes.NewReader(body))
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	request.Header.Set("Authorization", "Bearer should-be-replaced")
	request.Header.Set("Content-Type", "application/json")
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatalf("proxy request: %v", err)
	}
	defer response.Body.Close()
	payload, _ := io.ReadAll(response.Body)
	if response.StatusCode != http.StatusCreated {
		t.Fatalf("status = %d, want 201", response.StatusCode)
	}
	if response.Header.Get("X-Upstream") != "yes" {
		t.Fatal("upstream response header was not copied")
	}
	if string(payload) != "proxied:"+strconv.Itoa(len(body)) {
		t.Fatalf("body = %q", payload)
	}
	got := <-captured
	if got.path != "/rpc" {
		t.Fatalf("upstream path = %q, want /rpc", got.path)
	}
	if got.auth != "Bearer "+testToken {
		t.Fatalf("upstream authorization = %q", got.auth)
	}
	if got.query != "x=1" {
		t.Fatalf("upstream query = %q, want x=1", got.query)
	}
	if got.method != http.MethodPost {
		t.Fatalf("upstream method = %q", got.method)
	}
}

func TestWebSocketFrameForwarding(t *testing.T) {
	var upstreamAuth atomic.Value
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamAuth.Store(r.Header.Get("Authorization"))
		conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
		if err != nil {
			return
		}
		defer conn.CloseNow()
		for {
			messageType, payload, err := conn.Read(r.Context())
			if err != nil {
				return
			}
			if err := conn.Write(r.Context(), messageType, append([]byte("echo:"), payload...)); err != nil {
				return
			}
		}
	}))
	defer upstream.Close()
	proxy := newTestRelay(t, upstream.URL, "")

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if _, _, err := websocket.Dial(ctx, wsURL(proxy.URL)+"/c/wrong/events?token=wrong", nil); err == nil {
		t.Fatal("websocket dial with wrong token succeeded")
	}
	conn, _, err := websocket.Dial(ctx, wsURL(proxy.URL)+"/c/"+testToken+"/events?token="+testToken, nil)
	if err != nil {
		t.Fatalf("websocket dial: %v", err)
	}
	defer conn.CloseNow()
	if err := conn.Write(ctx, websocket.MessageText, []byte("hello")); err != nil {
		t.Fatalf("write: %v", err)
	}
	_, payload, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if string(payload) != "echo:hello" {
		t.Fatalf("payload = %q, want echo:hello", payload)
	}
	if auth, _ := upstreamAuth.Load().(string); auth != "Bearer "+testToken {
		t.Fatalf("upstream websocket authorization = %q", auth)
	}
}

func TestAPKRoute(t *testing.T) {
	apkPath := filepath.Join(t.TempDir(), "app.apk")
	if err := os.WriteFile(apkPath, []byte("apk-bytes"), 0o600); err != nil {
		t.Fatalf("write apk: %v", err)
	}
	proxy := newTestRelay(t, "http://127.0.0.1:1", apkPath)

	response, err := http.Get(proxy.URL + "/app.apk")
	if err != nil {
		t.Fatalf("apk: %v", err)
	}
	defer response.Body.Close()
	payload, _ := io.ReadAll(response.Body)
	if response.StatusCode != http.StatusOK || string(payload) != "apk-bytes" {
		t.Fatalf("apk status = %d body = %q", response.StatusCode, payload)
	}
	if response.Header.Get("Content-Type") != "application/vnd.android.package-archive" {
		t.Fatalf("apk content type = %q", response.Header.Get("Content-Type"))
	}
}

func wsURL(httpURL string) string {
	return "ws" + strings.TrimPrefix(httpURL, "http")
}
