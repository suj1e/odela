package omp

import (
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestParseFormFields(t *testing.T) {
	document, err := parseFormHTML(`<form>
		<h1>Weather</h1>
		<p>必要信息</p>
		<label>City <input name="city" required placeholder="上海"></label>
		<label>Notes <textarea name="notes" rows="3">hello</textarea></label>
		<label>Unit
			<select name="unit">
				<option value="c" selected>Celsius</option>
				<option value="f">Fahrenheit</option>
			</select>
		</label>
		<label><input type="radio" name="kind" value="now" checked> Now</label>
		<label><input type="radio" name="kind" value="week"> Week</label>
		<label><input type="checkbox" name="days" value="mon" checked> Monday</label>
		<label><input type="checkbox" name="days" value="tue"> Tuesday</label>
		<input type="hidden" name="token" value="secret">
		<button type="submit">Go</button>
	</form>`)
	if err != nil {
		t.Fatal(err)
	}
	if len(document.fields) != 6 {
		t.Fatalf("fields = %d, want 6: %+v", len(document.fields), document.fields)
	}
	if document.message != "Weather\n\n必要信息" {
		t.Fatalf("message = %q", document.message)
	}
	city := document.fields[0]
	if city.Name != "city" || city.Label != "City" || city.Required == nil || !*city.Required || city.Placeholder == nil || *city.Placeholder != "上海" {
		t.Fatalf("city = %+v", city)
	}
	notes := document.fields[1]
	if notes.Type != "textarea" || notes.Value == nil || *notes.Value != "hello" || notes.Rows == nil || *notes.Rows != 3 {
		t.Fatalf("notes = %+v", notes)
	}
	selectField := document.fields[2]
	if selectField.Type != "select" || selectField.Options == nil || !optionChecked(*selectField.Options, "c") {
		t.Fatalf("select = %+v", selectField)
	}
	radio := document.fields[3]
	if radio.Type != "radio" || len(*radio.Options) != 2 || !optionChecked(*radio.Options, "now") {
		t.Fatalf("radio = %+v", radio)
	}
	checkbox := document.fields[4]
	if checkbox.Type != "checkbox" || len(*checkbox.Options) != 2 || !optionChecked(*checkbox.Options, "mon") {
		t.Fatalf("checkbox = %+v", checkbox)
	}
	hidden := document.fields[5]
	if hidden.Type != "hidden" || hidden.Value == nil || *hidden.Value != "secret" {
		t.Fatalf("hidden = %+v", hidden)
	}
}

func optionChecked(options []protocol.UiFormOption, value string) bool {
	for _, option := range options {
		if option.Value == value && option.Checked != nil && *option.Checked {
			return true
		}
	}
	return false
}
