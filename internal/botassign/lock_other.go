//go:build !darwin && !linux

package botassign

import "errors"

func flockExclusive(int) error {
	return errors.New("botassign: lock not supported")
}

func flockUnlock(int) error { return nil }
