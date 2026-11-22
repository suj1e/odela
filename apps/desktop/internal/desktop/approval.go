package desktop

import "github.com/suj1e/odela/apps/desktop/internal/i18n"

// OMP approval modes, mapped directly to its --approval-mode flag.
var ompApprovalModes = []struct {
	label string
	value string
}{
	{"每次询问（只读自动）", "always-ask"},
	{"每次询问（记住已允许的文件和目录）", "always-ask-cached"},
	{"自动批准读取和工作区写入", "write"},
	{"完全访问（YOLO，全部自动批准）", "yolo"},
}

func defaultApproval(harness string) string {
	if harness == "pi" {
		return ""
	}
	return "always-ask"
}

func approvalOptions(harness string) ([]string, []string) {
	if harness == "pi" {
		return []string{i18n.L("Pi 没有内置审批，工具按 Pi 自身权限运行")}, []string{""}
	}
	labels := make([]string, len(ompApprovalModes))
	values := make([]string, len(ompApprovalModes))
	for i, mode := range ompApprovalModes {
		labels[i] = i18n.L(mode.label)
		values[i] = mode.value
	}
	return labels, values
}

func approvalLabel(harness, value string) string {
	labels, values := approvalOptions(harness)
	for i, candidate := range values {
		if candidate == value {
			return labels[i]
		}
	}
	if len(labels) > 0 {
		return labels[0]
	}
	return ""
}

func approvalDetail(harness string) string {
	if harness == "pi" {
		return i18n.L("Pi 不自带权限系统；工具按启动 Pi 的用户权限运行。")
	}
	return i18n.L("always-ask：只读自动；always-ask-cached：可记住文件和目录；write：读取与工作区写入自动；yolo：全部自动。")
}
