package cli

import (
	"reflect"
	"testing"
)

func TestExtractGlobalOptions(t *testing.T) {
	opts, err := extractGlobalOptions([]string{"bots", "ls", "--socket", "/tmp/a.sock", "--data-dir=/tmp/home"})
	if err != nil {
		t.Fatalf("解析失败: %v", err)
	}
	if opts.socket != "/tmp/a.sock" || opts.dataDir != "/tmp/home" {
		t.Fatalf("socket/data-dir 解析不符: %+v", opts)
	}
	if !reflect.DeepEqual(opts.args, []string{"bots", "ls"}) {
		t.Fatalf("位置参数不符: %v", opts.args)
	}

	opts, err = extractGlobalOptions([]string{"--version"})
	if err != nil || !opts.version || len(opts.args) != 0 {
		t.Fatalf("--version 解析不符: %+v err=%v", opts, err)
	}

	if _, err := extractGlobalOptions([]string{"--socket"}); err == nil {
		t.Fatal("--socket 缺值应报错")
	}
	if _, err := extractGlobalOptions([]string{"--data-dir"}); err == nil {
		t.Fatal("--data-dir 缺值应报错")
	}
}

func TestParseBotsSuggest(t *testing.T) {
	opts, err := parseBotsSuggest([]string{"--color", "#3ecf9a"})
	if err != nil || opts.color != "#3ecf9a" {
		t.Fatalf("--color 解析失败: %+v err=%v", opts, err)
	}
	opts, err = parseBotsSuggest([]string{"--color=#3ecf9a"})
	if err != nil || opts.color != "#3ecf9a" {
		t.Fatalf("--color=解析失败: %+v err=%v", opts, err)
	}
	if _, err := parseBotsSuggest([]string{"--color"}); err == nil {
		t.Fatal("--color 缺值应报错")
	}
	if _, err := parseBotsSuggest([]string{"extra"}); err == nil {
		t.Fatal("未知参数应报错")
	}
}
