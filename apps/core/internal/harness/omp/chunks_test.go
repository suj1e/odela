package omp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func testChunkFrames(t *testing.T, payload []byte, count int) [][]byte {
	t.Helper()
	if count < 1 || len(payload) == 0 {
		t.Fatal("invalid chunk fixture")
	}
	chunkSize := (len(payload) + count - 1) / count
	frames := make([][]byte, 0, count)
	for index := 0; index < count; index++ {
		start := index * chunkSize
		if start >= len(payload) {
			break
		}
		end := min(start+chunkSize, len(payload))
		frame, err := json.Marshal(chunkFrame{
			Type:       "rpc_chunk",
			ChunkID:    "rpc-1",
			Index:      index,
			Count:      count,
			ByteLength: len(payload),
			Data:       base64.StdEncoding.EncodeToString(payload[start:end]),
		})
		if err != nil {
			t.Fatal(err)
		}
		frames = append(frames, frame)
	}
	return frames
}

func TestChunkAssemblerComplete(t *testing.T) {
	payload := []byte(`{"type":"command_output","text":"` + strings.Repeat("x", 200_000) + `"}`)
	for _, count := range []int{1, 2, 3, 17} {
		t.Run(fmt.Sprintf("%d-chunks", count), func(t *testing.T) {
			assembler := chunkAssembler{max: maxLogicalFrame}
			var complete []byte
			for _, raw := range testChunkFrames(t, payload, count) {
				out, err := assembler.Accept(raw)
				if err != nil {
					t.Fatalf("accept: %v", err)
				}
				if out != nil {
					complete = out
				}
			}
			if string(complete) != string(payload) {
				t.Fatalf("reassembled %d bytes, want %d", len(complete), len(payload))
			}
		})
	}
}

func TestChunkAssemblerRejectsFirstIndex(t *testing.T) {
	frames := testChunkFrames(t, []byte(`{"type":"command_output","text":"hello"}`), 2)
	assembler := chunkAssembler{max: maxLogicalFrame}
	if _, err := assembler.Accept(frames[1]); !errors.Is(err, ErrChunkInvalid) {
		t.Fatalf("error = %v, want ErrChunkInvalid", err)
	}
}

func TestChunkAssemblerRejectsIndexGap(t *testing.T) {
	payload := []byte(`{"type":"command_output","text":"hello"}`)
	frames := testChunkFrames(t, payload, 3)
	assembler := chunkAssembler{max: maxLogicalFrame}
	if _, err := assembler.Accept(frames[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := assembler.Accept(frames[2]); !errors.Is(err, ErrChunkInvalid) {
		t.Fatalf("error = %v, want ErrChunkInvalid", err)
	}
}

func TestChunkAssemblerRejectsMismatch(t *testing.T) {
	payload := []byte(`{"type":"command_output","text":"hello"}`)
	frames := testChunkFrames(t, payload, 2)
	second := decodeChunkFrame(t, frames[1])

	tests := []struct {
		name   string
		mutate func(*chunkFrame)
	}{
		{"chunkId", func(f *chunkFrame) { f.ChunkID = "other" }},
		{"count", func(f *chunkFrame) { f.Count++ }},
		{"byteLength", func(f *chunkFrame) { f.ByteLength++ }},
		{"index", func(f *chunkFrame) { f.Index = 0 }},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			assembler := chunkAssembler{max: maxLogicalFrame}
			if _, err := assembler.Accept(frames[0]); err != nil {
				t.Fatal(err)
			}
			mutated := second
			test.mutate(&mutated)
			raw, err := json.Marshal(mutated)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := assembler.Accept(raw); !errors.Is(err, ErrChunkInvalid) {
				t.Fatalf("error = %v, want ErrChunkInvalid", err)
			}
			if assembler.active() {
				t.Fatal("assembler stayed active after error")
			}
		})
	}
}

func TestChunkAssemblerRejectsBadPayload(t *testing.T) {
	valid := []byte(`{"type":"command_output","text":"hello"}`)
	frames := testChunkFrames(t, valid, 1)
	frame := decodeChunkFrame(t, frames[0])

	tests := []struct {
		name string
		data string
		want string
	}{
		{"base64", "not base64!", "decode data"},
		{"utf8", base64.StdEncoding.EncodeToString([]byte{0xff}), "UTF-8"},
		{"json", base64.StdEncoding.EncodeToString([]byte("not json")), "JSON"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			bad := frame
			bad.Data = test.data
			decoded, err := base64.StdEncoding.DecodeString(test.data)
			if err == nil {
				bad.ByteLength = len(decoded)
			}
			raw, err := json.Marshal(bad)
			if err != nil {
				t.Fatal(err)
			}
			assembler := chunkAssembler{max: maxLogicalFrame}
			_, err = assembler.Accept(raw)
			if !errors.Is(err, ErrChunkInvalid) || !strings.Contains(err.Error(), test.want) {
				t.Fatalf("error = %v, want ErrChunkInvalid containing %q", err, test.want)
			}
		})
	}
}

func TestChunkAssemblerRejectsTooLarge(t *testing.T) {
	assembler := chunkAssembler{max: 8}
	raw, err := json.Marshal(chunkFrame{
		Type:       "rpc_chunk",
		ChunkID:    "rpc-1",
		Index:      0,
		Count:      1,
		ByteLength: 9,
		Data:       base64.StdEncoding.EncodeToString([]byte("123456789")),
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := assembler.Accept(raw); !errors.Is(err, ErrChunkInvalid) {
		t.Fatalf("error = %v, want ErrChunkInvalid", err)
	}
}

func TestFrameReaderNormalFrame(t *testing.T) {
	const frame = `{"type":"command_output","text":"ok"}`
	reader := newFrameReader(ndjson.NewReader(strings.NewReader(frame+"\n"), defaultMaxFrame))
	got, err := reader.ReadFrame(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != frame {
		t.Fatalf("frame = %q, want %q", got, frame)
	}
}

func TestFrameReaderChunkedFrame(t *testing.T) {
	payload := []byte(`{"type":"command_output","text":"` + strings.Repeat("x", 4096) + `"}`)
	frames := testChunkFrames(t, payload, 3)
	var input strings.Builder
	for _, frame := range frames {
		input.Write(frame)
		input.WriteByte('\n')
	}
	reader := newFrameReader(ndjson.NewReader(strings.NewReader(input.String()), defaultMaxFrame))
	got, err := reader.ReadFrame(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(payload) {
		t.Fatalf("frame = %d bytes, want %d", len(got), len(payload))
	}
}

func TestFrameReaderInterruptedSequence(t *testing.T) {
	frames := testChunkFrames(t, []byte(`{"type":"command_output","text":"hello"}`), 2)
	input := string(frames[0]) + "\n" + `{"type":"agent_end"}` + "\n"
	reader := newFrameReader(ndjson.NewReader(strings.NewReader(input), defaultMaxFrame))
	if _, err := reader.ReadFrame(context.Background()); !errors.Is(err, ErrChunkInterrupted) {
		t.Fatalf("error = %v, want ErrChunkInterrupted", err)
	}
}

func TestFrameReaderBufferedFrames(t *testing.T) {
	reader := newFrameReader(ndjson.NewReader(strings.NewReader(""), defaultMaxFrame))
	if err := reader.Buffer([]byte(`{"type":"first"}`)); err != nil {
		t.Fatal(err)
	}
	if err := reader.Buffer([]byte(`{"type":"second"}`)); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`{"type":"first"}`, `{"type":"second"}`} {
		got, err := reader.ReadFrame(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != want {
			t.Fatalf("frame = %q, want %q", got, want)
		}
	}
}

func TestFrameReaderBufferedLimit(t *testing.T) {
	reader := newFrameReader(ndjson.NewReader(strings.NewReader(""), defaultMaxFrame))
	for range maxStartupFrames {
		if err := reader.Buffer([]byte(`{}`)); err != nil {
			t.Fatal(err)
		}
	}
	if err := reader.Buffer([]byte(`{}`)); err == nil {
		t.Fatal("Buffer accepted more than maxStartupFrames")
	}
}

func TestProcessReassemblesChunkedFrame(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)
	payload := []byte(`{"type":"command_output","text":"chunked output"}`)
	for _, frame := range testChunkFrames(t, payload, 3) {
		if _, err := input.Write(append(frame, '\n')); err != nil {
			t.Fatal(err)
		}
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeCommandOutput)
	})
	got, err := events[len(events)-1].AsEventCommandOutput()
	if err != nil {
		t.Fatal(err)
	}
	if got.Text != "chunked output" {
		t.Fatalf("output = %q, want chunked output", got.Text)
	}
}

func TestProcessRPCFrameErrorContinues(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)
	if _, err := input.Write([]byte(`{"type":"rpc_frame_error","error":"frame too large","originalType":"agent_end"}` + "\n")); err != nil {
		t.Fatal(err)
	}
	errorEvents := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeError)
	})
	got, err := errorEvents[len(errorEvents)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got.Error.Message, "frame too large") {
		t.Fatalf("error = %q, want frame too large", got.Error.Message)
	}

	if _, err := input.Write([]byte(`{"type":"command_output","text":"after error"}` + "\n")); err != nil {
		t.Fatal(err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeCommandOutput)
	})
	output, err := events[len(events)-1].AsEventCommandOutput()
	if err != nil {
		t.Fatal(err)
	}
	if output.Text != "after error" {
		t.Fatalf("output = %q, want after error", output.Text)
	}
}

func decodeChunkFrame(t *testing.T, raw []byte) chunkFrame {
	t.Helper()
	var frame chunkFrame
	if err := json.Unmarshal(raw, &frame); err != nil {
		t.Fatal(err)
	}
	return frame
}
