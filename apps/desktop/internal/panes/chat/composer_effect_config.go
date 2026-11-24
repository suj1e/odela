package chat

import "github.com/suj1e/odela/apps/desktop/internal/settings"

// SetWorkingEffect selects the composer's working animation. Unknown values
// fall back to the paper plane, matching the settings document.
func (p *Pane) SetWorkingEffect(effect string) {
	if !settings.ValidWorkingEffect(effect) {
		effect = settings.WorkingEffectPaperPlane
	}
	p.mu.Lock()
	changed := p.workingEffect != effect
	p.workingEffect = effect
	p.mu.Unlock()
	if changed {
		p.requestFrame()
	}
}

func (p *Pane) workingEffectValue() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if settings.ValidWorkingEffect(p.workingEffect) {
		return p.workingEffect
	}
	return settings.WorkingEffectPaperPlane
}

// SetReducedMotion mirrors the Appearance → Reduce Motion switch for the
// composer's effects. The platform preference still wins.
func (p *Pane) SetReducedMotion(on bool) {
	p.mu.Lock()
	changed := p.reducedMotion != on
	p.reducedMotion = on
	p.mu.Unlock()
	if changed {
		p.requestFrame()
	}
}

func (p *Pane) reducedMotionEnabled() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.reducedMotion
}
