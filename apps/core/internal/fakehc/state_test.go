package fakehc

import (
	"path/filepath"
	"testing"
)

func TestStateHelpersRoundTripAndDeepCopy(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state.json")
	if err := WithState(path, func(st *State) error {
		st.Next = 3
		st.Terminals["t1"] = &Terminal{
			Name: "odela", Argv: []string{"pi"},
			Env:    map[string]string{"ODELA_BOT_ID": "odela"},
			Labels: map[string]string{"odela": "managed"},
			State:  "live", Status: "idle",
		}
		st.Calls = append(st.Calls, Call{Method: "terminal.run", Name: "odela"})
		return nil
	}); err != nil {
		t.Fatalf("WithState: %v", err)
	}
	st, err := ReadState(path)
	if err != nil {
		t.Fatalf("ReadState: %v", err)
	}
	if st.Terminals["t1"] == nil || st.Terminals["t1"].Name != "odela" || len(st.Calls) != 1 {
		t.Fatalf("state = %+v", st)
	}
	// Mutating the returned copy must not touch the file.
	st.Terminals["t1"].Name = "mutated"
	st.Terminals["t1"].Env["ODELA_BOT_ID"] = "mutated"
	again, _ := ReadState(path)
	if again.Terminals["t1"].Name != "odela" || again.Terminals["t1"].Env["ODELA_BOT_ID"] != "odela" {
		t.Fatalf("ReadState was not a deep copy: %+v", again.Terminals["t1"])
	}
	changed := false
	if err := WithStateConditional(path, func(s *State) (bool, error) {
		s.Next = 99
		return false, nil
	}); err != nil {
		t.Fatalf("WithStateConditional: %v", err)
	}
	final, _ := ReadState(path)
	if final.Next != 3 || changed {
		t.Fatalf("unchanged conditional write persisted: next=%d", final.Next)
	}
	if !matchesLabels(map[string]string{"odela": "managed", "odela.bot": "b1"}, map[string]string{"odela": "managed"}) ||
		matchesLabels(map[string]string{"odela": "other"}, map[string]string{"odela": "managed"}) {
		t.Fatal("matchesLabels mismatch")
	}
}
