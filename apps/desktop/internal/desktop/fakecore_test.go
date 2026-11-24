package desktop

import (
	"context"
	"errors"
	"sync"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type authLogoutCall struct {
	Provider     string
	CredentialID int
}

type fakeCore struct {
	state          client.ConnState
	attached       string
	closed         int
	openErr        error
	openSnapshot   protocol.SessionSnapshot
	snapshot       protocol.SessionSnapshot
	snapshotCalls  int
	snapshotFails  int
	snapshotErr    error
	reconnects     int
	opens          int
	lastHarness    protocol.HarnessId
	lastCwd        string
	lastApproval   string
	snapshots      map[string]protocol.SessionSnapshot
	resumes        int
	resumedFile    string
	resumeSnapshot protocol.SessionSnapshot
	resumeErr      error

	events chan protocol.Event
	sent   chan protocol.Command

	authMu            sync.Mutex
	authProviders     []protocol.AuthProvider
	authAccounts      map[string][]protocol.AuthAccount
	authErr           error
	authLoginErr      error
	authLogoutErr     error
	authLoginFn       func(*fakeCore, string) error
	authLogins        chan string
	authLogoutCalls   chan authLogoutCall
	authLogoutInvoked int
	observers         []func(protocol.Event)
}

func (f *fakeCore) ObserveEvents(fn func(protocol.Event)) {
	if fn == nil {
		return
	}
	f.authMu.Lock()
	f.observers = append(f.observers, fn)
	f.authMu.Unlock()
}

func (f *fakeCore) emitEvent(event protocol.Event) {
	f.authMu.Lock()
	observers := append([]func(protocol.Event){}, f.observers...)
	f.authMu.Unlock()
	for _, observe := range observers {
		observe(event)
	}
	if f.events == nil {
		return
	}
	select {
	case f.events <- event:
	default:
	}
}

func (f *fakeCore) Send(_ context.Context, cmd protocol.Command) error {
	if f.sent != nil {
		select {
		case f.sent <- cmd:
		default:
		}
	}
	return nil
}
func (f *fakeCore) Events() <-chan protocol.Event {
	if f.events != nil {
		return f.events
	}
	return make(chan protocol.Event)
}
func (f *fakeCore) Snapshot(context.Context) (protocol.EventSessionSnapshot, error) {
	f.snapshotCalls++
	if f.snapshotErr != nil {
		err := f.snapshotErr
		f.snapshotErr = nil
		return protocol.EventSessionSnapshot{}, err
	}
	if f.snapshots != nil && f.attached != "" {
		if snapshot, ok := f.snapshots[f.attached]; ok {
			return protocol.EventSessionSnapshot{Snapshot: snapshot, Seq: snapshot.Seq}, nil
		}
	}
	if f.snapshotFails > 0 {
		f.snapshotFails--
		return protocol.EventSessionSnapshot{}, errors.New("snapshot failed")
	}
	return protocol.EventSessionSnapshot{Snapshot: f.snapshot, Seq: f.snapshot.Seq}, nil
}
func (f *fakeCore) Reconnect(context.Context) error {
	f.reconnects++
	return nil
}
func (f *fakeCore) Status() client.CoreStatus {
	return client.CoreStatus{State: f.state, Endpoint: "test://core"}
}
func (f *fakeCore) OpenSession(_ context.Context, harness protocol.HarnessId, cwd, approvalMode string) (protocol.SessionSnapshot, error) {
	f.lastApproval = approvalMode
	f.opens++
	f.lastHarness = harness
	f.lastCwd = cwd
	if f.openErr != nil {
		return protocol.SessionSnapshot{}, f.openErr
	}
	if f.openSnapshot.Session.Id != "" {
		return f.openSnapshot, nil
	}
	return protocol.SessionSnapshot{Session: protocol.Session{Id: "opened-session"}}, nil
}
func (f *fakeCore) OpenSessionFile(_ context.Context, _ protocol.HarnessId, _, file string) (protocol.SessionSnapshot, error) {
	f.resumes++
	f.resumedFile = file
	if f.resumeErr != nil {
		return protocol.SessionSnapshot{}, f.resumeErr
	}
	return f.resumeSnapshot, nil
}
func (f *fakeCore) Attach(sessionID string) { f.attached = sessionID }
func (f *fakeCore) Close() error            { f.closed++; return nil }

func (f *fakeCore) AuthProviders(context.Context) ([]protocol.AuthProvider, error) {
	f.authMu.Lock()
	defer f.authMu.Unlock()
	if f.authErr != nil {
		return nil, f.authErr
	}
	return append([]protocol.AuthProvider(nil), f.authProviders...), nil
}

func (f *fakeCore) AuthLogin(_ context.Context, providerID string) error {
	if f.authLogins != nil {
		select {
		case f.authLogins <- providerID:
		default:
		}
	}
	if f.authLoginFn != nil {
		return f.authLoginFn(f, providerID)
	}
	return f.authLoginErr
}

func (f *fakeCore) AuthAccounts(_ context.Context, providerID string) ([]protocol.AuthAccount, error) {
	f.authMu.Lock()
	defer f.authMu.Unlock()
	if f.authErr != nil {
		return nil, f.authErr
	}
	return append([]protocol.AuthAccount(nil), f.authAccounts[providerID]...), nil
}

func (f *fakeCore) AuthLogout(_ context.Context, providerID string, credentialID int) error {
	f.authMu.Lock()
	f.authLogoutInvoked++
	rows := f.authAccounts[providerID]
	if f.authLogoutErr == nil {
		kept := rows[:0]
		for _, row := range rows {
			if row.CredentialId != credentialID {
				kept = append(kept, row)
			}
		}
		if f.authAccounts != nil {
			f.authAccounts[providerID] = kept
		}
	}
	err := f.authLogoutErr
	f.authMu.Unlock()
	if f.authLogoutCalls != nil {
		select {
		case f.authLogoutCalls <- authLogoutCall{Provider: providerID, CredentialID: credentialID}:
		default:
		}
	}
	return err
}
