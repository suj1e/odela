package desktop

// chatApproval persists a permission change made from the composer.
func (a *App) chatApproval(mode string) {
	i := a.spaceIndex(a.activeSpace)
	if i < 0 {
		return
	}
	a.spaces[i].ApprovalMode = mode
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
	a.invalidate()
}
