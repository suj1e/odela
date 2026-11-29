package omp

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

// treePreviewRunes bounds the preview text carried per entry. The workspace
// entry text is a display preview, not a transcript, so a long message must
// not make a tree response grow without bound.
const treePreviewRunes = 500

var _ harness.SessionTreeReader = (*Process)(nil)

// treeResult is the answer to one tracked session tree command. Exactly one
// field is meaningful: tree for reads, err for failures and cancelled
// mutations.
type treeResult struct {
	tree protocol.SessionTree
	err  error
}

// treeEntry is the subset of one OMP session entry the workspace needs. Entry
// types differ by payload, so every type-specific field is optional.
type treeEntry struct {
	Type                 string          `json:"type"`
	Id                   string          `json:"id"`
	ParentId             *string         `json:"parentId"`
	Timestamp            string          `json:"timestamp"`
	CustomType           string          `json:"customType"`
	TargetId             string          `json:"targetId"`
	Label                *string         `json:"label"`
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

// treeNode is one node of get_tree's nested tree. OMP resolves labels against
// the entry they mark and returns them on the node.
type treeNode struct {
	Entry    treeEntry  `json:"entry"`
	Children []treeNode `json:"children"`
	Label    *string    `json:"label"`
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

type outBranch struct {
	Type    string `json:"type"`
	Id      string `json:"id"`
	EntryId string `json:"entryId"`
}

type outFork struct {
	Type    string  `json:"type"`
	Id      string  `json:"id"`
	EntryId *string `json:"entryId,omitempty"`
}

type outNavigateTree struct {
	Type               string `json:"type"`
	Id                 string `json:"id"`
	EntryId            string `json:"entryId"`
	Summarize          bool   `json:"summarize,omitempty"`
	CustomInstructions string `json:"customInstructions,omitempty"`
}

type outSetLabel struct {
	Type    string  `json:"type"`
	Id      string  `json:"id"`
	EntryId string  `json:"entryId"`
	Label   *string `json:"label,omitempty"`
}

// SessionEntries lists OMP entries in append order, optionally after a cursor.
// The response also carries leafId so a partial refresh can detect a moved
// active branch.
func (p *Process) SessionEntries(ctx context.Context, since string) (protocol.SessionTree, error) {
	id := p.newTreeID("entries")
	out := outGetEntries{Type: "get_entries", Id: id}
	if since != "" {
		out.Since = &since
	}
	return p.awaitTree(ctx, id, out)
}

// SessionTree reads the whole session tree.
func (p *Process) SessionTree(ctx context.Context) (protocol.SessionTree, error) {
	id := p.newTreeID("tree")
	return p.awaitTree(ctx, id, outGetTree{Type: "get_tree", Id: id})
}

// SessionBranch moves the session leaf to an existing entry in the same file.
func (p *Process) SessionBranch(ctx context.Context, entryID string) error {
	if strings.TrimSpace(entryID) == "" {
		return errors.New("omp: branch requires an entry id")
	}
	id := p.newTreeID("branch")
	_, err := p.awaitTree(ctx, id, outBranch{Type: "branch", Id: id, EntryId: entryID})
	return err
}

// SessionFork forks into a new session file at entryID, or forks the whole
// session when entryID is empty. OMP answers success even when an extension
// cancels the fork; a cancelled fork is reported as an error so callers do not
// believe the session moved.
func (p *Process) SessionFork(ctx context.Context, entryID string) error {
	id := p.newTreeID("fork")
	out := outFork{Type: "fork", Id: id}
	if trimmed := strings.TrimSpace(entryID); trimmed != "" {
		out.EntryId = &trimmed
	}
	_, err := p.awaitTree(ctx, id, out)
	return err
}

// SessionNavigate moves the leaf to an entry and optionally summarizes the
// branch it leaves behind.
func (p *Process) SessionNavigate(ctx context.Context, entryID string, summarize bool, instructions string) error {
	if strings.TrimSpace(entryID) == "" {
		return errors.New("omp: navigate requires an entry id")
	}
	id := p.newTreeID("navigate")
	_, err := p.awaitTree(ctx, id, outNavigateTree{
		Type:               "navigate_tree",
		Id:                 id,
		EntryId:            entryID,
		Summarize:          summarize,
		CustomInstructions: strings.TrimSpace(instructions),
	})
	return err
}

// SessionLabel sets an entry's label, or clears it when label is empty.
func (p *Process) SessionLabel(ctx context.Context, entryID, label string) error {
	if strings.TrimSpace(entryID) == "" {
		return errors.New("omp: label requires an entry id")
	}
	id := p.newTreeID("label")
	out := outSetLabel{Type: "set_label", Id: id, EntryId: entryID}
	if trimmed := strings.TrimSpace(label); trimmed != "" {
		out.Label = &trimmed
	}
	_, err := p.awaitTree(ctx, id, out)
	return err
}

func (p *Process) newTreeID(kind string) string {
	p.mu.Lock()
	p.treeSeq++
	seq := p.treeSeq
	p.mu.Unlock()
	return fmt.Sprintf("%s-tree-%s-%d", p.runID, kind, seq)
}

// awaitTree writes one frame and waits for the response with its id. Pending
// responses are keyed by id so concurrent calls never share an answer; a
// failure is returned to the caller instead of becoming an uncorrelated event.
func (p *Process) awaitTree(ctx context.Context, id string, frame interface{}) (protocol.SessionTree, error) {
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
		return protocol.SessionTree{}, errors.New("omp: process closed")
	}
}

// finishTreeResponse resolves the response for one tracked session tree
// command. It reports whether the frame belonged to the adapter so generic
// response handling does not turn it into an uncorrelated event.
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
		result.err = fmt.Errorf("omp: %s failed: %s", frame.Command, responseErrorMessage(frame.Error))
		wait <- result
		return true
	}
	switch frame.Command {
	case "get_entries":
		result.tree, result.err = decodeTreeEntries(frame.Data)
	case "get_tree":
		result.tree, result.err = decodeSessionTree(frame.Data)
	case "branch", "fork":
		var data struct {
			Cancelled bool `json:"cancelled"`
		}
		if len(frame.Data) > 0 {
			if err := json.Unmarshal(frame.Data, &data); err != nil {
				result.err = fmt.Errorf("omp: decode %s response: %w", frame.Command, err)
			}
		}
		if result.err == nil && data.Cancelled {
			result.err = fmt.Errorf("omp: session %s cancelled", frame.Command)
		}
	case "navigate_tree":
		var data struct {
			Cancelled bool `json:"cancelled"`
			Aborted   bool `json:"aborted"`
		}
		if len(frame.Data) > 0 {
			if err := json.Unmarshal(frame.Data, &data); err != nil {
				result.err = fmt.Errorf("omp: decode navigate_tree response: %w", err)
			}
		}
		switch {
		case result.err != nil:
		case data.Aborted:
			result.err = errors.New("omp: session navigation aborted")
		case data.Cancelled:
			result.err = errors.New("omp: session navigation cancelled")
		}
	case "set_label":
		// Success carries no payload; the next tree read reflects the label.
	default:
		result.err = fmt.Errorf("%w: %s", ErrUnsupportedCommand, frame.Command)
	}
	wait <- result
	return true
}

func decodeTreeEntries(raw json.RawMessage) (protocol.SessionTree, error) {
	var data struct {
		Entries []treeEntry `json:"entries"`
		LeafId  *string     `json:"leafId"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return protocol.SessionTree{}, fmt.Errorf("omp: decode get_entries response: %w", err)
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
	// Label changes are appended as entries marking an earlier entry; apply
	// them in order so the latest label wins.
	for _, entry := range data.Entries {
		if entry.Type != "label" || entry.TargetId == "" {
			continue
		}
		target, ok := index[entry.TargetId]
		if !ok {
			continue
		}
		if entry.Label == nil || *entry.Label == "" {
			entries[target].Label = nil
			continue
		}
		label := *entry.Label
		entries[target].Label = &label
	}
	return protocol.SessionTree{Entries: entries, LeafId: leafPointer(data.LeafId)}, nil
}

func decodeSessionTree(raw json.RawMessage) (protocol.SessionTree, error) {
	var data struct {
		Tree   []treeNode `json:"tree"`
		LeafId *string    `json:"leafId"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return protocol.SessionTree{}, fmt.Errorf("omp: decode get_tree response: %w", err)
	}
	entries := make([]protocol.SessionEntry, 0, len(data.Tree))
	for _, node := range data.Tree {
		flattenTreeNode(node, node.Label, &entries)
	}
	return protocol.SessionTree{Entries: entries, LeafId: leafPointer(data.LeafId)}, nil
}

// flattenTreeNode walks the nested tree in order. A node's resolved label is
// attached to its entry; child nodes inherit nothing because OMP resolves each
// label against the entry it marks.
func flattenTreeNode(node treeNode, label *string, entries *[]protocol.SessionEntry) {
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

func (e treeEntry) toWorkspace() (protocol.SessionEntry, bool) {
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
	if e.Label != nil {
		if label := strings.TrimSpace(*e.Label); label != "" {
			entry.Label = &label
		}
	}
	return entry, true
}

func (e treeEntry) previewText() *string {
	var text string
	switch e.Type {
	case "message":
		var message struct {
			Content json.RawMessage `json:"content"`
		}
		if len(e.Message) > 0 && json.Unmarshal(e.Message, &message) == nil {
			text = treeContentText(message.Content)
		}
	case "custom_message":
		text = treeContentText(e.Content)
	case "compaction", "branch_summary":
		text = e.Summary
	}
	return optionalTreeText(text, treePreviewRunes)
}

func treeContentText(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		return text
	}
	var blocks []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if err := json.Unmarshal(raw, &blocks); err != nil {
		return ""
	}
	var builder strings.Builder
	for _, block := range blocks {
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

func optionalTreeText(value string, limit int) *string {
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
