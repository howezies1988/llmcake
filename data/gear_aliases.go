package data

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"sync"
)

//go:embed gear_aliases.json
var gearAliasesJSON []byte

var (
	aliasOnce sync.Once
	aliasErr  error
	gearAlias map[string]string
)

func loadGearAliases() {
	aliasOnce.Do(func() {
		var raw map[string]string
		if err := json.Unmarshal(gearAliasesJSON, &raw); err != nil {
			aliasErr = fmt.Errorf("data: gear aliases: %w", err)
			return
		}
		gearAlias = raw
	})
}

// CanonicalGearID maps a legacy catalog id to the current label slug.
// Unknown ids are returned unchanged.
func CanonicalGearID(id string) string {
	loadGearAliases()
	if id == "" || aliasErr != nil {
		return id
	}
	if next, ok := gearAlias[id]; ok {
		return next
	}
	return id
}

// GearAliases returns a copy of the legacy id map.
func GearAliases() map[string]string {
	loadGearAliases()
	out := make(map[string]string, len(gearAlias))
	for old, next := range gearAlias {
		out[old] = next
	}
	return out
}
