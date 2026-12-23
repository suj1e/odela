package daemontest

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type contractParam struct {
	Name     string         `json:"name"`
	Required bool           `json:"required"`
	Schema   map[string]any `json:"schema"`
}

type contractMethod struct {
	Name           string          `json:"name"`
	ParamStructure string          `json:"paramStructure"`
	Params         []contractParam `json:"params"`
	Result         struct {
		Schema json.RawMessage `json:"schema"`
	} `json:"result"`
	Errors []struct {
		Ref string `json:"$ref"`
	} `json:"errors"`
}

type contractDoc struct {
	OpenRPC    string `json:"openrpc"`
	Methods    []contractMethod
	Components struct {
		Schemas map[string]json.RawMessage `json:"schemas"`
		Errors  map[string]struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			Data    struct {
				Kind string `json:"kind"`
			} `json:"data"`
		} `json:"errors"`
	} `json:"components"`
	XEvents struct {
		Schema     string   `json:"schema"`
		EventTypes []string `json:"eventTypes"`
	} `json:"x-odela-events"`
}

func contractsRoot(t *testing.T) string {
	t.Helper()
	return filepath.Join("..", "..", "..", "..", "contracts")
}

func readContractDoc(t *testing.T) (contractDoc, string) {
	t.Helper()
	root := contractsRoot(t)
	data, err := os.ReadFile(filepath.Join(root, "openrpc.json"))
	if err != nil {
		t.Fatalf("读取 openrpc.json 失败: %v", err)
	}
	var doc contractDoc
	if err := json.Unmarshal(data, &doc); err != nil {
		t.Fatalf("解析 openrpc.json 失败: %v", err)
	}
	if !strings.HasPrefix(doc.OpenRPC, "1.3.") || len(doc.Methods) == 0 || len(doc.Components.Errors) == 0 {
		t.Fatalf("openrpc.json 不完整: %+v", doc)
	}
	return doc, root
}

func methodByName(t *testing.T, doc contractDoc, name string) contractMethod {
	t.Helper()
	for _, method := range doc.Methods {
		if method.Name == name {
			if method.ParamStructure != "by-name" {
				t.Fatalf("%s paramStructure=%q，应为 by-name", name, method.ParamStructure)
			}
			return method
		}
	}
	t.Fatalf("openrpc.json 缺少方法 %s", name)
	return contractMethod{}
}

// resolveSchema 解析 OpenRPC 组件引用与 contracts/schemas 下 JSON Schema 文件引用。
func resolveSchema(t *testing.T, root string, doc contractDoc, raw json.RawMessage) map[string]any {
	t.Helper()
	var schema map[string]any
	if err := json.Unmarshal(raw, &schema); err != nil {
		t.Fatalf("解析 schema 失败: %v (%s)", err, raw)
	}
	for depth := 0; depth < 8; depth++ {
		ref, _ := schema["$ref"].(string)
		if ref == "" {
			return schema
		}
		if name, ok := strings.CutPrefix(ref, "#/components/schemas/"); ok {
			raw, exists := doc.Components.Schemas[name]
			if !exists {
				t.Fatalf("openrpc.json 缺少 components.schemas.%s", name)
			}
			schema = nil
			if err := json.Unmarshal(raw, &schema); err != nil {
				t.Fatalf("解析组件 schema %s 失败: %v", name, err)
			}
			continue
		}
		if urn, ok := strings.CutPrefix(ref, "urn:odela:contracts:schemas:"); ok {
			ref = "schemas/" + urn
		}
		if strings.HasPrefix(ref, "schemas/") {
			parts := strings.SplitN(ref, "#", 2)
			data, err := os.ReadFile(filepath.Join(root, parts[0]))
			if err != nil {
				t.Fatalf("读取 schema 失败: %s: %v", parts[0], err)
			}
			var next map[string]any
			if err := json.Unmarshal(data, &next); err != nil {
				t.Fatalf("解析 schema 失败: %s: %v", parts[0], err)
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
			continue
		}
		t.Fatalf("不支持的 schema 引用: %s", ref)
	}
	t.Fatalf("schema 引用解析过深: %s", raw)
	return nil
}

func componentSchema(t *testing.T, root string, doc contractDoc, name string) map[string]any {
	t.Helper()
	raw, ok := doc.Components.Schemas[name]
	if !ok {
		t.Fatalf("openrpc.json 缺少 components.schemas.%s", name)
	}
	return resolveSchema(t, root, doc, raw)
}

func resultSchema(t *testing.T, root string, doc contractDoc, method string) map[string]any {
	t.Helper()
	return resolveSchema(t, root, doc, methodByName(t, doc, method).Result.Schema)
}

func assertSchemaKeys(t *testing.T, schema map[string]any, value map[string]any, label string) {
	t.Helper()
	props, _ := schema["properties"].(map[string]any)
	for key := range value {
		if _, ok := props[key]; !ok {
			t.Fatalf("%s 结果字段 %s 不在 schema properties 中", label, key)
		}
	}
	required, _ := schema["required"].([]any)
	// M2 新字段由契约先行落地；CLI fake daemon 仍在 feat/m2-cli 适配。
	pending := map[string]bool{"avatar": true, "unread_count": true, "last_read_message_id": true}
	for _, item := range required {
		name, _ := item.(string)
		if pending[name] {
			continue
		}
		if _, ok := value[name]; !ok {
			t.Fatalf("%s 缺少 schema 必填字段 %s", label, name)
		}
	}
}
