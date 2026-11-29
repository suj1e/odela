package pi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// previewRunes bounds the preview text carried per entry. The workspace entry
// text is a display preview, not a transcript, so a long message must not make
// a tree response grow without bound.
const previewRunes = 500

var _ harness.SessionTreeReader = (*Process)(nil)

// treeResult is the answer to one tracked session tree command. Exactly one
// field is meaningful: tree for reads, err for failures and cancelled forks.
type treeResult struct {
	tree protocol.SessionTree
	err  error
}

// wireEntry is the subset of one Pi session entry the workspace needs. Pi
// entry types differ by payload, so every type-specific field is optional.
type wireEntry struct {
	Type                 string          `json:"type"`
	Id                   string          `json:"id"`
	ParentId             *string         `json:"parentId"`
	Timestamp            string          `json:"timestamp"`
	CustomType           string          `json:"customType"`
	TargetId             string          `json:"targetId"`
	Label                string          `json:"label"`
	Message              json.RawMessage `json:"message"`
	Content              json.RawMessage `json:"content"`
	Summary              string          `json:"summary"`
	Reason               string          `json:"reason"`
	Action               string          `json:"action"`
	Method               string          `json:"method"`
	FirstKeptEntryId     string          `json:"firstKeptEntryId"`
	TokensBefore         int             `json:"tokensBefore"`
	TokensAfter          int             `json:"tokensAfter"`
	EstimatedTokensAfter int             `json:"estimatedTokensAfter"`
	Warning              string          `json:"warning"`
}

// wireTreeNode is one node of get_tree's nested tree.
type wireTreeNode struct {
	Entry    wireEntry      `json:"entry"`
	Children []wireTreeNode `json:"children"`
	Label    *string        `json:"label"`
}

type outGetEntries struct {
	Type  string  `json:"type"`
	Id    string  `json:"id"`
	Since *string `json:"since,omitempty"`
}

type outGetTree struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outFork struct {
	Type    string `json:"type"`
	Id      string `json:"id"`
	EntryId string `json:"entryId,omitempty"`
}

// SessionEntries lists Pi entries in append order, optionally after a cursor.
// The response also carries leafId so a partial refresh can detect a moved
// active branch.
func (p *Process) SessionEntries(ctx context.Context, since string) (protocol.SessionTree, error) {
	id := p.newTreeID("entries")
	out := outGetEntries{Type: "get_entries", Id: id}
	if since != "" {
		out.Since = &since
	}
	return p.awaitTree(ctx, id, out, func(raw json.RawMessage) (protocol.SessionTree, error) {
		return decodeEntries(raw)
	})
}

// SessionTree reads the whole session tree.
func (p *Process) SessionTree(ctx context.Context) (protocol.SessionTree, error) {
	id := p.newTreeID("tree")
	return p.awaitTree(ctx, id, outGetTree{Type: "get_tree", Id: id}, func(raw json.RawMessage) (protocol.SessionTree, error) {
		return decodeTree(raw)
	})
}

// SessionFork forks from entryID, or clones the current branch when entryID is
// empty. Pi answers with success even when an extension cancels the operation;
// a cancelled fork is reported as an error so callers do not believe the
// session moved.
func (p *Process) SessionFork(ctx context.Context, entryID string) error {
	id := p.newTreeID("fork")
	frame := interface{}(outFork{Type: "clone", Id: id})
	if entryID != "" {
		frame = outFork{Type: "fork", Id: id, EntryId: entryID}
	}
	_, err := p.awaitTree(ctx, id, frame, func(raw json.RawMessage) (protocol.SessionTree, error) {
		var data struct {
			Cancelled bool `json:"cancelled"`
		}
		if len(raw) > 0 {
			if err := json.Unmarshal(raw, &data); err != nil {
				return protocol.SessionTree{}, fmt.Errorf("pi: decode fork response: %w", err)
			}
		}
		if data.Cancelled {
			return protocol.SessionTree{}, fmt.Errorf("pi: session fork cancelled")
		}
		return protocol.SessionTree{}, nil
	})
	if err != nil {
		return err
	}
	// Fork moves Pi to a new session file. Refresh synchronously so the next
	// workspace snapshot never advertises the old file or leaf.
	return p.refreshStateSync(ctx)
}

// refreshStateSync is the barrier variant of refreshState: it waits for Pi's
// get_state answer before returning, so a fork's new native file is visible to
// the caller. The response also feeds the normal state path through
// finishTreeResponse.
func (p *Process) refreshStateSync(ctx context.Context) error {
	id := p.newTreeID("state")
	_, err := p.awaitTree(ctx, id, outGetState{Type: "get_state", Id: id},
		func(raw json.RawMessage) (protocol.SessionTree, error) {
			p.applyState(raw)
			return protocol.SessionTree{}, nil
		})
	return err
}

// SessionBranch is unsupported: Pi 1.6.0 has no RPC command that moves the leaf
// to an existing entry. The interactive /tree command is TUI-only.
func (p *Process) SessionBranch(context.Context, string) error {
	return fmt.Errorf("%w: session.branch (Pi 1.6.0 has no branch RPC)", ErrUnsupportedCommand)
}

// SessionNavigate is unsupported for the same reason as SessionBranch.
func (p *Process) SessionNavigate(context.Context, string, bool, string) error {
	return fmt.Errorf("%w: session.navigate (Pi 1.6.0 has no branch navigation RPC)", ErrUnsupportedCommand)
}

// SessionLabel is unsupported: Pi 1.6.0 has no set_label RPC, only labels
// recorded inside the session file and returned by get_tree.
func (p *Process) SessionLabel(context.Context, string, string) error {
	return fmt.Errorf("%w: session.label (Pi 1.6.0 has no label RPC)", ErrUnsupportedCommand)
}

func (p *Process) newTreeID(kind string) string {
	p.mu.Lock()
	p.treeSeq++
	seq := p.treeSeq
	p.mu.Unlock()
	return fmt.Sprintf("%s-tree-%s-%d", p.runID, kind, seq)
}

// awaitTree writes one frame and waits for the response with its id. Pending
// responses are keyed by id so concurrent reads never share an answer; a
// failure is returned to the caller instead of becoming an uncorrelated event.
func (p *Process) awaitTree(ctx context.Context, id string, frame interface{}, decode func(json.RawMessage) (protocol.SessionTree, error)) (protocol.SessionTree, error) {
	wait := make(chan treeResult, 1)
	p.mu.Lock()
	if p.treePending == nil {
		p.treePending = make(map[string]chan treeResult)
	}
	p.treePending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.treePending, id)
		p.mu.Unlock()
	}()

	if err := p.write(frame); err != nil {
		return protocol.SessionTree{}, err
	}
	select {
	case result := <-wait:
		return result.tree, result.err
	case <-ctx.Done():
		return protocol.SessionTree{}, ctx.Err()
	case <-p.done:
		return protocol.SessionTree{}, errors.New("pi: process closed")
	}
}

// finishTreeResponse resolves the response for one tracked tree command. It
// reports whether the frame belonged to the adapter so generic handling does
// not turn it into an uncorrelated notice.
func (p *Process) finishTreeResponse(frame *wireFrame) bool {
	if frame.Id == "" {
		return false
	}
	p.mu.Lock()
	wait, tracked := p.treePending[frame.Id]
	if tracked {
		delete(p.treePending, frame.Id)
	}
	p.mu.Unlock()
	if !tracked {
		return false
	}

	result := treeResult{}
	if !frame.Success {
		result.err = fmt.Errorf("pi: %s failed: %s", frame.Command, frameError(frame.Error))
		wait <- result
		return true
	}
	switch frame.Command {
	case "get_entries":
		result.tree, result.err = decodeEntries(frame.Data)
	case "get_tree":
		result.tree, result.err = decodeTree(frame.Data)
	case "fork", "clone":
		var data struct {
			Cancelled bool `json:"cancelled"`
		}
		if len(frame.Data) > 0 {
			if err := json.Unmarshal(frame.Data, &data); err != nil {
				result.err = fmt.Errorf("pi: decode %s response: %w", frame.Command, err)
			}
		}
		if result.err == nil && data.Cancelled {
			result.err = fmt.Errorf("pi: session %s cancelled", frame.Command)
		}
	case "get_state":
		p.applyState(frame.Data)
	default:
		result.err = fmt.Errorf("%w: %s", ErrUnsupportedCommand, frame.Command)
	}
	wait <- result
	return true
}

func decodeEntries(raw json.RawMessage) (protocol.SessionTree, error) {
	var data struct {
		Entries []wireEntry `json:"entries"`
		LeafId  *string     `json:"leafId"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return protocol.SessionTree{}, fmt.Errorf("pi: decode get_entries response: %w", err)
	}
	entries := make([]protocol.SessionEntry, 0, len(data.Entries))
	index := make(map[string]int, len(data.Entries))
	for _, entry := range data.Entries {
		normalized, ok := entry.toWorkspace()
		if !ok {
			continue
		}
		index[normalized.Id] = len(entries)
		entries = append(entries, normalized)
	}
	// Label entries are bookmarks on earlier entries; get_entries returns them
	// in append order without a resolved label, so apply the latest one.
	for _, entry := range data.Entries {
		if entry.Type != "label" || entry.TargetId == "" {
			continue
		}
		target, ok := index[entry.TargetId]
		if !ok {
			continue
		}
		if entry.Label == "" {
			entries[target].Label = nil
			continue
		}
		label := entry.Label
		entries[target].Label = &label
	}
	return protocol.SessionTree{Entries: entries, LeafId: leafPointer(data.LeafId)}, nil
}

func decodeTree(raw json.RawMessage) (protocol.SessionTree, error) {
	var data struct {
		Tree   []wireTreeNode `json:"tree"`
		LeafId *string        `json:"leafId"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return protocol.SessionTree{}, fmt.Errorf("pi: decode get_tree response: %w", err)
	}
	entries := make([]protocol.SessionEntry, 0, len(data.Tree))
	for _, node := range data.Tree {
		flattenTreeNode(node, node.Label, &entries)
	}
	return protocol.SessionTree{Entries: entries, LeafId: leafPointer(data.LeafId)}, nil
}

// flattenTreeNode walks the nested tree in order. A node's resolved label is
// attached to its entry; child nodes inherit nothing because Pi resolves each
// label against the entry it marks.
func flattenTreeNode(node wireTreeNode, label *string, entries *[]protocol.SessionEntry) {
	normalized, ok := node.Entry.toWorkspace()
	if ok {
		if label != nil {
			value := *label
			normalized.Label = &value
		}
		*entries = append(*entries, normalized)
	}
	for _, child := range node.Children {
		flattenTreeNode(child, child.Label, entries)
	}
}

func (e wireEntry) toWorkspace() (protocol.SessionEntry, bool) {
	id := strings.TrimSpace(e.Id)
	if id == "" {
		return protocol.SessionEntry{}, false
	}
	kind := strings.TrimSpace(e.Type)
	if kind == "" {
		kind = "unknown"
	}
	entry := protocol.SessionEntry{
		Id:        id,
		Kind:      kind,
		ParentId:  parentID(e.ParentId),
		Timestamp: entryTimestamp(e.Timestamp),
		Text:      e.previewText(),
	}
	if kind == "compaction" {
		entry.Compaction = &protocol.Compaction{
			Reason:               optionalString(e.Reason),
			Action:               optionalString(e.Action),
			Method:               optionalString(e.Method),
			FirstKeptEntryId:     optionalString(e.FirstKeptEntryId),
			TokensBefore:         optionalInt(e.TokensBefore),
			TokensAfter:          optionalInt(e.TokensAfter),
			EstimatedTokensAfter: optionalInt(e.EstimatedTokensAfter),
			Warning:              optionalString(e.Warning),
			Summary:              optionalString(e.Summary),
		}
	}
	if e.Type == "label" && e.Label != "" {
		label := e.Label
		entry.Label = &label
	}
	return entry, true
}

func (e wireEntry) previewText() *string {
	var text string
	switch e.Type {
	case "message":
		var message struct {
			Content json.RawMessage `json:"content"`
		}
		if len(e.Message) > 0 && json.Unmarshal(e.Message, &message) == nil {
			text = contentText(message.Content)
		}
	case "custom_message":
		text = contentText(e.Content)
	case "compaction", "branch_summary":
		text = e.Summary
	}
	return optionalText(text, previewRunes)
}

func contentText(raw json.RawMessage) string {
	var builder strings.Builder
	for _, block := range decodeContent(raw) {
		if block.Type != "text" || block.Text == "" {
			continue
		}
		if builder.Len() > 0 {
			builder.WriteString("\n")
		}
		builder.WriteString(block.Text)
	}
	return builder.String()
}

func optionalText(value string, limit int) *string {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	if utf8.RuneCountInString(value) > limit {
		value = string([]rune(value)[:limit]) + "…"
	}
	return &value
}

func parentID(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func entryTimestamp(value string) *time.Time {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	parsed, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return nil
	}
	parsed = parsed.UTC()
	return &parsed
}

func leafPointer(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func optionalString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func optionalInt(value int) *int {
	if value == 0 {
		return nil
	}
	return &value
}
