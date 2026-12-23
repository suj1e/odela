package mcp

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

type openrpcSchemaDoc struct {
	Methods []struct {
		Name   string `json:"name"`
		Params []struct {
			Name     string         `json:"name"`
			Required bool           `json:"required"`
			Schema   map[string]any `json:"schema"`
		} `json:"params"`
	} `json:"methods"`
	Components struct {
		Schemas map[string]json.RawMessage `json:"schemas"`
	} `json:"components"`
}

func loadOpenRPC(t *testing.T) (openrpcSchemaDoc, string) {
	t.Helper()
	root := filepath.Join("..", "..", "..", "..", "contracts")
	data, err := os.ReadFile(filepath.Join(root, "openrpc.json"))
	if err != nil {
		t.Fatalf("读取 openrpc.json 失败: %v", err)
	}
	var doc openrpcSchemaDoc
	if err := json.Unmarshal(data, &doc); err != nil {
		t.Fatalf("解析 openrpc.json 失败: %v", err)
	}
	return doc, root
}

// resolve 解析 OpenRPC component 与 contracts/schemas URN 引用（含数组 items）。
func resolve(t *testing.T, root string, doc openrpcSchemaDoc, schema map[string]any) map[string]any {
	t.Helper()
	for depth := 0; depth < 8; depth++ {
		ref, _ := schema["$ref"].(string)
		if ref == "" {
			if items, ok := schema["items"].(map[string]any); ok {
				schema["items"] = resolve(t, root, doc, items)
			}
			return schema
		}
		if name, ok := strings.CutPrefix(ref, "#/components/schemas/"); ok {
			raw, exists := doc.Components.Schemas[name]
			if !exists {
				t.Fatalf("openrpc.json 缺少 components.schemas.%s", name)
			}
			schema = map[string]any{}
			if err := json.Unmarshal(raw, &schema); err != nil {
				t.Fatalf("解析组件 schema %s 失败: %v", name, err)
			}
			continue
		}
		file, ok := strings.CutPrefix(ref, "urn:odela:contracts:schemas:")
		if !ok {
			t.Fatalf("不支持的 schema 引用: %s", ref)
		}
		parts := strings.SplitN(file, "#", 2)
		data, err := os.ReadFile(filepath.Join(root, "schemas", parts[0]))
		if err != nil {
			t.Fatalf("读取 schema 文件失败: %s: %v", parts[0], err)
		}
		var next map[string]any
		if err := json.Unmarshal(data, &next); err != nil {
			t.Fatalf("解析 schema 文件失败: %s: %v", parts[0], err)
		}
		if len(parts) == 2 {
			var node any = next
			for _, token := range strings.Split(strings.TrimPrefix(parts[1], "/"), "/") {
				obj, _ := node.(map[string]any)
				node = obj[token]
			}
			next, _ = node.(map[string]any)
		}
		schema = next
	}
	t.Fatalf("schema 引用解析过深")
	return nil
}

func constraintEqual(key string, canonical, actual any) bool {
	if key == "minimum" || key == "maximum" || key == "default" || key == "minLength" || key == "minItems" || key == "maxItems" {
		c, cok := toFloat(canonical)
		a, aok := toFloat(actual)
		if cok || aok {
			return cok && aok && c == a
		}
	}
	return reflect.DeepEqual(canonical, actual)
}

func toFloat(v any) (float64, bool) {
	switch n := v.(type) {
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case float64:
		return n, true
	default:
		return 0, false
	}
}

// assertConstraintParity 校验 MCP 工具 schema 与 canonical 参数 schema 的关键约束一致。
func assertConstraintParity(t *testing.T, label string, canonical, actual map[string]any) {
	t.Helper()
	for _, key := range []string{"type", "pattern", "minLength", "maxItems", "minimum", "maximum", "default", "enum"} {
		if !constraintEqual(key, canonical[key], actual[key]) {
			t.Fatalf("%s.%s = %v，canonical 为 %v", label, key, actual[key], canonical[key])
		}
	}
	if canonicalType, _ := canonical["type"].(string); canonicalType == "array" {
		canonicalItems, _ := canonical["items"].(map[string]any)
		actualItems, _ := actual["items"].(map[string]any)
		if canonicalItems != nil && actualItems != nil {
			assertConstraintParity(t, label+".items", canonicalItems, actualItems)
		}
	}
}

func TestToolSchemasAlignWithOpenRPC(t *testing.T) {
	doc, root := loadOpenRPC(t)
	defs := map[string]toolDefinition{}
	for _, def := range toolDefinitions() {
		defs[def.Name] = def
	}
	if len(defs) != 8 {
		t.Fatalf("MCP 应保持 8 个工具，得到 %d", len(defs))
	}

	// tool -> method + canonical 参数名 -> MCP 属性名；envOptional 为可用 ODELA_BOT_ID 省略的参数；
	// pathParams 的 MCP 侧是本机路径列表（import 后变附件 id），只比较 array/maxItems。
	type mapping struct {
		tool        string
		method      string
		params      map[string]string
		envOptional map[string]bool
		pathParams  map[string]bool
		omit        map[string]bool
	}
	mappings := []mapping{
		{"list_bots", "bots.list", map[string]string{}, nil, nil, nil},
		{"get_bot", "bots.get", map[string]string{"id": "bot"}, nil, nil, nil},
		{"create_bot", "bots.create", map[string]string{"name": "name", "color": "color", "avatar": "avatar"}, nil, nil, nil},
		{"delete_bot", "bots.delete", map[string]string{"id": "bot"}, nil, nil, nil},
		{"get_messages", "messages.list", map[string]string{"botId": "bot", "after": "after", "limit": "limit"}, map[string]bool{"bot": true}, nil, nil},
		{"send_to_bot", "messages.sendToBot", map[string]string{"botId": "bot", "text": "text"}, nil, nil, map[string]bool{"attachments": true}},
		{"send_to_user", "messages.sendToUser", map[string]string{"botId": "bot", "text": "text", "attachments": "attachments"}, map[string]bool{"bot": true}, map[string]bool{"attachments": true}, nil},
		{"ask_user", "messages.askUser", map[string]string{"botId": "bot", "text": "question", "options": "options", "attachments": "attachments"}, map[string]bool{"bot": true}, map[string]bool{"attachments": true}, nil},
	}

	for _, m := range mappings {
		def, ok := defs[m.tool]
		if !ok {
			t.Fatalf("MCP 缺少工具 %s", m.tool)
		}
		props, _ := def.InputSchema["properties"].(map[string]any)
		requiredList, _ := def.InputSchema["required"].([]string)
		required := map[string]bool{}
		for _, name := range requiredList {
			required[name] = true
		}
		seen := map[string]bool{}
		var method *struct {
			Name   string `json:"name"`
			Params []struct {
				Name     string         `json:"name"`
				Required bool           `json:"required"`
				Schema   map[string]any `json:"schema"`
			} `json:"params"`
		}
		for i := range doc.Methods {
			if doc.Methods[i].Name == m.method {
				method = &doc.Methods[i]
				break
			}
		}
		if method == nil {
			t.Fatalf("openrpc.json 缺少方法 %s", m.method)
		}
		for _, param := range method.Params {
			if m.omit[param.Name] {
				continue
			}
			mcpName, ok := m.params[param.Name]
			if !ok {
				t.Fatalf("%s 的 canonical 参数 %s 未映射到 MCP schema", m.method, param.Name)
			}
			seen[mcpName] = true
			prop, exists := props[mcpName]
			if !exists {
				t.Fatalf("工具 %s 缺少属性 %s（对应 %s.%s）", m.tool, mcpName, m.method, param.Name)
			}
			wantRequired := param.Required && !m.envOptional[mcpName]
			if required[mcpName] != wantRequired {
				t.Fatalf("工具 %s 属性 %s required=%v，期望 %v", m.tool, mcpName, required[mcpName], wantRequired)
			}
			canonical := resolve(t, root, doc, param.Schema)
			actual, _ := prop.(map[string]any)
			if m.pathParams[mcpName] {
				if canonical["type"] != actual["type"] || canonical["type"] != "array" {
					t.Fatalf("%s.%s type 应对齐 array: canonical=%v actual=%v", m.tool, mcpName, canonical, actual)
				}
				for _, key := range []string{"minItems", "maxItems"} {
					if !constraintEqual(key, canonical[key], actual[key]) {
						t.Fatalf("%s.%s %s=%v，canonical 为 %v", m.tool, mcpName, key, actual[key], canonical[key])
					}
				}
				continue
			}
			assertConstraintParity(t, m.tool+"."+mcpName, canonical, actual)
		}
		for name := range props {
			if !seen[name] {
				t.Fatalf("工具 %s 有多余属性 %s（canonical 未定义）", m.tool, name)
			}
			if required[name] && !hasMappedParam(m.params, name) {
				t.Fatalf("工具 %s required 含未映射属性 %s", m.tool, name)
			}
		}
	}
	_ = root
}

func hasMappedParam(params map[string]string, mcpName string) bool {
	for _, mapped := range params {
		if mapped == mcpName {
			return true
		}
	}
	return false
}
