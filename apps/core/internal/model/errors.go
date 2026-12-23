package model

import "errors"

// Protocol error codes and stable kinds. Kept in sync with contracts/jsonrpc.md.
const (
	CodeParseError                = -32700
	CodeInvalidRequest            = -32600
	CodeMethodNotFound            = -32601
	CodeInvalidParams             = -32602
	CodeInternalError             = -32603
	CodeBotNotFound               = -32001
	CodeMessageNotFound           = -32002
	CodeInvalidBotName            = -32003
	CodeInvalidColor              = -32004
	CodeNotAQuestion              = -32005
	CodeQuestionAnswered          = -32006
	CodeHCFailed                  = -32007
	CodeAttachmentNotFound        = -32010
	CodeUnsupportedAttachmentType = -32011
	CodeAttachmentTooLarge        = -32012
	CodeTooManyAttachments        = -32013
	CodeAttachmentInUse           = -32014
	CodeAttachmentInvalid         = -32015

	KindParseError                = "parse_error"
	KindInvalidRequest            = "invalid_request"
	KindMethodNotFound            = "method_not_found"
	KindInvalidParams             = "invalid_params"
	KindInternalError             = "internal_error"
	KindBotNotFound               = "bot_not_found"
	KindMessageNotFound           = "message_not_found"
	KindInvalidBotName            = "invalid_bot_name"
	KindInvalidColor              = "invalid_color"
	KindNotAQuestion              = "not_a_question"
	KindQuestionAnswered          = "question_answered"
	KindHCFailed                  = "hc_failed"
	KindAttachmentNotFound        = "attachment_not_found"
	KindUnsupportedAttachmentType = "unsupported_attachment_type"
	KindAttachmentTooLarge        = "attachment_too_large"
	KindTooManyAttachments        = "too_many_attachments"
	KindAttachmentInUse           = "attachment_in_use"
	KindAttachmentInvalid         = "attachment_invalid"
)

// Error is an application error carrying a contract code and stable kind.
type Error struct {
	Code    int
	Kind    string
	Message string
}

func (e *Error) Error() string { return e.Message }

// NewError builds a contract error with an explicit code and kind.
func NewError(code int, kind, message string) *Error {
	return &Error{Code: code, Kind: kind, Message: message}
}

// AsError extracts a contract error from err, if any.
func AsError(err error) (*Error, bool) {
	var appErr *Error
	if errors.As(err, &appErr) {
		return appErr, true
	}
	return nil, false
}
