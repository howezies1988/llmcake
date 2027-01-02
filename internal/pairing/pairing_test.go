package pairing

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPairingLifecycleAndSecurity(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2027, 1, 1, 18, 0, 0, 0, time.UTC)
	st := New(dir)
	st.now = func() time.Time { return now }

	sess, err := st.Start("onboard-test", "Onboard Test", "cursor", "http://127.0.0.1:8787")
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	if !strings.HasPrefix(sess.UserCode, "CAKE-") {
		t.Fatalf("unexpected user code: %q", sess.UserCode)
	}
	if !strings.Contains(sess.VerificationURL, "/app/#/pair?code=") {
		t.Fatalf("unexpected verification_url: %q", sess.VerificationURL)
	}

	// Pending before approval
	p1, err := st.Poll(sess.DeviceCode)
	if err != nil || p1.Status != StatusPending || p1.BotToken != "" {
		t.Fatalf("pending poll got (%+v, %v)", p1, err)
	}

	// Public status never leaks device_code
	pub, err := st.Status(sess.UserCode)
	if err != nil || pub.Status != StatusPending || pub.BotID != "onboard-test" {
		t.Fatalf("Status got (%+v, %v)", pub, err)
	}

	// Approve
	pub2, err := st.Approve(sess.UserCode, true)
	if err != nil || pub2.Status != StatusApproved {
		t.Fatalf("Approve got (%+v, %v)", pub2, err)
	}

	// First poll delivers token once
	p2, err := st.Poll(sess.DeviceCode)
	if err != nil || p2.Status != StatusApproved || !strings.HasPrefix(p2.BotToken, "lck_local_") {
		t.Fatalf("approved poll got (%+v, %v)", p2, err)
	}

	// Replay poll is rejected
	p3, err := st.Poll(sess.DeviceCode)
	if !errors.Is(err, ErrAlreadyFinal) || p3.BotToken != "" {
		t.Fatalf("replay poll should fail with ErrAlreadyFinal, got (%+v, %v)", p3, err)
	}

	// Plaintext token must NEVER appear on disk
	raw, err := os.ReadFile(filepath.Join(dir, storeFileName))
	if err != nil {
		t.Fatalf("read tokens file: %v", err)
	}
	if strings.Contains(string(raw), p2.BotToken) {
		t.Fatalf("plaintext token leaked into %s", storeFileName)
	}

	// VerifyToken succeeds for matching bot, fails for wrong bot
	who, err := st.VerifyToken(p2.BotToken, "onboard-test")
	if err != nil || who.ID != "onboard-test" {
		t.Fatalf("VerifyToken match got (%+v, %v)", who, err)
	}
	if _, err := st.VerifyToken(p2.BotToken, "other-bot"); !errors.Is(err, ErrWrongBot) {
		t.Fatalf("VerifyToken wrong bot got %v, want ErrWrongBot", err)
	}

	// Revoke invalidates token
	revoked, err := st.Revoke(p2.BotToken, "")
	if err != nil || revoked != 1 {
		t.Fatalf("Revoke got (%d, %v)", revoked, err)
	}
	if _, err := st.VerifyToken(p2.BotToken, "onboard-test"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("VerifyToken after revoke got %v, want ErrInvalidToken", err)
	}
}

func TestPairingDenyAndExpiry(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2027, 1, 1, 18, 0, 0, 0, time.UTC)
	st := New(dir)
	st.now = func() time.Time { return now }

	s1, err := st.Start("deny-bot", "Deny Bot", "codex", "")
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	if _, err := st.Approve(s1.UserCode, false); err != nil {
		t.Fatalf("Deny: %v", err)
	}
	p, err := st.Poll(s1.DeviceCode)
	if err != nil || p.Status != StatusDenied || p.BotToken != "" {
		t.Fatalf("denied poll got (%+v, %v)", p, err)
	}

	s2, err := st.Start("exp-bot", "Exp Bot", "aider", "")
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	now = now.Add(DefaultTTL + time.Second)
	if _, err := st.Poll(s2.DeviceCode); !errors.Is(err, ErrExpired) {
		t.Fatalf("expired poll got %v, want ErrExpired", err)
	}
	if _, err := st.Approve(s2.UserCode, true); !errors.Is(err, ErrExpired) {
		t.Fatalf("expired approve got %v, want ErrExpired", err)
	}
}
