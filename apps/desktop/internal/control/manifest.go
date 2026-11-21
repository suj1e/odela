package control

import (
	"encoding/json"
	"net/url"
	"strconv"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Manifest builds the skills manifest for a running (or not) app.
func Manifest(version string, running bool) protocol.SkillsManifest {
	if version == "" {
		version = Version
	}
	commands := make([]protocol.SkillsCommand, 0, len(commandSpecs))
	for _, spec := range commandSpecs {
		args := make([]protocol.SkillsArg, 0, len(spec.Args))
		for _, arg := range spec.Args {
			args = append(args, protocol.SkillsArg{
				Name:        arg.Name,
				Type:        arg.Type,
				Required:    arg.Required,
				Description: arg.Description,
			})
		}
		commands = append(commands, protocol.SkillsCommand{
			Name:       spec.Name,
			Summary:    spec.Summary,
			Category:   spec.Category,
			Permission: spec.Permission,
			Args:       args,
		})
	}
	return protocol.SkillsManifest{
		SchemaVersion: protocol.SkillsSchemaVersionV1,
		AppVersion:    version,
		Running:       running,
		Commands:      commands,
	}
}

// ValidateArgs checks a decoded argument map against a command spec. Extra
// keys are ignored: the contract keeps args extensible. It returns nil when
// every required argument is present and well typed.
func ValidateArgs(spec CommandSpec, args map[string]any) *Error {
	for _, arg := range spec.Args {
		value, present := args[arg.Name]
		if !present || value == nil {
			if arg.Required {
				return NewError(protocol.ControlErrorInvalidArgument, "missing required argument %q", arg.Name)
			}
			continue
		}
		if err := validateValue(arg, value); err != nil {
			return err
		}
	}

	switch spec.Name {
	case protocol.CommandPaneOpen, protocol.CommandPaneClose, protocol.CommandPaneFocus:
		if name, ok := args["name"].(string); ok {
			if !protocol.PaneKind(name).Valid() {
				return NewError(protocol.ControlErrorInvalidArgument, "invalid pane name %q: want chat, browser, files or terminal", name)
			}
		}
	case protocol.CommandBrowserOpen, protocol.CommandBrowserNavigate:
		if raw, ok := args["url"].(string); ok {
			if err := validateURL(raw); err != nil {
				return err
			}
		}
	case protocol.CommandBrowserTabsNew:
		if raw, ok := args["url"].(string); ok && raw != "" {
			if err := validateURL(raw); err != nil {
				return err
			}
		}
	case protocol.CommandBrowserContent:
		_, hasFile := nonEmptyString(args["file"])
		stdin, hasStdin := args["stdin"].(bool)
		stdin = stdin && hasStdin
		if hasFile == stdin {
			return NewError(protocol.ControlErrorInvalidArgument, "browser content needs exactly one of --file or --stdin")
		}
	}
	return nil
}

func validateValue(arg Arg, value any) *Error {
	switch arg.Type {
	case protocol.SkillsArgTypeString, protocol.SkillsArgTypePath:
		s, ok := value.(string)
		if !ok {
			return NewError(protocol.ControlErrorInvalidArgument, "argument %q must be a string", arg.Name)
		}
		if arg.Required && s == "" {
			return NewError(protocol.ControlErrorInvalidArgument, "argument %q must not be empty", arg.Name)
		}
	case protocol.SkillsArgTypeInteger:
		if _, ok := integerValue(value); !ok {
			return NewError(protocol.ControlErrorInvalidArgument, "argument %q must be an integer", arg.Name)
		}
	case protocol.SkillsArgTypeBoolean:
		if _, ok := value.(bool); !ok {
			return NewError(protocol.ControlErrorInvalidArgument, "argument %q must be a boolean", arg.Name)
		}
	default:
		return NewError(protocol.ControlErrorInvalidArgument, "argument %q has unknown type %q", arg.Name, arg.Type)
	}
	return nil
}

func integerValue(value any) (int64, bool) {
	switch v := value.(type) {
	case int:
		return int64(v), true
	case int8:
		return int64(v), true
	case int16:
		return int64(v), true
	case int32:
		return int64(v), true
	case int64:
		return v, true
	case uint:
		return int64(v), true
	case uint8:
		return int64(v), true
	case uint16:
		return int64(v), true
	case uint32:
		return int64(v), true
	case uint64:
		if v > uint64(^uint64(0)>>1) {
			return 0, false
		}
		return int64(v), true
	case float32:
		return integralFloat(float64(v))
	case float64:
		return integralFloat(v)
	case json.Number:
		n, err := v.Int64()
		return n, err == nil
	case string:
		n, err := strconv.ParseInt(v, 10, 64)
		return n, err == nil
	default:
		return 0, false
	}
}

func integralFloat(f float64) (int64, bool) {
	if f != float64(int64(f)) {
		return 0, false
	}
	return int64(f), true
}

func nonEmptyString(value any) (string, bool) {
	s, ok := value.(string)
	return s, ok && s != ""
}

func validateURL(raw string) *Error {
	u, err := url.Parse(raw)
	if err != nil || !u.IsAbs() || u.Host == "" {
		return NewError(protocol.ControlErrorInvalidArgument, "invalid URL %q", raw)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return NewError(protocol.ControlErrorInvalidArgument, "unsupported URL scheme %q: only http and https are allowed", u.Scheme)
	}
	return nil
}

// ValidateCommand validates a decoded request envelope before dispatch.
func ValidateCommand(req protocol.ControlRequest) *Error {
	if req.Id == "" {
		return NewError(protocol.ControlErrorInvalidArgument, "request id must not be empty")
	}
	if req.ProtocolVersion != protocol.ControlV1 {
		return NewError(protocol.ControlErrorInvalidArgument, "unsupported protocol version %q", req.ProtocolVersion)
	}
	spec, ok := LookupCommand(req.Command)
	if !ok {
		return NewError(protocol.ControlErrorInvalidArgument, "unknown command %q", req.Command)
	}
	if req.Args == nil {
		req.Args = map[string]any{}
	}
	return ValidateArgs(spec, req.Args)
}
