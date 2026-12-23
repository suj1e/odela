package model

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"regexp"
	"time"
)

var (
	botIDPattern     = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
	messageIDPattern = regexp.MustCompile(`^m_[0-9a-f]{12}$`)
)

// ValidBotID reports whether id is safe to use as a directory name.
func ValidBotID(id string) bool {
	return botIDPattern.MatchString(id)
}

// ValidMessageID reports whether id matches m_ + 12 lowercase hex.
func ValidMessageID(id string) bool {
	return messageIDPattern.MatchString(id)
}

// NewID returns prefix + "_" + random hex, used for message, bot and attachment ids.
func NewID(prefix string) string {
	var buf [6]byte
	if _, err := rand.Read(buf[:]); err != nil {
		// crypto/rand failure is practically unreachable; fall back to time
		// so the daemon never panics over an id.
		return fmt.Sprintf("%s_%x", prefix, time.Now().UnixNano())
	}
	return prefix + "_" + hex.EncodeToString(buf[:])
}

// Timestamp formats t as RFC3339 UTC with millisecond precision.
func Timestamp(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z07:00")
}

// NowTimestamp is Timestamp(time.Now()).
func NowTimestamp() string {
	return Timestamp(time.Now())
}
