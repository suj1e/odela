package chat

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func btwStatusLabel(status protocol.BtwRecordStatus) string {
	switch status {
	case protocol.BtwStatusRunning:
		return i18n.T("进行中", "Running")
	case protocol.BtwStatusComplete:
		return i18n.T("完成", "Complete")
	case protocol.BtwStatusError:
		return i18n.T("失败", "Error")
	case protocol.BtwStatusCancelled:
		return i18n.T("已取消", "Cancelled")
	case protocol.BtwStatusInterrupted:
		return i18n.T("已中断", "Interrupted")
	default:
		return ""
	}
}

func btwStatusColor(status protocol.BtwRecordStatus) ui.Color {
	switch status {
	case protocol.BtwStatusComplete:
		return colSuccess
	case protocol.BtwStatusError:
		return colDanger
	case protocol.BtwStatusCancelled, protocol.BtwStatusInterrupted:
		return colTertiary
	default:
		return colWarning
	}
}

func btwSelectedRecord(records []protocol.BtwRecord, selectedID string) (protocol.BtwRecord, bool) {
	if selectedID != "" {
		for i := range records {
			if records[i].Id == selectedID {
				return records[i], true
			}
		}
	}
	if len(records) == 0 {
		return protocol.BtwRecord{}, false
	}
	latest := records[0]
	for _, record := range records[1:] {
		if record.UpdatedAt.After(latest.UpdatedAt) {
			latest = record
		}
	}
	return latest, true
}

func btwRecordText(record protocol.BtwRecord, live string) string {
	text := strings.TrimSpace(record.Answer)
	if record.Status == protocol.BtwStatusRunning {
		if streamed := strings.TrimSpace(live); len(streamed) > len(text) {
			text = streamed
		}
	}
	if text == "" {
		text = strings.TrimSpace(live)
	}
	return text
}
