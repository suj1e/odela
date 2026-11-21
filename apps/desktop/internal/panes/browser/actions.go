package browser

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Click implements Controller with DOM semantics, never coordinates.
func (p *Pane) Click(selector string) error {
	selector = strings.TrimSpace(selector)
	if selector == "" {
		return errors.New("browser: selector is required")
	}
	_, err := p.eval(fmt.Sprintf(`(() => {
		const el = document.querySelector(%s);
		if (!el) throw new Error("element not found");
		el.click();
		return true;
	})()`, jsString(selector)))
	return err
}

// Fill implements Controller, replacing a field's value.
func (p *Pane) Fill(selector, text string) error {
	if strings.TrimSpace(selector) == "" {
		return errors.New("browser: selector is required")
	}
	_, err := p.eval(fmt.Sprintf(`(() => {
		const el = document.querySelector(%s);
		if (!el) throw new Error("element not found");
		el.focus();
		el.value = %s;
		el.dispatchEvent(new Event("input", {bubbles:true}));
		el.dispatchEvent(new Event("change", {bubbles:true}));
		return true;
	})()`, jsString(selector), jsString(text)))
	return err
}

// Type implements Controller, appending to a field's value.
func (p *Pane) Type(selector, text string) error {
	if strings.TrimSpace(selector) == "" {
		return errors.New("browser: selector is required")
	}
	_, err := p.eval(fmt.Sprintf(`(() => {
		const el = document.querySelector(%s);
		if (!el) throw new Error("element not found");
		el.focus();
		el.value = String(el.value || "") + %s;
		el.dispatchEvent(new Event("input", {bubbles:true}));
		return true;
	})()`, jsString(selector), jsString(text)))
	return err
}

// Press implements Controller as page keyboard events.
func (p *Pane) Press(key string) error {
	if key == "" {
		return errors.New("browser: key is required")
	}
	_, err := p.eval(fmt.Sprintf(`(() => {
		const el = document.activeElement || document.body;
		const init = {key:%s, bubbles:true, cancelable:true};
		el.dispatchEvent(new KeyboardEvent("keydown", init));
		el.dispatchEvent(new KeyboardEvent("keyup", init));
		return true;
	})()`, jsString(key)))
	return err
}

const snapshotScript = `(() => {
	const selectors = "a[href],button,input,select,textarea,[role=button],[role=link]";
	const elements = Array.from(document.querySelectorAll(selectors)).slice(0, 200).map((el, i) => {
		const ref = "e" + i;
		el.setAttribute("data-odela-ref", ref);
		const name = (el.getAttribute("aria-label") || el.getAttribute("title") ||
			el.innerText || el.getAttribute("placeholder") || el.value || el.name || "").trim();
		return {
			ref: "[data-odela-ref=\"" + ref + "\"]",
			role: el.getAttribute("role") || el.tagName.toLowerCase(),
			name: name.slice(0, 200),
			tag: el.tagName.toLowerCase(),
			value: el.value === undefined ? undefined : String(el.value),
		};
	});
	return {url: location.href, title: document.title, elements};
})()`

// Snapshot implements Controller.
func (p *Pane) Snapshot() (protocol.BrowserSnapshot, error) {
	value, err := p.eval(snapshotScript)
	if err != nil {
		return protocol.BrowserSnapshot{}, fmt.Errorf("browser: snapshot: %w", err)
	}
	data, err := json.Marshal(value)
	if err != nil {
		return protocol.BrowserSnapshot{}, fmt.Errorf("browser: snapshot: %w", err)
	}
	var snap protocol.BrowserSnapshot
	if err := json.Unmarshal(data, &snap); err != nil {
		return protocol.BrowserSnapshot{}, fmt.Errorf("browser: snapshot: %w", err)
	}
	if snap.Elements == nil {
		snap.Elements = []protocol.InteractiveElement{}
	}
	if snap.Url == "" {
		if t, err := p.activeTab(""); err == nil {
			snap.Url = t.url
		}
	}
	return snap, nil
}

// captureRequest is a screenshot taken on the next UI frame, where a visible
// WebView can capture. The control server's goroutine waits on result.
type captureRequest struct {
	output   string
	deadline time.Time
	result   chan captureResult
}

type captureResult struct {
	shot protocol.Screenshot
	err  error
}

func (r captureRequest) reply(res captureResult) {
	select {
	case r.result <- res:
	default:
	}
}

// Screenshot implements Controller. CapturePage is a UI-thread operation; the
// request is queued and processed by View, then returned to the caller.
func (p *Pane) Screenshot(output string) (protocol.Screenshot, error) {
	p.mu.Lock()
	hasTab := p.activeLocked("") != nil
	p.mu.Unlock()
	if !hasTab {
		return protocol.Screenshot{}, ErrNoTab
	}
	req := captureRequest{
		output:   output,
		deadline: time.Now().Add(5 * time.Second),
		result:   make(chan captureResult, 1),
	}
	p.mu.Lock()
	p.captureQueue = append(p.captureQueue, req)
	p.mu.Unlock()
	p.invalidate()

	timer := time.NewTimer(5 * time.Second)
	defer timer.Stop()
	select {
	case res := <-req.result:
		return res.shot, res.err
	case <-timer.C:
		return protocol.Screenshot{}, errScreenshotTimeout
	}
}

// processCaptures runs queued screenshots in View, on the UI thread. An empty
// capture usually means the WebView has not shown in a frame yet, so the
// request is retried on the next frame until its deadline.
func (p *Pane) processCaptures(c *ui.Context) {
	p.mu.Lock()
	queue := p.captureQueue
	p.captureQueue = nil
	p.mu.Unlock()
	if len(queue) == 0 {
		return
	}
	for _, req := range queue {
		if time.Now().After(req.deadline) {
			req.reply(captureResult{err: errScreenshotTimeout})
			continue
		}
		tab, err := p.activeTab("")
		if err != nil {
			req.reply(captureResult{err: err})
			continue
		}
		data, captureErr := tab.page.Screenshot()
		if captureErr != nil || len(data) == 0 {
			if time.Now().After(req.deadline) {
				req.reply(captureResult{err: errScreenshotTimeout})
				continue
			}
			p.mu.Lock()
			p.captureQueue = append(p.captureQueue, req)
			p.mu.Unlock()
			c.Invalidate()
			continue
		}
		shot, err := p.writeScreenshot(data, req.output)
		req.reply(captureResult{shot: shot, err: err})
	}
}

func (p *Pane) writeScreenshot(data []byte, output string) (protocol.Screenshot, error) {
	if output == "" {
		dir := p.dataDir("screenshots")
		output = filepath.Join(dir, fmt.Sprintf("browser-%d.png", time.Now().UnixNano()))
	} else {
		output = filepath.Clean(output)
		if err := os.MkdirAll(filepath.Dir(output), 0o755); err != nil {
			return protocol.Screenshot{}, fmt.Errorf("browser: screenshot: %w", err)
		}
	}
	if err := os.WriteFile(output, data, 0o644); err != nil {
		return protocol.Screenshot{}, fmt.Errorf("browser: write screenshot: %w", err)
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return protocol.Screenshot{}, fmt.Errorf("browser: decode screenshot: %w", err)
	}
	return protocol.Screenshot{Path: output, Width: cfg.Width, Height: cfg.Height}, nil
}

// Eval implements Controller.
func (p *Pane) Eval(script string) (protocol.EvalResult, error) {
	value, err := p.eval(script)
	if err != nil {
		return protocol.EvalResult{}, err
	}
	return protocol.EvalResult{Value: value}, nil
}

// ContentFile implements Controller.
func (p *Pane) ContentFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("browser: read content: %w", err)
	}
	return p.ContentHTML(string(data))
}

// ContentHTML loads local HTML as untrusted page content. The tab's WebView
// was created with PageOptions{Untrusted: true}; LoadHTML keeps that.
func (p *Pane) ContentHTML(html string) error {
	t, err := p.activeTab("")
	if err != nil {
		return err
	}
	t.page.LoadHTML(html, "about:blank")
	p.mu.Lock()
	t.url = "about:blank"
	t.title = "本地内容"
	p.address = "about:blank"
	p.mu.Unlock()
	p.invalidate()
	return nil
}

func (p *Pane) eval(script string) (any, error) {
	t, err := p.activeTab("")
	if err != nil {
		return nil, err
	}
	value, err := t.page.Eval(script)
	if err != nil {
		return nil, fmt.Errorf("browser: eval: %w", err)
	}
	return value, nil
}

func jsString(s string) string {
	data, _ := json.Marshal(s)
	return string(data)
}
