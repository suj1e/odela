package client

import (
	"context"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// SessionEntries lists the fake session tree, optionally after a known entry.
func (f *FakeClient) SessionEntries(_ context.Context, since string) (protocol.SessionTree, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	tree := f.fakeTreeLocked()
	if since = strings.TrimSpace(since); since != "" {
		for i := range tree.Entries {
			if tree.Entries[i].Id == since {
				tree.Entries = tree.Entries[i+1:]
				break
			}
		}
	}
	return tree, nil
}

// SessionTree returns the fake session's entries and active leaf.
func (f *FakeClient) SessionTree(context.Context) (protocol.SessionTree, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.fakeTreeLocked(), nil
}

// SessionBranch moves the fake leaf to an existing entry.
func (f *FakeClient) SessionBranch(_ context.Context, entryID string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.fakeLeafLocked(entryID)
}

// SessionFork accepts a fork at entryID. The fake keeps one session, so the
// tree is unchanged; the UI's reload path still runs.
func (f *FakeClient) SessionFork(_ context.Context, entryID string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if entryID = strings.TrimSpace(entryID); entryID != "" {
		return f.fakeLeafLocked(entryID)
	}
	if f.treeLeaf == "" {
		return fmt.Errorf("client: session fork: empty session")
	}
	return nil
}

// SessionNavigate moves the fake leaf to an existing entry.
func (f *FakeClient) SessionNavigate(_ context.Context, entryID string, _ bool, _ string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.fakeLeafLocked(entryID)
}

// SessionLabel sets or clears an entry label in the fake tree.
func (f *FakeClient) SessionLabel(_ context.Context, entryID, label string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	entryID = strings.TrimSpace(entryID)
	for i := range f.tree {
		if f.tree[i].Id != entryID {
			continue
		}
		if label = strings.TrimSpace(label); label == "" {
			f.tree[i].Label = nil
		} else {
			f.tree[i].Label = new(label)
		}
		return nil
	}
	return fmt.Errorf("client: session label: unknown entry %q", entryID)
}

func (f *FakeClient) fakeTreeLocked() protocol.SessionTree {
	tree := protocol.SessionTree{Entries: append([]protocol.SessionEntry(nil), f.tree...)}
	if f.treeLeaf != "" {
		tree.LeafId = new(f.treeLeaf)
	}
	return tree
}

func (f *FakeClient) fakeLeafLocked(entryID string) error {
	entryID = strings.TrimSpace(entryID)
	for i := range f.tree {
		if f.tree[i].Id == entryID {
			f.treeLeaf = entryID
			return nil
		}
	}
	return fmt.Errorf("client: session branch: unknown entry %q", entryID)
}
