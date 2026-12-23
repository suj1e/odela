package rpc

import (
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/model"
)

type request struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
}

type response struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *errorObject    `json:"error,omitempty"`
}

type errorObject struct {
	Code    int       `json:"code"`
	Message string    `json:"message"`
	Data    errorData `json:"data"`
}

type errorData struct {
	Kind string `json:"kind"`
}

func newErrorObject(err *model.Error) *errorObject {
	return &errorObject{
		Code:    err.Code,
		Message: err.Message,
		Data:    errorData{Kind: err.Kind},
	}
}

func nullID() json.RawMessage {
	return json.RawMessage("null")
}

func validRequestID(raw json.RawMessage) bool {
	if len(raw) == 0 {
		return false
	}
	var value any
	if err := json.Unmarshal(raw, &value); err != nil {
		return false
	}
	switch value.(type) {
	case string, float64:
		return true
	default:
		return false
	}
}

func decodeParams(raw json.RawMessage, dst any) *model.Error {
	if len(raw) == 0 || string(raw) == "null" {
		raw = json.RawMessage("{}")
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		return model.NewError(model.CodeInvalidParams, model.KindInvalidParams, "invalid params: "+err.Error())
	}
	return nil
}
