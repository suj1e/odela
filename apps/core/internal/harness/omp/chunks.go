package omp

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"unicode/utf8"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
)

const (
	// OMP v2 reassembles oversized stdout frames up to this logical size.
	maxLogicalFrame = 64 << 20
	// Startup frames before the negotiation response are few; cap the buffer
	// so a broken harness cannot grow it without bound.
	maxStartupFrames = 16
)

var (
	// ErrChunkInvalid means an rpc_chunk payload does not follow the v2 framing
	// contract. The stream is no longer trustworthy and the process must end.
	ErrChunkInvalid = errors.New("omp: invalid rpc_chunk")
	// ErrChunkInterrupted means a normal frame arrived before a chunk sequence
	// completed. OMP promises chunk sequences are uninterrupted.
	ErrChunkInterrupted = errors.New("omp: rpc_chunk sequence interrupted")
)

// frameHead identifies a physical stdout frame without decoding harness fields.
type frameHead struct {
	Type string `json:"type"`
}

// chunkFrame is the v2 transport envelope. Its data becomes one ordinary
// logical frame after reassembly.
type chunkFrame struct {
	Type       string `json:"type"`
	ChunkID    string `json:"chunkId"`
	Index      int    `json:"index"`
	Count      int    `json:"count"`
	ByteLength int    `json:"byteLength"`
	Data       string `json:"data"`
}

// chunkAssembler validates and joins one rpc_chunk sequence. It is owned by a
// single frameReader goroutine and does not lock.
type chunkAssembler struct {
	id         string
	count      int
	next       int
	byteLength int
	buf        []byte
	max        int
}

func (a *chunkAssembler) active() bool { return a.id != "" }

func (a *chunkAssembler) reset() {
	a.id = ""
	a.count = 0
	a.next = 0
	a.byteLength = 0
	a.buf = nil
}

func (a *chunkAssembler) maxBytes() int {
	if a.max > 0 {
		return a.max
	}
	return maxLogicalFrame
}

// Accept consumes one rpc_chunk frame. A completed sequence returns the
// reassembled JSON; incomplete sequences return nil, nil.
func (a *chunkAssembler) Accept(raw []byte) ([]byte, error) {
	var frame chunkFrame
	if err := json.Unmarshal(raw, &frame); err != nil {
		a.reset()
		return nil, fmt.Errorf("%w: decode: %v", ErrChunkInvalid, err)
	}
	if frame.Type != "rpc_chunk" {
		a.reset()
		return nil, fmt.Errorf("%w: type %q", ErrChunkInvalid, frame.Type)
	}
	if frame.ChunkID == "" {
		a.reset()
		return nil, fmt.Errorf("%w: empty chunkId", ErrChunkInvalid)
	}
	if frame.Count < 1 {
		a.reset()
		return nil, fmt.Errorf("%w: count %d", ErrChunkInvalid, frame.Count)
	}
	if frame.ByteLength <= 0 || frame.ByteLength > a.maxBytes() {
		a.reset()
		return nil, fmt.Errorf("%w: byteLength %d (limit %d)", ErrChunkInvalid, frame.ByteLength, a.maxBytes())
	}
	if frame.Index < 0 || frame.Index >= frame.Count {
		a.reset()
		return nil, fmt.Errorf("%w: index %d count %d", ErrChunkInvalid, frame.Index, frame.Count)
	}

	if !a.active() {
		if frame.Index != 0 {
			a.reset()
			return nil, fmt.Errorf("%w: first index %d", ErrChunkInvalid, frame.Index)
		}
		a.id = frame.ChunkID
		a.count = frame.Count
		a.next = 0
		a.byteLength = frame.ByteLength
		capacity := min(frame.ByteLength, 64<<10)
		a.buf = make([]byte, 0, capacity)
	} else {
		oldID := a.id
		oldCount := a.count
		oldByteLength := a.byteLength
		oldNext := a.next
		if frame.ChunkID != oldID {
			a.reset()
			return nil, fmt.Errorf("%w: chunkId changed from %q to %q", ErrChunkInvalid, oldID, frame.ChunkID)
		}
		if frame.Count != oldCount {
			a.reset()
			return nil, fmt.Errorf("%w: count changed from %d to %d", ErrChunkInvalid, oldCount, frame.Count)
		}
		if frame.ByteLength != oldByteLength {
			a.reset()
			return nil, fmt.Errorf("%w: byteLength changed from %d to %d", ErrChunkInvalid, oldByteLength, frame.ByteLength)
		}
		if frame.Index != oldNext {
			a.reset()
			return nil, fmt.Errorf("%w: index %d, want %d", ErrChunkInvalid, frame.Index, oldNext)
		}
	}

	part, err := base64.StdEncoding.DecodeString(frame.Data)
	if err != nil {
		a.reset()
		return nil, fmt.Errorf("%w: decode data: %v", ErrChunkInvalid, err)
	}
	remaining := a.byteLength - len(a.buf)
	if len(part) > remaining {
		a.reset()
		return nil, fmt.Errorf("%w: decoded %d bytes with %d remaining", ErrChunkInvalid, len(part), remaining)
	}
	a.buf = append(a.buf, part...)
	a.next++

	if a.next < a.count {
		return nil, nil
	}
	if len(a.buf) != a.byteLength {
		want := a.byteLength
		got := len(a.buf)
		a.reset()
		return nil, fmt.Errorf("%w: reassembled %d bytes, want %d", ErrChunkInvalid, got, want)
	}

	complete := a.buf
	a.reset()
	if !utf8.Valid(complete) {
		return nil, fmt.Errorf("%w: reassembled frame is not UTF-8", ErrChunkInvalid)
	}
	trimmed := bytes.TrimSpace(complete)
	if len(trimmed) == 0 || trimmed[0] != '{' || !json.Valid(trimmed) {
		return nil, fmt.Errorf("%w: reassembled frame is not one JSON object", ErrChunkInvalid)
	}
	return complete, nil
}

// frameReader turns physical OMP stdout lines into logical frames. Normal v1
// frames pass through unchanged; v2 rpc_chunk frames are reassembled first.
type frameReader struct {
	raw     *ndjson.Reader
	chunks  chunkAssembler
	pending [][]byte
}

func newFrameReader(raw *ndjson.Reader) *frameReader {
	return &frameReader{
		raw:    raw,
		chunks: chunkAssembler{max: maxLogicalFrame},
	}
}

func (r *frameReader) SetMax(max int) {
	if max <= 0 || max > maxLogicalFrame {
		max = maxLogicalFrame
	}
	r.chunks.max = max
}

// Buffer stores a startup frame until the process starts reading. The bytes are
// copied because ndjson.Reader owns the returned slice.
func (r *frameReader) Buffer(raw []byte) error {
	if len(r.pending) >= maxStartupFrames {
		return fmt.Errorf("omp: too many startup frames (%d)", maxStartupFrames)
	}
	r.pending = append(r.pending, append([]byte(nil), raw...))
	return nil
}

func (r *frameReader) nextRaw(ctx context.Context) ([]byte, error) {
	if len(r.pending) > 0 {
		raw := r.pending[0]
		r.pending = r.pending[1:]
		return raw, nil
	}
	return r.raw.ReadFrame(ctx)
}

// ReadFrame returns one logical frame. It keeps reading until a normal v1
// frame arrives or a v2 chunk sequence completes.
func (r *frameReader) ReadFrame(ctx context.Context) ([]byte, error) {
	for {
		raw, err := r.nextRaw(ctx)
		if err != nil {
			return nil, err
		}

		var head frameHead
		if err := json.Unmarshal(raw, &head); err != nil {
			if r.chunks.active() {
				return nil, fmt.Errorf("%w: undecodable frame: %v", ErrChunkInterrupted, err)
			}
			return raw, nil
		}

		if head.Type == "rpc_chunk" {
			complete, err := r.chunks.Accept(raw)
			if err != nil {
				return nil, err
			}
			if complete == nil {
				continue
			}
			return complete, nil
		}

		if r.chunks.active() {
			return nil, fmt.Errorf("%w: got %q", ErrChunkInterrupted, head.Type)
		}
		return raw, nil
	}
}
