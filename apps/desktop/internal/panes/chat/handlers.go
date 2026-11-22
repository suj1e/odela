package chat

// SetFileHandler installs the callback used by file tool cards.
func (p *Pane) SetFileHandler(fn func(string)) {
	p.mu.Lock()
	p.onOpenFile = fn
	p.mu.Unlock()
}

// SetActivityHandler installs the callback used when tool activity changes.
func (p *Pane) SetActivityHandler(fn func()) {
	p.mu.Lock()
	p.onActivity = fn
	p.mu.Unlock()
}

// SetBrowserHandler installs the callback used by browser tool cards.
func (p *Pane) SetBrowserHandler(fn func(string)) {
	p.mu.Lock()
	p.onOpenURL = fn
	p.mu.Unlock()
}

// SetApprovalHandler installs the callback for a successfully changed
// per-session approval mode.
func (p *Pane) SetApprovalHandler(fn func(string)) {
	p.mu.Lock()
	p.onApproval = fn
	p.mu.Unlock()
}

func (p *Pane) notifyActivity() {
	p.mu.Lock()
	fn := p.onActivity
	p.mu.Unlock()
	if fn != nil {
		fn()
	}
}

func (p *Pane) notifyApproval(mode string) {
	p.mu.Lock()
	fn := p.onApproval
	p.mu.Unlock()
	if fn != nil {
		fn(mode)
	}
}
