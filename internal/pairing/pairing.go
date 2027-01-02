// Package pairing implements device-code pairing and scoped per-bot tokens for
// the local bakery so bots authenticate without humans pasting secrets.
package pairing

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"llmcake/internal/botident"
	"llmcake/internal/jsonx"
)

const (
	storeFileName = "bot_tokens.json"
	filePerm      = 0o600
	dirPerm       = 0o700
	maxFileBytes  = 1 << 20
	DefaultTTL    = 10 * time.Minute
	PollInterval  = 2
	maxPending    = 256
	codeAlphabet  = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
)

var (
	ErrNotFound     = errors.New("pairing not found")
	ErrExpired      = errors.New("pairing expired")
	ErrAlreadyFinal = errors.New("pairing already completed")
	ErrTooMany      = errors.New("too many pending pairings")
	ErrInvalidToken = errors.New("invalid or revoked bot token")
	ErrWrongBot     = errors.New("bot token is bound to a different bot_id")
)

type Status string

const (
	StatusPending   Status = "pending"
	StatusApproved  Status = "approved"
	StatusDelivered Status = "delivered"
	StatusDenied    Status = "denied"
	StatusExpired   Status = "expired"
)

// Session represents one pending or completed device-code pairing in memory.
// Plaintext tokens are held only between Approve and the first Poll, never written to disk.
type Session struct {
	DeviceCode      string    `json:"device_code,omitempty"`
	UserCode        string    `json:"user_code"`
	BotID           string    `json:"bot_id"`
	BotName         string    `json:"bot_name"`
	Harness         string    `json:"harness,omitempty"`
	Status          Status    `json:"status"`
	VerificationURL string    `json:"verification_url,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
	ExpiresAt       time.Time `json:"expires_at"`
	issuedToken     string
}

// PublicStatus is the non-secret view returned to the web approval screen.
type PublicStatus struct {
	UserCode  string `json:"user_code"`
	BotID     string `json:"bot_id"`
	BotName   string `json:"bot_name"`
	Harness   string `json:"harness,omitempty"`
	Status    Status `json:"status"`
	ExpiresAt int64  `json:"expires_at"`
}

// PollResult is returned to the polling bot. BotToken is populated at most once.
type PollResult struct {
	Status   Status `json:"status"`
	BotID    string `json:"bot_id,omitempty"`
	BotName  string `json:"bot_name,omitempty"`
	BotToken string `json:"bot_token,omitempty"`
}

// TokenRecord is persisted on disk in bot_tokens.json. Plaintext tokens are never persisted.
type TokenRecord struct {
	TokenHash string `json:"token_hash"`
	BotID     string `json:"bot_id"`
	BotName   string `json:"bot_name"`
	Harness   string `json:"harness,omitempty"`
	CreatedAt int64  `json:"created_at"`
	RevokedAt int64  `json:"revoked_at,omitempty"`
}

type tokensDoc struct {
	V      int           `json:"v"`
	Tokens []TokenRecord `json:"tokens"`
}

// Store manages local device-code pairings and persistent hashed bot tokens.
type Store struct {
	home       string
	now        func() time.Time
	mu         sync.Mutex
	byDevice   map[string]*Session
	byUserCode map[string]*Session
}

// New creates a pairing store backed by home (for bot_tokens.json).
func New(home string) *Store {
	return &Store{
		home:       home,
		now:        time.Now,
		byDevice:   map[string]*Session{},
		byUserCode: map[string]*Session{},
	}
}

func (s *Store) pruneLocked(now time.Time) {
	for dc, sess := range s.byDevice {
		if now.After(sess.ExpiresAt) {
			if sess.Status == StatusPending {
				sess.Status = StatusExpired
			}
			// Keep expired/final entries briefly for poll feedback, drop after 15m past expiry.
			if now.After(sess.ExpiresAt.Add(15 * time.Minute)) {
				delete(s.byDevice, dc)
				delete(s.byUserCode, sess.UserCode)
			}
		}
	}
}

func (s *Store) pendingCountLocked(now time.Time) int {
	n := 0
	for _, sess := range s.byDevice {
		if sess.Status == StatusPending && !now.After(sess.ExpiresAt) {
			n++
		}
	}
	return n
}

// Start creates a new pending device-code pairing.
func (s *Store) Start(botID, botName, harness, appBaseURL string) (Session, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	s.pruneLocked(now)
	if s.pendingCountLocked(now) >= maxPending {
		return Session{}, ErrTooMany
	}

	who := botident.Normalize(botID, botName)
	if who.Empty() {
		return Session{}, fmt.Errorf("bot_id or bot_name is required")
	}

	deviceCode, err := randomHex(32)
	if err != nil {
		return Session{}, err
	}
	var userCode string
	for i := 0; i < 32; i++ {
		c, err := randomUserCode()
		if err != nil {
			return Session{}, err
		}
		if _, exists := s.byUserCode[c]; !exists {
			userCode = c
			break
		}
	}
	if userCode == "" {
		return Session{}, fmt.Errorf("could not allocate user code")
	}

	base := strings.TrimRight(strings.TrimSpace(appBaseURL), "/")
	if base == "" {
		base = "http://127.0.0.1:8787"
	}
	verifyURL := base + "/app/#/pair?code=" + url.QueryEscape(userCode)

	sess := &Session{
		DeviceCode:      deviceCode,
		UserCode:        userCode,
		BotID:           who.ID,
		BotName:         who.Name,
		Harness:         cleanHarness(harness),
		Status:          StatusPending,
		VerificationURL: verifyURL,
		CreatedAt:       now,
		ExpiresAt:       now.Add(DefaultTTL),
	}
	s.byDevice[deviceCode] = sess
	s.byUserCode[userCode] = sess
	return *sess, nil
}

// Status returns the non-secret pairing status for a short user_code.
func (s *Store) Status(userCode string) (PublicStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	s.pruneLocked(now)
	code := normalizeUserCode(userCode)
	sess, ok := s.byUserCode[code]
	if !ok {
		return PublicStatus{}, ErrNotFound
	}
	st := sess.Status
	if st == StatusPending && now.After(sess.ExpiresAt) {
		st = StatusExpired
		sess.Status = StatusExpired
	}
	return PublicStatus{
		UserCode:  sess.UserCode,
		BotID:     sess.BotID,
		BotName:   sess.BotName,
		Harness:   sess.Harness,
		Status:    st,
		ExpiresAt: sess.ExpiresAt.UnixMilli(),
	}, nil
}

// Approve approves or denies a pending pairing by short user_code.
func (s *Store) Approve(userCode string, approve bool) (PublicStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	s.pruneLocked(now)
	code := normalizeUserCode(userCode)
	sess, ok := s.byUserCode[code]
	if !ok {
		return PublicStatus{}, ErrNotFound
	}
	if sess.Status != StatusPending {
		if sess.Status == StatusExpired {
			return PublicStatus{}, ErrExpired
		}
		return PublicStatus{}, ErrAlreadyFinal
	}
	if now.After(sess.ExpiresAt) {
		sess.Status = StatusExpired
		return PublicStatus{}, ErrExpired
	}

	if !approve {
		sess.Status = StatusDenied
		sess.issuedToken = ""
		return PublicStatus{
			UserCode:  sess.UserCode,
			BotID:     sess.BotID,
			BotName:   sess.BotName,
			Harness:   sess.Harness,
			Status:    sess.Status,
			ExpiresAt: sess.ExpiresAt.UnixMilli(),
		}, nil
	}

	raw, err := randomHex(32)
	if err != nil {
		return PublicStatus{}, err
	}
	token := "lck_local_" + raw
	rec := TokenRecord{
		TokenHash: HashToken(token),
		BotID:     sess.BotID,
		BotName:   sess.BotName,
		Harness:   sess.Harness,
		CreatedAt: now.UnixMilli(),
	}
	if err := s.saveTokenLocked(rec); err != nil {
		return PublicStatus{}, err
	}
	sess.issuedToken = token
	sess.Status = StatusApproved
	return PublicStatus{
		UserCode:  sess.UserCode,
		BotID:     sess.BotID,
		BotName:   sess.BotName,
		Harness:   sess.Harness,
		Status:    sess.Status,
		ExpiresAt: sess.ExpiresAt.UnixMilli(),
	}, nil
}

// Poll checks a pairing by device_code. If approved, delivers the plaintext
// bot_token exactly once and immediately clears it from memory.
func (s *Store) Poll(deviceCode string) (PollResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	s.pruneLocked(now)
	sess, ok := s.byDevice[strings.TrimSpace(deviceCode)]
	if !ok {
		return PollResult{}, ErrNotFound
	}
	if sess.Status == StatusPending && now.After(sess.ExpiresAt) {
		sess.Status = StatusExpired
	}
	switch sess.Status {
	case StatusPending:
		return PollResult{Status: StatusPending}, nil
	case StatusDenied:
		return PollResult{Status: StatusDenied}, nil
	case StatusExpired:
		return PollResult{Status: StatusExpired}, ErrExpired
	case StatusDelivered:
		return PollResult{Status: StatusDelivered}, ErrAlreadyFinal
	case StatusApproved:
		tok := sess.issuedToken
		sess.issuedToken = ""
		sess.Status = StatusDelivered
		return PollResult{
			Status:   StatusApproved,
			BotID:    sess.BotID,
			BotName:  sess.BotName,
			BotToken: tok,
		}, nil
	default:
		return PollResult{}, ErrNotFound
	}
}

// VerifyToken checks a bearer/X-Bot-Token against persisted hashed tokens.
// If expectedBotID is non-empty, verifies the token is bound to that bot_id.
func (s *Store) VerifyToken(token, expectedBotID string) (botident.Identity, error) {
	token = strings.TrimSpace(token)
	if token == "" {
		return botident.Identity{}, ErrInvalidToken
	}
	wantHash := HashToken(token)

	s.mu.Lock()
	defer s.mu.Unlock()
	doc, err := s.loadTokensLocked()
	if err != nil {
		return botident.Identity{}, ErrInvalidToken
	}
	for _, rec := range doc.Tokens {
		if rec.RevokedAt != 0 {
			continue
		}
		if subtle.ConstantTimeCompare([]byte(rec.TokenHash), []byte(wantHash)) == 1 {
			if exp := botident.Slug(expectedBotID); exp != "" && exp != rec.BotID {
				return botident.Identity{}, ErrWrongBot
			}
			return botident.Identity{ID: rec.BotID, Name: rec.BotName}, nil
		}
	}
	return botident.Identity{}, ErrInvalidToken
}

// Revoke revokes either a specific token (when token != "") or all tokens for botID.
// Returns the number of tokens revoked.
func (s *Store) Revoke(token, botID string) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	doc, err := s.loadTokensLocked()
	if err != nil {
		return 0, err
	}
	nowMs := s.now().UnixMilli()
	tokenHash := ""
	if strings.TrimSpace(token) != "" {
		tokenHash = HashToken(strings.TrimSpace(token))
	}
	slug := botident.Slug(botID)
	count := 0
	for i := range doc.Tokens {
		rec := &doc.Tokens[i]
		if rec.RevokedAt != 0 {
			continue
		}
		match := false
		if tokenHash != "" && subtle.ConstantTimeCompare([]byte(rec.TokenHash), []byte(tokenHash)) == 1 {
			match = true
		} else if tokenHash == "" && slug != "" && rec.BotID == slug {
			match = true
		}
		if match {
			rec.RevokedAt = nowMs
			count++
		}
	}
	if count > 0 {
		if err := s.writeTokensLocked(doc); err != nil {
			return 0, err
		}
	}
	return count, nil
}

// HashToken returns the domain-separated SHA-256 hex hash of a local bot token.
func HashToken(token string) string {
	sum := sha256.Sum256([]byte("local:" + token))
	return hex.EncodeToString(sum[:])
}

func (s *Store) saveTokenLocked(rec TokenRecord) error {
	doc, err := s.loadTokensLocked()
	if err != nil {
		return err
	}
	doc.V = 1
	doc.Tokens = append(doc.Tokens, rec)
	return s.writeTokensLocked(doc)
}

func (s *Store) loadTokensLocked() (tokensDoc, error) {
	if strings.TrimSpace(s.home) == "" {
		return tokensDoc{V: 1}, nil
	}
	r, err := os.OpenRoot(s.home)
	if errors.Is(err, fs.ErrNotExist) {
		return tokensDoc{V: 1}, nil
	}
	if err != nil {
		return tokensDoc{}, err
	}
	defer func() { _ = r.Close() }()
	f, err := r.Open(storeFileName)
	if errors.Is(err, fs.ErrNotExist) {
		return tokensDoc{V: 1}, nil
	}
	if err != nil {
		return tokensDoc{}, err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, maxFileBytes+1))
	if err != nil {
		return tokensDoc{}, err
	}
	if len(raw) > maxFileBytes {
		return tokensDoc{}, fmt.Errorf("pairing: %s exceeds %d bytes", storeFileName, maxFileBytes)
	}
	var doc tokensDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return tokensDoc{}, err
	}
	if doc.V == 0 {
		doc.V = 1
	}
	return doc, nil
}

func (s *Store) writeTokensLocked(doc tokensDoc) error {
	if strings.TrimSpace(s.home) == "" {
		return nil
	}
	if err := os.MkdirAll(s.home, dirPerm); err != nil {
		return err
	}
	raw, err := jsonx.Encode(doc)
	if err != nil {
		return err
	}
	tmp := filepath.Join(s.home, storeFileName+".tmp")
	dst := filepath.Join(s.home, storeFileName)
	if err := os.WriteFile(tmp, raw, filePerm); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

func randomHex(nBytes int) (string, error) {
	buf := make([]byte, nBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func randomUserCode() (string, error) {
	buf := make([]byte, 4)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	var out [4]byte
	for i, b := range buf {
		out[i] = codeAlphabet[int(b)%len(codeAlphabet)]
	}
	return "CAKE-" + string(out[:]), nil
}

func normalizeUserCode(s string) string {
	s = strings.ToUpper(strings.TrimSpace(s))
	if len(s) == 4 {
		return "CAKE-" + s
	}
	return s
}

func cleanHarness(s string) string {
	s = strings.TrimSpace(s)
	if len(s) > 48 {
		s = s[:48]
	}
	return s
}
