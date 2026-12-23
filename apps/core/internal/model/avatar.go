package model

import "strconv"

// Avatar is one of the built-in blob shapes.
type Avatar string

const (
	AvatarBlob0 Avatar = "blob-0"
	AvatarBlob1 Avatar = "blob-1"
	AvatarBlob2 Avatar = "blob-2"
	AvatarBlob3 Avatar = "blob-3"
	AvatarBlob4 Avatar = "blob-4"
)

// Avatars is the ordered enum list.
var Avatars = []Avatar{AvatarBlob0, AvatarBlob1, AvatarBlob2, AvatarBlob3, AvatarBlob4}

// ValidAvatar reports whether raw is one of blob-0..blob-4.
func ValidAvatar(raw string) bool {
	switch Avatar(raw) {
	case AvatarBlob0, AvatarBlob1, AvatarBlob2, AvatarBlob3, AvatarBlob4:
		return true
	default:
		return false
	}
}

// DeriveAvatar derives the stable avatar from the Bot id using the same
// FNV-1a 32-bit algorithm as the desktop BlobAvatar implementation:
// hash = 2166136261; for each byte: hash ^= b; hash *= 16777619 (uint32);
// take abs(int32(hash)) % 5 -> blob-<n>.
func DeriveAvatar(id string) Avatar {
	hash := uint32(2166136261)
	for i := 0; i < len(id); i++ {
		hash ^= uint32(id[i])
		hash *= 16777619
	}
	abs := int64(int32(hash))
	if abs < 0 {
		abs = -abs
	}
	return Avatar("blob-" + strconv.FormatInt(abs%5, 10))
}

// EffectiveAvatar returns the explicit avatar when valid, otherwise derives
// it from the Bot id (legacy meta.json without avatar).
func EffectiveAvatar(id, explicit string) Avatar {
	if ValidAvatar(explicit) {
		return Avatar(explicit)
	}
	return DeriveAvatar(id)
}
