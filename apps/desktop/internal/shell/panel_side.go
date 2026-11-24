package shell

type panelSide uint8

const (
	panelRight panelSide = iota
	panelLeft
	panelTop
	panelBottom
)

type panelState struct {
	open    bool
	active  string
	percent float32
}

func (s panelSide) String() string {
	switch s {
	case panelLeft:
		return "left"
	case panelTop:
		return "top"
	case panelBottom:
		return "bottom"
	default:
		return "right"
	}
}

func defaultPanelPercent(side panelSide) float32 {
	switch side {
	case panelLeft:
		return 28
	case panelTop:
		return 28
	case panelBottom:
		return 32
	default:
		return 55
	}
}
