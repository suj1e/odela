package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// BtwAsk asks a side question without adding a transcript turn. An empty
// recordID starts a new topic; a known record id continues one. The returned
// record may be nil when core only streams btw.record/btw.delta events.
func (c *SocketClient) BtwAsk(ctx context.Context, question, recordID string) (*protocol.BtwRecord, error) {
	id := fmt.Sprintf("btw-ask-%d", c.nextID.Add(1))
	cmd, err := btwAskCommand(id, c.sessionID, question, recordID)
	if err != nil {
		return nil, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return nil, err
	}
	if !response.Ok {
		return nil, btwError("ask", response)
	}
	return btwRecordFromResult(response.Result)
}

// BtwCancel cancels the running side question for recordID. An empty id
// cancels whatever side question is active.
func (c *SocketClient) BtwCancel(ctx context.Context, recordID string) error {
	id := fmt.Sprintf("btw-cancel-%d", c.nextID.Add(1))
	cmd, err := btwCancelCommand(id, c.sessionID, recordID)
	if err != nil {
		return err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return err
	}
	if !response.Ok {
		return btwError("cancel", response)
	}
	return nil
}

// BtwHistory lists this session's side-question records. Core may answer with
// no result on adapters that do not keep history; that is not an error.
func (c *SocketClient) BtwHistory(ctx context.Context) ([]protocol.BtwRecord, error) {
	id := fmt.Sprintf("btw-history-%d", c.nextID.Add(1))
	cmd, err := btwHistoryCommand(id, c.sessionID)
	if err != nil {
		return nil, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return nil, err
	}
	if !response.Ok {
		return nil, btwError("history", response)
	}
	return btwRecordsFromResult(response.Result)
}

func btwError(operation string, response protocol.Response) error {
	if response.Error != nil && response.Error.Message != "" {
		return fmt.Errorf("client: btw %s: %s", operation, response.Error.Message)
	}
	return fmt.Errorf("client: btw %s failed", operation)
}

func btwAskCommand(id, sessionID, question, recordID string) (protocol.Command, error) {
	value := protocol.CommandBtwAsk{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Question:        question,
		Type:            protocol.CommandTypeBtwAsk,
	}
	if recordID = strings.TrimSpace(recordID); recordID != "" {
		value.RecordId = &recordID
	}
	var cmd protocol.Command
	err := cmd.FromCommandBtwAsk(value)
	return cmd, err
}

func btwCancelCommand(id, sessionID, recordID string) (protocol.Command, error) {
	value := protocol.CommandBtwCancel{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeBtwCancel,
	}
	if recordID = strings.TrimSpace(recordID); recordID != "" {
		value.RecordId = &recordID
	}
	var cmd protocol.Command
	err := cmd.FromCommandBtwCancel(value)
	return cmd, err
}

func btwHistoryCommand(id, sessionID string) (protocol.Command, error) {
	var cmd protocol.Command
	err := cmd.FromCommandBtwHistory(protocol.CommandBtwHistory{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeBtwHistory,
	})
	return cmd, err
}

// btwRecordFromResult accepts both shapes core adapters return: a nested
// record object or the record fields at the top level. A nil result means
// "accepted; watch events".
func btwRecordFromResult(result *map[string]interface{}) (*protocol.BtwRecord, error) {
	if result == nil {
		return nil, nil
	}
	raw := *result
	if value, ok := raw["record"]; ok {
		if value == nil {
			return nil, nil
		}
		record, err := decodeBtwRecord(value)
		if err != nil {
			return nil, err
		}
		return &record, nil
	}
	if _, ok := raw["id"]; ok {
		record, err := decodeBtwRecord(raw)
		if err != nil {
			return nil, err
		}
		return &record, nil
	}
	return nil, nil
}

// btwRecordsFromResult accepts the list keys core uses for history. A single
// record is still a valid history page for an adapter that only keeps one.
func btwRecordsFromResult(result *map[string]interface{}) ([]protocol.BtwRecord, error) {
	if result == nil {
		return nil, nil
	}
	raw := *result
	for _, key := range []string{"records", "history"} {
		value, ok := raw[key]
		if !ok {
			continue
		}
		return decodeBtwRecords(value)
	}
	if value, ok := raw["record"]; ok {
		if value == nil {
			return nil, nil
		}
		record, err := decodeBtwRecord(value)
		if err != nil {
			return nil, err
		}
		return []protocol.BtwRecord{record}, nil
	}
	return nil, nil
}

func decodeBtwRecords(value interface{}) ([]protocol.BtwRecord, error) {
	if value == nil {
		return nil, nil
	}
	data, err := json.Marshal(value)
	if err != nil {
		return nil, fmt.Errorf("client: decode btw history: %w", err)
	}
	var records []protocol.BtwRecord
	if err := json.Unmarshal(data, &records); err != nil {
		return nil, fmt.Errorf("client: decode btw history: %w", err)
	}
	return records, nil
}

func decodeBtwRecord(value interface{}) (protocol.BtwRecord, error) {
	data, err := json.Marshal(value)
	if err != nil {
		return protocol.BtwRecord{}, fmt.Errorf("client: decode btw record: %w", err)
	}
	var record protocol.BtwRecord
	if err := json.Unmarshal(data, &record); err != nil {
		return protocol.BtwRecord{}, fmt.Errorf("client: decode btw record: %w", err)
	}
	if record.Id == "" {
		return protocol.BtwRecord{}, errors.New("client: btw record has no id")
	}
	return record, nil
}
