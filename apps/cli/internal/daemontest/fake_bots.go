package daemontest

import (
	"fmt"
	"strings"
)

// deriveAvatar 与契约一致的 FNV-1a 32-bit 派生：abs(int32(hash)) % 5。
func deriveAvatar(id string) string {
	hash := uint32(2166136261)
	for i := 0; i < len(id); i++ {
		hash ^= uint32(id[i])
		hash *= 16777619
	}
	n := int64(int32(hash))
	if n < 0 {
		n = -n
	}
	return fmt.Sprintf("blob-%d", n%5)
}

func (d *FakeDaemon) suggestBot(params map[string]any) (any, *RPCError) {
	color := str(params["color"])
	if color != "" && !colorPattern.MatchString(color) {
		return nil, rpcError(-32004, "invalid_color", "invalid color: "+color)
	}
	if color == "" {
		color = fakeDefaultColor
	}
	name := fmt.Sprintf("suggest-%d", len(d.bots)+1)
	return map[string]any{
		"name":      name,
		"color":     color,
		"avatar":    deriveAvatar(name),
		"workspace": fakeWorkspaceRoot + "/" + name,
	}, nil
}

func (d *FakeDaemon) createBot(params map[string]any) (any, *RPCError) {
	d.seq++
	name := str(params["name"])
	if name == "" {
		name = fmt.Sprintf("bot-%d", d.seq)
	}
	if !botRefPattern.MatchString(name) {
		return nil, rpcError(-32003, "invalid_bot_name", "invalid bot name: "+name)
	}
	color := str(params["color"])
	if color == "" {
		color = fakeDefaultColor
	}
	if !colorPattern.MatchString(color) {
		return nil, rpcError(-32004, "invalid_color", "invalid color: "+color)
	}
	avatar := str(params["avatar"])
	if avatar != "" && !avatarPattern.MatchString(avatar) {
		return nil, invalidParams("invalid avatar: " + avatar)
	}
	id := fmt.Sprintf("bot-%d", d.seq)
	if name == "odela" {
		id = "odela"
	}
	if avatar == "" {
		avatar = deriveAvatar(id)
	}
	bot := map[string]any{
		"id":                   id,
		"name":                 name,
		"color":                color,
		"avatar":               avatar,
		"workspace":            fakeWorkspaceRoot + "/" + name,
		"agent":                fakeDefaultAgent,
		"terminal_ref":         fmt.Sprintf("t%d", d.seq),
		"created_at":           fmt.Sprintf("2026-01-01T00:00:%02d.000Z", d.seq),
		"status":               nil,
		"last_message":         nil,
		"unread_count":         0,
		"last_read_message_id": nil,
	}
	d.bots = append(d.bots, bot)
	d.messages[id] = nil
	return map[string]any{"bot": bot}, nil
}

func (d *FakeDaemon) updateBot(params map[string]any) (any, *RPCError) {
	id := str(params["id"])
	if strings.TrimSpace(id) == "" {
		return nil, invalidParams("id is required")
	}
	bot, rpcErr := d.resolveBotLocked(id)
	if rpcErr != nil {
		return nil, rpcErr
	}
	name, hasName := params["name"]
	color, hasColor := params["color"]
	avatar, hasAvatar := params["avatar"]
	if !hasName && !hasColor && !hasAvatar {
		return nil, invalidParams("at least one of name/color/avatar is required")
	}
	if hasName {
		newName := str(name)
		if !botRefPattern.MatchString(newName) {
			return nil, rpcError(-32003, "invalid_bot_name", "invalid bot name: "+newName)
		}
		for _, other := range d.bots {
			if str(other["id"]) != str(bot["id"]) && str(other["name"]) == newName {
				return nil, invalidParams("bot name already exists: " + newName)
			}
		}
	}
	if hasColor && !colorPattern.MatchString(str(color)) {
		return nil, rpcError(-32004, "invalid_color", "invalid color: "+str(color))
	}
	if hasAvatar && !avatarPattern.MatchString(str(avatar)) {
		return nil, invalidParams("invalid avatar: " + str(avatar))
	}
	if hasName {
		bot["name"] = str(name)
	}
	if hasColor {
		bot["color"] = str(color)
	}
	if hasAvatar {
		bot["avatar"] = str(avatar)
	}
	return map[string]any{"bot": bot}, nil
}

func (d *FakeDaemon) deleteBot(id string) (any, *RPCError) {
	for i, bot := range d.bots {
		if str(bot["id"]) == id {
			d.bots = append(d.bots[:i], d.bots[i+1:]...)
			delete(d.messages, id)
			for attID, owner := range d.attachmentBot {
				if owner == id {
					delete(d.attachmentBot, attID)
					delete(d.attachments, attID)
					delete(d.attachmentData, attID)
				}
			}
			return map[string]any{"deleted": true, "id": id}, nil
		}
	}
	return nil, rpcError(-32001, "bot_not_found", "bot not found: "+id)
}
