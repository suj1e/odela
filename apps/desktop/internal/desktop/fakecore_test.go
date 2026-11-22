package desktop

import (
	"context"
	"errors"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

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
}

func (f *fakeCore) Send(context.Context, protocol.Command) error { return nil }
func (f *fakeCore) Events() <-chan protocol.Event                { return make(chan protocol.Event) }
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
