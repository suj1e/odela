package omp

import (
	"fmt"
	"strconv"
	"strings"

	"golang.org/x/net/html"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// formDocument is the normalized subset of one agent-written HTML form. The
// renderer owns layout; core only carries controls and readable context.
type formDocument struct {
	fields  []protocol.UiFormField
	message string
}

// parseFormHTML reduces an OMP form to workspace form fields. HTML that a
// native client cannot render is ignored, while all standard named controls
// survive as text, choice, or hidden fields.
func parseFormHTML(raw string) (formDocument, error) {
	doc, err := html.Parse(strings.NewReader(raw))
	if err != nil {
		return formDocument{}, fmt.Errorf("parse form: %w", err)
	}
	root := findElement(doc, "form")
	if root == nil {
		root = doc
	}
	labels := make(map[string]*html.Node)
	collectLabelTargets(root, labels)
	var form formDocument
	seen := make(map[string]bool)
	groups := make(map[string]int)
	var controls []*html.Node
	collectControls(root, &controls)
	for _, control := range controls {
		field, key, ok := parseControl(control, labels)
		if !ok || field.Name == "" {
			continue
		}
		if key != "" {
			if index, exists := groups[key]; exists {
				appendChoice(&form.fields[index], field)
				continue
			}
			groups[key] = len(form.fields)
		}
		if seen[field.Name] {
			continue
		}
		seen[field.Name] = true
		form.fields = append(form.fields, field)
	}
	form.message = formContext(root)
	if len(form.fields) == 0 {
		return form, fmt.Errorf("form has no supported fields")
	}
	return form, nil
}

// parseControl maps one input/select/textarea. The key identifies radio and
// checkbox controls that share one field.
func parseControl(n *html.Node, labels map[string]*html.Node) (protocol.UiFormField, string, bool) {
	name := attr(n, "name")
	if name == "" {
		return protocol.UiFormField{}, "", false
	}
	label := controlLabel(n, labels, name)
	switch n.Data {
	case "select":
		return parseSelect(n, name, label)
	case "textarea":
		return parseTextarea(n, name, label)
	case "input":
		inputType := strings.ToLower(attr(n, "type"))
		if inputType == "" {
			inputType = "text"
		}
		if inputType == "hidden" {
			value := attr(n, "value")
			return protocol.UiFormField{Name: name, Label: label, Type: protocol.UiFormFieldTypeHidden, Value: &value}, "", true
		}
		if inputType == "radio" || inputType == "checkbox" {
			return parseChoice(n, name, label, inputType)
		}
		if inputType == "submit" || inputType == "reset" || inputType == "button" || inputType == "image" || inputType == "file" {
			return protocol.UiFormField{}, "", false
		}
		return parseTextInput(n, name, label, inputType)
	default:
		return protocol.UiFormField{}, "", false
	}
}

func parseTextInput(n *html.Node, name, label, inputType string) (protocol.UiFormField, string, bool) {
	value := attr(n, "value")
	field := protocol.UiFormField{
		Name:      name,
		Label:     label,
		Type:      protocol.UiFormFieldTypeText,
		InputType: &inputType,
		Value:     &value,
	}
	addTextConstraints(n, &field)
	return field, "", true
}

func parseTextarea(n *html.Node, name, label string) (protocol.UiFormField, string, bool) {
	value := strings.TrimPrefix(nodeText(n), "\n")
	field := protocol.UiFormField{
		Name:  name,
		Label: label,
		Type:  protocol.UiFormFieldTypeTextarea,
		Value: &value,
	}
	addTextConstraints(n, &field)
	if rows, ok := intAttr(n, "rows"); ok && rows > 0 {
		field.Rows = &rows
	}
	return field, "", true
}

func parseSelect(n *html.Node, name, label string) (protocol.UiFormField, string, bool) {
	field := protocol.UiFormField{Name: name, Label: label, Type: protocol.UiFormFieldTypeSelect}
	if hasAttr(n, "multiple") {
		multiple := true
		field.Multiple = &multiple
	}
	if hasAttr(n, "required") {
		required := true
		field.Required = &required
	}
	if hasAttr(n, "disabled") {
		disabled := true
		field.Disabled = &disabled
	}
	var options []protocol.UiFormOption
	firstEnabled := -1
	walk(n, func(child *html.Node) {
		if child.Type != html.ElementNode || child.Data != "option" {
			return
		}
		value := attr(child, "value")
		labelText := strings.TrimSpace(nodeText(child))
		if labelText == "" {
			labelText = value
		}
		if value == "" {
			value = labelText
		}
		option := protocol.UiFormOption{Value: value, Label: labelText}
		if hasAttr(child, "selected") {
			checked := true
			option.Checked = &checked
		}
		if hasAttr(child, "disabled") {
			disabled := true
			option.Disabled = &disabled
		}
		if firstEnabled < 0 && option.Disabled == nil {
			firstEnabled = len(options)
		}
		options = append(options, option)
	})
	if len(options) == 0 {
		return protocol.UiFormField{}, "", false
	}
	if field.Multiple == nil && !hasChecked(options) && firstEnabled >= 0 {
		checked := true
		options[firstEnabled].Checked = &checked
	}
	field.Options = &options
	return field, "", true
}

func parseChoice(n *html.Node, name, label, inputType string) (protocol.UiFormField, string, bool) {
	value := attr(n, "value")
	if value == "" {
		value = "on"
	}
	if label == "" || label == humanize(name) {
		label = value
	}
	option := protocol.UiFormOption{Value: value, Label: label}
	if hasAttr(n, "checked") {
		checked := true
		option.Checked = &checked
	}
	if hasAttr(n, "disabled") {
		disabled := true
		option.Disabled = &disabled
	}
	fieldType := protocol.UiFormFieldTypeRadio
	if inputType == "checkbox" {
		fieldType = protocol.UiFormFieldTypeCheckbox
	}
	field := protocol.UiFormField{Name: name, Type: fieldType, Options: &[]protocol.UiFormOption{option}}
	if inputType == "checkbox" {
		multiple := true
		field.Multiple = &multiple
	}
	if hasAttr(n, "required") {
		required := true
		field.Required = &required
	}
	return field, inputType + "\x00" + name, true
}

func appendChoice(field *protocol.UiFormField, option protocol.UiFormField) {
	if field.Options == nil || option.Options == nil || len(*option.Options) == 0 {
		return
	}
	value := (*option.Options)[0]
	*field.Options = append(*field.Options, value)
}

func addTextConstraints(n *html.Node, field *protocol.UiFormField) {
	if hasAttr(n, "required") {
		required := true
		field.Required = &required
	}
	if hasAttr(n, "disabled") {
		disabled := true
		field.Disabled = &disabled
	}
	if placeholder := attr(n, "placeholder"); placeholder != "" {
		field.Placeholder = &placeholder
	}
	if value, ok := floatAttr(n, "min"); ok {
		field.Min = &value
	}
	if value, ok := floatAttr(n, "max"); ok {
		field.Max = &value
	}
	if value, ok := intAttr(n, "minlength"); ok {
		field.MinLength = &value
	}
	if value, ok := intAttr(n, "maxlength"); ok {
		field.MaxLength = &value
	}
	if pattern := attr(n, "pattern"); pattern != "" {
		field.Pattern = &pattern
	}
}

func collectControls(n *html.Node, out *[]*html.Node) {
	if n.Type == html.ElementNode && (n.Data == "input" || n.Data == "select" || n.Data == "textarea") {
		*out = append(*out, n)
		return
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		collectControls(child, out)
	}
}

func collectLabelTargets(n *html.Node, labels map[string]*html.Node) {
	if n.Type == html.ElementNode && n.Data == "label" {
		if target := attr(n, "for"); target != "" {
			if _, exists := labels[target]; !exists {
				labels[target] = n
			}
		}
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		collectLabelTargets(child, labels)
	}
}

func controlLabel(n *html.Node, labels map[string]*html.Node, name string) string {
	if label := labels[attr(n, "id")]; label != nil {
		if text := cleanText(nodeTextOutsideControls(label)); text != "" {
			return text
		}
	}
	for parent := n.Parent; parent != nil; parent = parent.Parent {
		if parent.Type == html.ElementNode && parent.Data == "label" {
			if text := cleanText(nodeTextOutsideControls(parent)); text != "" {
				return text
			}
		}
	}
	for _, key := range []string{"aria-label", "title", "placeholder"} {
		if text := cleanText(attr(n, key)); text != "" {
			return text
		}
	}
	return humanize(name)
}

func formContext(root *html.Node) string {
	var parts []string
	walk(root, func(n *html.Node) {
		if n.Type != html.ElementNode || !isContextBlock(n.Data) || containsControl(n) {
			return
		}
		if text := cleanText(nodeTextOutsideControls(n)); text != "" {
			if len(parts) == 0 || parts[len(parts)-1] != text {
				parts = append(parts, text)
			}
		}
	})
	return strings.Join(parts, "\n\n")
}

func isContextBlock(tag string) bool {
	switch tag {
	case "p", "h1", "h2", "h3", "h4", "h5", "h6", "legend", "li", "blockquote", "pre", "figcaption", "dd", "dt":
		return true
	default:
		return false
	}
}

func containsControl(n *html.Node) bool {
	found := false
	walk(n, func(child *html.Node) {
		if child.Type == html.ElementNode && (child.Data == "input" || child.Data == "select" || child.Data == "textarea") {
			found = true
		}
	})
	return found
}

func findElement(n *html.Node, tag string) *html.Node {
	if n.Type == html.ElementNode && n.Data == tag {
		return n
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		if found := findElement(child, tag); found != nil {
			return found
		}
	}
	return nil
}

func walk(n *html.Node, fn func(*html.Node)) {
	fn(n)
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		walk(child, fn)
	}
}

func nodeText(n *html.Node) string {
	var b strings.Builder
	walk(n, func(child *html.Node) {
		if child.Type == html.TextNode {
			b.WriteString(child.Data)
		}
	})
	return strings.TrimSpace(b.String())
}

func nodeTextOutsideControls(n *html.Node) string {
	var b strings.Builder
	var visit func(*html.Node)
	visit = func(child *html.Node) {
		if child.Type == html.TextNode {
			b.WriteString(child.Data)
			b.WriteByte(' ')
			return
		}
		if child.Type != html.ElementNode {
			return
		}
		switch child.Data {
		case "input", "select", "textarea", "script", "style", "template":
			return
		case "br", "p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6":
			b.WriteByte('\n')
		}
		for next := child.FirstChild; next != nil; next = next.NextSibling {
			visit(next)
		}
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		visit(child)
	}
	return b.String()
}

func cleanText(value string) string {
	return strings.Join(strings.Fields(value), " ")
}

func hasChecked(options []protocol.UiFormOption) bool {
	for _, option := range options {
		if option.Checked != nil && *option.Checked {
			return true
		}
	}
	return false
}

func humanize(name string) string {
	name = strings.ReplaceAll(name, "_", " ")
	return strings.ReplaceAll(name, "-", " ")
}

func attr(n *html.Node, key string) string {
	for _, attribute := range n.Attr {
		if attribute.Key == key {
			return attribute.Val
		}
	}
	return ""
}

func hasAttr(n *html.Node, key string) bool {
	for _, attribute := range n.Attr {
		if attribute.Key == key {
			return true
		}
	}
	return false
}

func intAttr(n *html.Node, key string) (int, bool) {
	value, err := strconv.Atoi(attr(n, key))
	return value, err == nil
}

func floatAttr(n *html.Node, key string) (float32, bool) {
	value, err := strconv.ParseFloat(attr(n, key), 32)
	return float32(value), err == nil
}
