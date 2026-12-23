package rpc

import (
	"testing"
	"time"
)

func TestTimeoutSelectionPerMethod(t *testing.T) {
	client := NewClient("/tmp/odela.sock", "", false)
	if got := client.timeoutFor("bots.list"); got != defaultTimeout {
		t.Fatalf("普通方法应使用 defaultTimeout=%v，得到 %v", defaultTimeout, got)
	}
	if got := client.timeoutFor("messages.list"); got != defaultTimeout {
		t.Fatalf("messages.list 应使用 defaultTimeout=%v，得到 %v", defaultTimeout, got)
	}
	for _, method := range []string{"messages.sendToBot", "messages.answer", "attachments.import", "attachments.discard"} {
		got := client.timeoutFor(method)
		if got < 90*time.Second {
			t.Fatalf("%s 超时应 >= 90s（覆盖 hc send 75s 等待），得到 %v", method, got)
		}
	}
}

func TestTimeoutForRespectsCustomBase(t *testing.T) {
	client := NewClient("/tmp/odela.sock", "", false)
	client.SetTimeout(2 * time.Second)
	if got := client.timeoutFor("bots.list"); got != 2*time.Second {
		t.Fatalf("SetTimeout 应影响普通方法: %v", got)
	}
	if got := client.timeoutFor("messages.sendToBot"); got < 90*time.Second {
		t.Fatalf("较短的 SetTimeout 不应压低长耗时方法超时: %v", got)
	}

	longer := 5 * time.Minute
	client.SetTimeout(longer)
	if got := client.timeoutFor("messages.sendToBot"); got != longer {
		t.Fatalf("更大的 SetTimeout 应对长耗时方法生效: %v", got)
	}
}
