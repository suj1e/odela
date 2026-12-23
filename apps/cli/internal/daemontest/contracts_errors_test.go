package daemontest

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

func TestFakeDaemonErrorsAlignWithContract(t *testing.T) {
	doc, _ := readContractDoc(t)
	kinds := map[string]string{}
	for _, entry := range doc.Components.Errors {
		kinds[strconv.Itoa(entry.Code)] = entry.Data.Kind
	}
	if len(kinds) == 0 {
		t.Fatal("未从 components.errors 解析到错误码")
	}
	fake := NewFakeDaemon()
	handler := fake.Handler()
	cases := []struct {
		method string
		params string
		code   int
	}{
		{"bots.get", `{"id":"missing"}`, -32001},
		{"bots.get", `{"id":"BAD!"}`, -32602},
		{"bots.create", `{"name":"BAD!"}`, -32003},
		{"bots.create", `{"name":"ok","color":"red"}`, -32004},
		{"bots.suggest", `{"color":"red"}`, -32004},
		{"messages.list", `{"botId":"missing"}`, -32001},
		{"messages.list", `{"botId":"missing","limit":0}`, -32602},
		{"messages.sendToBot", `{"botId":"missing","text":"hi"}`, -32001},
		{"attachments.import", `{"botId":"missing","path":"/tmp/x"}`, -32001},
		{"attachments.import", `{"botId":"x","path":"relative.txt"}`, -32001},
		{"messages.markRead", `{"botId":"missing"}`, -32001},
		{"messages.context", `{"botId":"missing","messageId":"m_000000000000"}`, -32001},
		{"search.query", `{"query":"   "}`, -32602},
		{"no.such", `{}`, -32601},
	}
	for _, tc := range cases {
		_, rpcErr := handler(Request{Method: tc.method, Params: json.RawMessage(tc.params)})
		if rpcErr == nil {
			t.Fatalf("%s %s 应返回错误", tc.method, tc.params)
		}
		code := strconv.Itoa(rpcErr.Code)
		if rpcErr.Code != tc.code {
			t.Fatalf("%s code=%s want=%d", tc.method, code, tc.code)
		}
		wantKind := kinds[code]
		if wantKind == "" {
			t.Fatalf("components.errors 缺少 code %s", code)
		}
		if got := rpcErr.Data["kind"]; got != wantKind {
			t.Fatalf("%s data.kind=%q，契约为 %q", tc.method, got, wantKind)
		}
	}

	// 新错误码：附件不存在/非法、过多、在用等。
	m2Fake := NewFakeDaemon()
	m2Handler := m2Fake.Handler()
	if _, rpcErr := m2Handler(Request{Method: "bots.create", Params: json.RawMessage(`{"name":"work"}`)}); rpcErr != nil {
		t.Fatalf("create bot 失败: %+v", rpcErr)
	}
	errCases := []struct {
		method string
		params string
		code   int
	}{
		{"attachments.read", `{"botId":"work","attachmentId":"a_000000000000"}`, -32010},
		{"attachments.discard", `{"botId":"work","attachmentId":"a_000000000000"}`, -32010},
		{"attachments.import", `{"botId":"work","path":"/no/such/file.txt"}`, -32015},
		{"bots.update", `{"id":"work","name":"BAD!"}`, -32003},
		{"bots.update", `{"id":"work","color":"red"}`, -32004},
		{"bots.update", `{"id":"work","avatar":"blob-9"}`, -32602},
		{"bots.update", `{"id":"work"}`, -32602},
		{"messages.markRead", `{"botId":"work","upToMessageId":"m_000000000000"}`, -32002},
		{"messages.context", `{"botId":"work","messageId":"m_000000000000"}`, -32002},
		{"messages.sendToBot", `{"botId":"work","text":"hi","attachments":["a_000000000001","a_000000000002","a_000000000003","a_000000000004","a_000000000005","a_000000000006","a_000000000007","a_000000000008","a_000000000009","a_00000000000a","a_00000000000b"]}`, -32013},
	}
	for _, tc := range errCases {
		_, rpcErr := m2Handler(Request{Method: tc.method, Params: json.RawMessage(tc.params)})
		if rpcErr == nil {
			t.Fatalf("%s %s 应返回错误", tc.method, tc.params)
		}
		code := strconv.Itoa(rpcErr.Code)
		if rpcErr.Code != tc.code {
			t.Fatalf("%s code=%s want=%d", tc.method, code, tc.code)
		}
		if got := rpcErr.Data["kind"]; got != kinds[code] {
			t.Fatalf("%s data.kind=%q，契约为 %q", tc.method, got, kinds[code])
		}
	}

	// 附件错误：不支持类型、过大、重复引用（基于真实临时文件）。
	tmpDir := t.TempDir()
	htmlPath := filepath.Join(tmpDir, "page.html")
	if err := os.WriteFile(htmlPath, []byte("<html><script>alert(1)</script></html>"), 0o600); err != nil {
		t.Fatalf("写入 html 测试文件失败: %v", err)
	}
	bigPath := filepath.Join(tmpDir, "big.bin")
	bigFile, err := os.Create(bigPath)
	if err != nil {
		t.Fatalf("创建大文件失败: %v", err)
	}
	if err := bigFile.Truncate(20*1024*1024 + 1); err != nil {
		t.Fatalf("截断大文件失败: %v", err)
	}
	_ = bigFile.Close()
	textPath := filepath.Join(tmpDir, "dup.txt")
	if err := os.WriteFile(textPath, []byte("dup attachment"), 0o600); err != nil {
		t.Fatalf("写入附件失败: %v", err)
	}
	for _, tc := range []struct {
		params string
		code   int
	}{
		{`{"botId":"work","path":` + strconv.Quote(htmlPath) + `}`, -32011},
		{`{"botId":"work","path":` + strconv.Quote(bigPath) + `}`, -32012},
	} {
		_, rpcErr := m2Handler(Request{Method: "attachments.import", Params: json.RawMessage(tc.params)})
		if rpcErr == nil || rpcErr.Code != tc.code {
			t.Fatalf("attachments.import %s code 应为 %d: %+v", tc.params, tc.code, rpcErr)
		}
		if got := rpcErr.Data["kind"]; got != kinds[strconv.Itoa(tc.code)] {
			t.Fatalf("attachments.import data.kind=%q，契约为 %q", got, kinds[strconv.Itoa(tc.code)])
		}
	}
	imported, importErr := m2Handler(Request{Method: "attachments.import", Params: json.RawMessage(`{"botId":"work","path":` + strconv.Quote(textPath) + `}`)})
	if importErr != nil {
		t.Fatalf("导入文本附件失败: %+v", importErr)
	}
	attachID := imported.(map[string]any)["attachment"].(map[string]any)["id"].(string)
	dupParams := `{"botId":"work","text":"hi","attachments":[` + strconv.Quote(attachID) + `,` + strconv.Quote(attachID) + `]}`
	_, dupErr := m2Handler(Request{Method: "messages.sendToBot", Params: json.RawMessage(dupParams)})
	if dupErr == nil || dupErr.Code != -32602 {
		t.Fatalf("重复附件 id 应返回 -32602 invalid_params: %+v", dupErr)
	}
	if got := dupErr.Data["kind"]; got != kinds["-32602"] {
		t.Fatalf("重复附件 data.kind=%q，契约为 %q", got, kinds["-32602"])
	}

	// canonical：Bot 引用按 name 命中多条属于 invalid_params（-32602），不再有 bot_ambiguous。
	dupFake := NewFakeDaemon()
	dupHandler := dupFake.Handler()
	for i := 0; i < 2; i++ {
		if _, rpcErr := dupHandler(Request{Method: "bots.create", Params: json.RawMessage(`{"name":"dup"}`)}); rpcErr != nil {
			t.Fatalf("构造重名异常数据失败: %+v", rpcErr)
		}
	}
	_, ambErr := dupHandler(Request{Method: "bots.get", Params: json.RawMessage(`{"id":"dup"}`)})
	if ambErr == nil || ambErr.Code != -32602 {
		t.Fatalf("歧义 Bot 引用应返回 -32602 invalid_params: %+v", ambErr)
	}
	if got := ambErr.Data["kind"]; got != kinds["-32602"] || got != "invalid_params" {
		t.Fatalf("歧义 Bot 引用 data.kind=%q，应为 invalid_params", got)
	}
}
