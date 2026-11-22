package chat

import (
	"strconv"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) ensureFormLocked(req protocol.UiRequest) {
	if req.Method != protocol.UiMethodForm || req.Fields == nil {
		return
	}
	if p.uiFormText == nil {
		p.uiFormText = make(map[string]map[string]*string)
	}
	if p.uiFormCheck == nil {
		p.uiFormCheck = make(map[string]*bool)
	}
	if _, ok := p.uiFormText[req.Id]; ok {
		return
	}
	texts := make(map[string]*string)
	checks := make(map[string]*bool)
	for _, field := range *req.Fields {
		switch field.Type {
		case protocol.UiFormFieldTypeHidden, protocol.UiFormFieldTypeText, protocol.UiFormFieldTypeTextarea:
			value := ""
			if field.Value != nil {
				value = *field.Value
			}
			texts[field.Name] = &value
		case protocol.UiFormFieldTypeSelect:
			value := selectedOptionLabel(field)
			texts[field.Name] = &value
			if field.Multiple != nil && *field.Multiple {
				p.ensureChecks(field, req.Id, checks)
			}
		case protocol.UiFormFieldTypeRadio:
			value := selectedOptionValue(field)
			texts[field.Name] = &value
			p.ensureChecks(field, req.Id, checks)
		case protocol.UiFormFieldTypeCheckbox:
			p.ensureChecks(field, req.Id, checks)
		}
	}
	p.uiFormText[req.Id] = texts
	for key, value := range checks {
		p.uiFormCheck[key] = value
	}
}

func (p *Pane) ensureChecks(field protocol.UiFormField, requestID string, checks map[string]*bool) {
	if field.Options == nil {
		return
	}
	for _, option := range *field.Options {
		checked := option.Checked != nil && *option.Checked
		checks[formCheckKey(requestID, field.Name, option.Value)] = &checked
	}
}

func selectedOptionLabel(field protocol.UiFormField) string {
	if field.Options == nil {
		return ""
	}
	for _, option := range *field.Options {
		if option.Checked != nil && *option.Checked {
			return option.Label
		}
	}
	return ""
}

func selectedOptionValue(field protocol.UiFormField) string {
	if field.Options == nil {
		return ""
	}
	for _, option := range *field.Options {
		if option.Checked != nil && *option.Checked {
			return option.Value
		}
	}
	return ""
}

func formCheckKey(requestID, name, value string) string {
	return requestID + "\x00" + name + "\x00" + value
}

func (p *Pane) formText(requestID, name string) *string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.uiFormText[requestID] == nil {
		p.uiFormText[requestID] = make(map[string]*string)
	}
	value := p.uiFormText[requestID][name]
	if value == nil {
		empty := ""
		p.uiFormText[requestID][name] = &empty
		return &empty
	}
	return value
}

func (p *Pane) formCheck(requestID, name, value string) *bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.uiFormCheck == nil {
		p.uiFormCheck = make(map[string]*bool)
	}
	key := formCheckKey(requestID, name, value)
	if p.uiFormCheck[key] == nil {
		checked := false
		p.uiFormCheck[key] = &checked
	}
	return p.uiFormCheck[key]
}

func (p *Pane) formControls(c *ui.Context, req protocol.UiRequest) {
	if req.Fields == nil || len(*req.Fields) == 0 {
		ui.Text(c, i18n.L("表单没有可填写字段")).FontSize(11).TextColor(colDanger)
		return
	}
	for _, field := range *req.Fields {
		if disabled(field) {
			continue
		}
		p.formField(c, req, field)
	}
	p.mu.Lock()
	errText := p.uiFormError[req.Id]
	p.mu.Unlock()
	if errText != "" {
		ui.Text(c, errText).FontSize(10.5).TextColor(colDanger).FillWidth()
	}
	ui.Row(c).FillWidth().Gap(6).Children(func() {
		if ui.Button(c, i18n.L("提交")).FontSize(11).Clicked() {
			p.submitForm(req)
		}
	})
}

func (p *Pane) formField(c *ui.Context, req protocol.UiRequest, field protocol.UiFormField) {
	switch field.Type {
	case protocol.UiFormFieldTypeHidden:
		return
	case protocol.UiFormFieldTypeText, protocol.UiFormFieldTypeTextarea:
		p.formLabel(c, field)
		value := p.formText(req.Id, field.Name)
		if field.Type == protocol.UiFormFieldTypeTextarea {
			height := float32(68)
			if field.Rows != nil && *field.Rows > 1 {
				height = float32(min(*field.Rows, 8)) * 20
			}
			area := ui.TextArea(c, value).Height(height).FillWidth().FontSize(12).Label(field.Name)
			if field.Placeholder != nil {
				area.Placeholder(*field.Placeholder)
			}
			return
		}
		input := ui.TextInput(c, value).FillWidth().FontSize(12).Label(field.Name)
		if field.Placeholder != nil {
			input.Placeholder(*field.Placeholder)
		}
	case protocol.UiFormFieldTypeSelect:
		p.formLabel(c, field)
		if field.Multiple != nil && *field.Multiple {
			p.formCheckboxOptions(c, req, field)
			return
		}
		p.formSelect(c, req, field)
	case protocol.UiFormFieldTypeRadio:
		p.formLabel(c, field)
		selected := p.formText(req.Id, field.Name)
		if field.Options != nil {
			for _, option := range *field.Options {
				if option.Disabled != nil && *option.Disabled {
					continue
				}
				ui.Radio(c, selected, option.Value, option.Label).FontSize(11.5)
			}
		}
	case protocol.UiFormFieldTypeCheckbox:
		if field.Options != nil && len(*field.Options) > 1 {
			p.formLabel(c, field)
		}
		p.formCheckboxOptions(c, req, field)
	}
}

func (p *Pane) formLabel(c *ui.Context, field protocol.UiFormField) {
	label := field.Label
	if label == "" {
		label = field.Name
	}
	if required(field) {
		label += " *"
	}
	ui.Text(c, label).FontSize(11.5).Bold().TextColor(colText).FillWidth()
}

func (p *Pane) formSelect(c *ui.Context, req protocol.UiRequest, field protocol.UiFormField) {
	if field.Options == nil || len(*field.Options) == 0 {
		ui.TextInput(c, p.formText(req.Id, field.Name)).FillWidth().FontSize(12).Label(field.Name)
		return
	}
	labels := make([]string, 0, len(*field.Options))
	for _, option := range *field.Options {
		labels = append(labels, option.Label)
	}
	ui.Select(c, p.formText(req.Id, field.Name), labels).FillWidth().FontSize(12).Label(field.Name)
}

func (p *Pane) formCheckboxOptions(c *ui.Context, req protocol.UiRequest, field protocol.UiFormField) {
	if field.Options == nil {
		return
	}
	for _, option := range *field.Options {
		if option.Disabled != nil && *option.Disabled {
			continue
		}
		checked := p.formCheck(req.Id, field.Name, option.Value)
		ui.Checkbox(c, checked, option.Label).FontSize(11.5)
	}
}

func (p *Pane) submitForm(req protocol.UiRequest) {
	data, errText := p.formData(req)
	if errText != "" {
		p.mu.Lock()
		p.uiFormError[req.Id] = errText
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer4(protocol.UiAnswer4{Data: data}); err != nil {
		return
	}
	p.sendResponse(req, protocol.UiResponseActionSubmit, &answer)
}

func (p *Pane) formData(req protocol.UiRequest) (map[string]interface{}, string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	data := make(map[string]interface{})
	if req.Fields == nil {
		return data, ""
	}
	for _, field := range *req.Fields {
		if disabled(field) {
			continue
		}
		switch field.Type {
		case protocol.UiFormFieldTypeHidden:
			value := ""
			if field.Value != nil {
				value = *field.Value
			}
			data[field.Name] = value
		case protocol.UiFormFieldTypeText, protocol.UiFormFieldTypeTextarea:
			value := formString(p.uiFormText, req.Id, field.Name)
			if required(field) && strings.TrimSpace(value) == "" {
				return nil, i18n.L("请填写：") + formName(field)
			}
			if field.InputType != nil && (*field.InputType == "number" || *field.InputType == "range") {
				if value == "" {
					data[field.Name] = value
					continue
				}
				number, err := strconv.ParseFloat(value, 64)
				if err != nil {
					return nil, i18n.L("请输入数字：") + formName(field)
				}
				data[field.Name] = number
				continue
			}
			data[field.Name] = value
		case protocol.UiFormFieldTypeSelect:
			if field.Multiple != nil && *field.Multiple {
				values := checkedValues(p.uiFormCheck, req.Id, field)
				if required(field) && len(values) == 0 {
					return nil, i18n.L("请选择：") + formName(field)
				}
				data[field.Name] = values
				continue
			}
			label := formString(p.uiFormText, req.Id, field.Name)
			value := optionValue(field, label)
			if required(field) && value == "" {
				return nil, i18n.L("请选择：") + formName(field)
			}
			if value != "" {
				data[field.Name] = value
			} else {
				data[field.Name] = ""
			}
		case protocol.UiFormFieldTypeRadio:
			value := formString(p.uiFormText, req.Id, field.Name)
			if required(field) && value == "" {
				return nil, i18n.L("请选择：") + formName(field)
			}
			if value != "" {
				data[field.Name] = value
			} else {
				data[field.Name] = ""
			}
		case protocol.UiFormFieldTypeCheckbox:
			values := checkedValues(p.uiFormCheck, req.Id, field)
			if required(field) && len(values) == 0 {
				return nil, i18n.L("请选择：") + formName(field)
			}
			if field.Options != nil && len(*field.Options) == 1 {
				if len(values) == 1 {
					data[field.Name] = values[0]
				}
				continue
			}
			data[field.Name] = values
		}
	}
	return data, ""
}

func checkedValues(checks map[string]*bool, requestID string, field protocol.UiFormField) []string {
	values := make([]string, 0)
	if field.Options == nil {
		return values
	}
	for _, option := range *field.Options {
		if option.Disabled != nil && *option.Disabled {
			continue
		}
		checked := checks[formCheckKey(requestID, field.Name, option.Value)]
		if checked != nil && *checked {
			values = append(values, option.Value)
		}
	}
	return values
}

func formString(texts map[string]map[string]*string, requestID, name string) string {
	if texts[requestID] == nil || texts[requestID][name] == nil {
		return ""
	}
	return *texts[requestID][name]
}

func optionValue(field protocol.UiFormField, label string) string {
	if field.Options == nil {
		return label
	}
	for _, option := range *field.Options {
		if option.Label == label || option.Value == label {
			return option.Value
		}
	}
	return ""
}

func required(field protocol.UiFormField) bool {
	return field.Required != nil && *field.Required
}

func disabled(field protocol.UiFormField) bool {
	return field.Disabled != nil && *field.Disabled
}

func formName(field protocol.UiFormField) string {
	if field.Label != "" {
		return field.Label
	}
	return field.Name
}

// min is a tiny formatting helper that keeps the textarea growth readable.
func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
