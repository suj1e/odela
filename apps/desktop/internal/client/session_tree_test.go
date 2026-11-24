package client

import (
	"context"
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestSessionTreeCommandShape(t *testing.T) {
	entries, err := sessionEntriesCommand("e-1", "ses_1", "entry-2")
	if err != nil {
		t.Fatalf("entries command: %v", err)
	}
	list, err := entries.AsCommandSessionEntries()
	if err != nil || list.SessionId != "ses_1" || list.Since == nil || *list.Since != "entry-2" {
		t.Fatalf("entries = %+v, %v", list, err)
	}

	tree, err := sessionTreeCommand("t-1", "ses_1")
	if err != nil {
		t.Fatalf("tree command: %v", err)
	}
	read, err := tree.AsCommandSessionTree()
	if err != nil || read.SessionId != "ses_1" || read.Type != protocol.CommandTypeSessionTree {
		t.Fatalf("tree = %+v, %v", read, err)
	}

	branch, err := sessionBranchCommand("b-1", "ses_1", "entry-3")
	if err != nil {
		t.Fatalf("branch command: %v", err)
	}
	move, err := branch.AsCommandSessionBranch()
	if err != nil || move.EntryId != "entry-3" {
		t.Fatalf("branch = %+v, %v", move, err)
	}

	fork, err := sessionForkCommand("f-1", "ses_1", "")
	if err != nil {
		t.Fatalf("fork command: %v", err)
	}
	split, err := fork.AsCommandSessionFork()
	if err != nil || split.EntryId != nil {
		t.Fatalf("fork with empty entry = %+v, %v", split, err)
	}
	fork, _ = sessionForkCommand("f-2", "ses_1", "entry-1")
	split, _ = fork.AsCommandSessionFork()
	if split.EntryId == nil || *split.EntryId != "entry-1" {
		t.Fatalf("fork entry = %+v", split)
	}

	navigate, err := sessionNavigateCommand("n-1", "ses_1", "entry-4", true, "keep the plan")
	if err != nil {
		t.Fatalf("navigate command: %v", err)
	}
	jump, err := navigate.AsCommandSessionNavigate()
	if err != nil || jump.EntryId != "entry-4" || jump.Summarize == nil || !*jump.Summarize ||
		jump.CustomInstructions == nil || *jump.CustomInstructions != "keep the plan" {
		t.Fatalf("navigate = %+v, %v", jump, err)
	}

	label, err := sessionLabelCommand("l-1", "ses_1", "entry-5", "")
	if err != nil {
		t.Fatalf("label command: %v", err)
	}
	tag, err := label.AsCommandSessionLabel()
	if err != nil || tag.EntryId != "entry-5" || tag.Label == nil || *tag.Label != "" {
		t.Fatalf("label = %+v, %v", tag, err)
	}
}

func TestSessionTreeResultParsesEntries(t *testing.T) {
	label := "plan"
	text := "refactor the parser"
	raw := map[string]interface{}{
		"entries": []interface{}{
			map[string]interface{}{"id": "entry-1", "kind": "user", "text": text},
			map[string]interface{}{"id": "entry-2", "kind": "assistant", "label": label,
				"parentId": "entry-1"},
		},
		"leafId": "entry-2",
	}
	tree, err := sessionTreeFromResult(&raw)
	if err != nil {
		t.Fatalf("parse tree: %v", err)
	}
	if tree.LeafId == nil || *tree.LeafId != "entry-2" {
		t.Fatalf("leaf = %v", tree.LeafId)
	}
	if len(tree.Entries) != 2 {
		t.Fatalf("entries = %+v", tree.Entries)
	}
	if tree.Entries[0].Kind != "user" || tree.Entries[0].Text == nil ||
		*tree.Entries[0].Text != text {
		t.Fatalf("first entry = %+v", tree.Entries[0])
	}
	if tree.Entries[1].Label == nil || *tree.Entries[1].Label != label ||
		tree.Entries[1].ParentId == nil || *tree.Entries[1].ParentId != "entry-1" {
		t.Fatalf("second entry = %+v", tree.Entries[1])
	}

	empty, err := sessionTreeFromResult(nil)
	if err != nil || len(empty.Entries) != 0 || empty.LeafId != nil {
		t.Fatalf("nil result = %+v, %v", empty, err)
	}
}

func TestFakeSessionTreeBranchLabelNavigate(t *testing.T) {
	fake := NewFake()
	ctx := context.Background()

	tree, err := fake.SessionTree(ctx)
	if err != nil {
		t.Fatalf("tree: %v", err)
	}
	if len(tree.Entries) < 2 || tree.LeafId == nil {
		t.Fatalf("fake tree = %+v", tree)
	}
	first := tree.Entries[0].Id

	if err := fake.SessionBranch(ctx, first); err != nil {
		t.Fatalf("branch: %v", err)
	}
	if err := fake.SessionLabel(ctx, first, "start"); err != nil {
		t.Fatalf("label: %v", err)
	}
	if err := fake.SessionNavigate(ctx, first, true, ""); err != nil {
		t.Fatalf("navigate: %v", err)
	}
	tree, _ = fake.SessionTree(ctx)
	if tree.LeafId == nil || *tree.LeafId != first {
		t.Fatalf("leaf after navigate = %v", tree.LeafId)
	}
	if tree.Entries[0].Label == nil || *tree.Entries[0].Label != "start" {
		t.Fatalf("label after set = %+v", tree.Entries[0].Label)
	}
	if err := fake.SessionBranch(ctx, "missing"); err == nil {
		t.Fatal("branch to a missing entry did not fail")
	}

	entries, err := fake.SessionEntries(ctx, first)
	if err != nil {
		t.Fatalf("entries: %v", err)
	}
	if len(entries.Entries) != len(tree.Entries)-1 {
		t.Fatalf("entries since %s = %+v", first, entries.Entries)
	}
}
