//go:build darwin || linux

package botassign

import "syscall"

func flockExclusive(fd int) error {
	return syscall.Flock(fd, syscall.LOCK_EX)
}

func flockUnlock(fd int) error {
	return syscall.Flock(fd, syscall.LOCK_UN)
}
