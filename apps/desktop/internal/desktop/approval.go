package desktop

// defaultApproval is the mode a new session starts with. The composer's
// permission picker changes it at runtime.
func defaultApproval(harness string) string {
	if harness == "pi" {
		return ""
	}
	return "always-ask"
}
