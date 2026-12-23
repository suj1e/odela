package rpc

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"time"
)

const (
	// defaultTimeout 限制普通 RPC 单次等待，避免 daemon 无响应时 CLI/MCP 卡死。
	defaultTimeout = 30 * time.Second
	// longCallTimeout 覆盖需要等待 hc send 的调用：core 允许 hc send 最多 75s，
	// 因此给 messages.sendToBot / messages.answer 留足余量，避免 CLI 先超时误报。
	longCallTimeout = 120 * time.Second
)

// longCallMethods 是可能等待 hc send（最多 ~75s）或复制大附件的 daemon 方法。
var longCallMethods = map[string]bool{
	"messages.sendToBot":  true,
	"messages.answer":     true,
	"attachments.import":  true,
	"attachments.discard": true,
}

type deadlineSetter interface {
	SetDeadline(t time.Time) error
}

// Error 是 daemon 返回的 JSON-RPC 错误对象。
type Error struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data,omitempty"`
}

func (e *Error) Error() string {
	if kind := e.Kind(); kind != "" {
		return fmt.Sprintf("daemon 错误 %d (%s): %s", e.Code, kind, e.Message)
	}
	return fmt.Sprintf("daemon 错误 %d: %s", e.Code, e.Message)
}

// Kind 返回契约错误 data.kind（用于错误映射与断言，不依赖 message 文本）。
func (e *Error) Kind() string {
	if len(e.Data) == 0 {
		return ""
	}
	var data struct {
		Kind string `json:"kind"`
	}
	if err := json.Unmarshal(e.Data, &data); err != nil {
		return ""
	}
	return data.Kind
}

// Client 每次调用新建一条本地连接，只做 JSON-RPC 请求/响应编解码。
type Client struct {
	socketPath string
	dataDir    string
	autostart  bool
	timeout    time.Duration
}

// NewClient 创建客户端；autostart 为 true 时在 daemon 未运行的情况下尝试拉起 odelad，
// dataDir 会在拉起时显式传给 daemon（--data-dir 与 ODELA_HOME）。
func NewClient(socketPath, dataDir string, autostart bool) *Client {
	return &Client{socketPath: socketPath, dataDir: dataDir, autostart: autostart, timeout: defaultTimeout}
}

// SocketPath 返回客户端目标地址，便于错误信息展示。
func (c *Client) SocketPath() string { return c.socketPath }

// SetTimeout 覆盖单次调用超时（测试或长操作使用）。
func (c *Client) SetTimeout(d time.Duration) { c.timeout = d }

// timeoutFor 按方法选择超时：长耗时方法至少 longCallTimeout，普通方法用默认值；
// 调用方通过 SetTimeout 设置的更大值对长耗时方法同样生效。
func (c *Client) timeoutFor(method string) time.Duration {
	if longCallMethods[method] && c.timeout < longCallTimeout {
		return longCallTimeout
	}
	return c.timeout
}

type requestFrame struct {
	JSONRPC string `json:"jsonrpc"`
	ID      int    `json:"id"`
	Method  string `json:"method"`
	Params  any    `json:"params,omitempty"`
}

type responseFrame struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *Error          `json:"error"`
}

const requestID = 1

// Call 发起一次 JSON-RPC 调用，把 result 解到 out（可为 nil）。
func (c *Client) Call(ctx context.Context, method string, params any, out any) error {
	if c.socketPath == "" {
		return fmt.Errorf("未配置 odela socket 路径")
	}
	if timeout := c.timeoutFor(method); timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, timeout)
		defer cancel()
	}
	conn, err := c.dial(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	if setter, ok := conn.(interface{ SetDeadline(time.Time) error }); ok {
		if deadline, ok := ctx.Deadline(); ok {
			_ = setter.SetDeadline(deadline)
		}
	}
	// Windows named pipe 的 SetDeadline 是 no-op；ctx 取消/超时时主动关闭连接兜底，
	// 防止 daemon 卡住时读取永久阻塞（Close 同时会唤醒阻塞中的 Read）。
	stopWatchdog := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stopWatchdog()

	payload, err := json.Marshal(requestFrame{JSONRPC: "2.0", ID: requestID, Method: method, Params: params})
	if err != nil {
		return fmt.Errorf("编码请求失败: %w", err)
	}
	if _, err := conn.Write(append(payload, '\n')); err != nil {
		return fmt.Errorf("写入 daemon 请求失败: %w", err)
	}

	resp, err := readResponse(conn)
	if err != nil {
		if ctxErr := ctx.Err(); ctxErr != nil {
			return fmt.Errorf("调用 daemon %s 超时或已取消: %w", method, ctxErr)
		}
		return err
	}
	if resp.Error != nil {
		return resp.Error
	}
	if out == nil || len(resp.Result) == 0 {
		return nil
	}
	if err := json.Unmarshal(resp.Result, out); err != nil {
		return fmt.Errorf("解析 daemon 响应失败: %w", err)
	}
	return nil
}

func (c *Client) dial(ctx context.Context) (io.ReadWriteCloser, error) {
	conn, _, err := dialSocket(ctx, c.socketPath)
	if err == nil {
		return conn, nil
	}
	if !c.autostart {
		return nil, fmt.Errorf("无法连接 odela daemon（%s）: %w", c.socketPath, err)
	}
	if launchErr := launchDaemon(ctx, c.socketPath, c.dataDir); launchErr != nil {
		return nil, launchErr
	}
	if waitErr := waitForDaemon(ctx, c.socketPath); waitErr != nil {
		return nil, waitErr
	}
	conn, _, err = dialSocket(ctx, c.socketPath)
	if err != nil {
		return nil, fmt.Errorf("无法连接 odela daemon（%s）: %w", c.socketPath, err)
	}
	return conn, nil
}

func readResponse(r io.Reader) (*responseFrame, error) {
	dec := json.NewDecoder(r)
	for {
		var frame responseFrame
		if err := dec.Decode(&frame); err != nil {
			if err == io.EOF {
				return nil, fmt.Errorf("daemon 在返回响应前关闭了连接")
			}
			return nil, fmt.Errorf("读取 daemon 响应失败: %w", err)
		}
		if len(frame.ID) == 0 {
			continue // 跳过事件/通知帧
		}
		return &frame, nil
	}
}
