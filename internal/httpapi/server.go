// Package httpapi serves the localhost claim API.
package httpapi

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"llmcake/internal/cartridge"
	cartridgesvc "llmcake/internal/cartridge/service"
	"llmcake/internal/catalog"
	"llmcake/internal/engine"
	"llmcake/internal/jsonx"
	"llmcake/internal/ledger"
	"llmcake/internal/pairing"
)

const (
	readHeaderTimeout = 2 * time.Second
	readTimeout       = 5 * time.Second
	writeTimeout      = 10 * time.Second
	idleTimeout       = 30 * time.Second
	maxHeaderBytes    = 8 << 10
	maxBodyBytes      = 4096
	maxPosts          = 32
)

// Backend is the claim engine the routes call.
type Backend interface {
	Claim(ctx context.Context, feedback string) (engine.Result, error)
	List(ctx context.Context) (engine.List, error)
	Catalog() *catalog.Catalog
	Home() string
}

var _ Backend = (*engine.Engine)(nil)

// Server is the HTTP API. POST /v1/claims is capped at 32 in flight.
type Server struct {
	backend      Backend
	webDir       string
	webOK        bool
	sem          chan struct{}
	logMu        sync.Mutex
	log          io.Writer
	mux          *http.ServeMux
	broker       *eventBroker
	cartridges   *cartridge.Registry
	cartridgeSvc *cartridgesvc.Service
	ledger       ledgerWatch
	pairing      *pairing.Store
}

// New builds the routes. A missing web directory does not disable /v1.
func New(b Backend, webDir string, logw io.Writer) *Server {
	if logw == nil {
		logw = io.Discard
	}
	s := &Server{
		backend:    b,
		webDir:     webDir,
		webOK:      dirExists(webDir),
		sem:        make(chan struct{}, maxPosts),
		log:        logw,
		mux:        http.NewServeMux(),
		broker:     newEventBroker(),
		cartridges: cartridgesvc.NewDefaultRegistry(b.Home()),
		pairing:    pairing.New(b.Home()),
	}
	s.cartridgeSvc = cartridgesvc.New(s.cartridges, cartridgesvc.Options{
		AwardPuzzleCake: s.awardPuzzleCake,
	})
	s.routes()
	return s
}

// Handler is the logged API handler, including static files.
func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(s.serve)
}

// HTTPServer applies the design timeouts. The error log is discarded so a
// request still produces exactly one stderr line.
func (s *Server) HTTPServer() *http.Server {
	return &http.Server{
		Handler:           s.Handler(),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
		ErrorLog:          log.New(io.Discard, "", 0),
	}
}

func (s *Server) serve(w http.ResponseWriter, r *http.Request) {
	cw := &capture{ResponseWriter: w, status: http.StatusOK}
	cw.Header().Set("X-Content-Type-Options", "nosniff")
	start := time.Now()
	if !loopbackHost(r.Host) {
		s.writeErr(cw, http.StatusBadRequest, "bad-request", "")
		s.writeLog(start, r, cw)
		return
	}
	s.mux.ServeHTTP(cw, r)
	s.writeLog(start, r, cw)
}

// loopbackHost is the DNS-rebinding check. A browser that rebinds an attacker
// name onto 127.0.0.1 still sends that name in Host. Only exact loopback names
// are served. The raw value is not logged and not copied into the response.

// checkWriteCSRF enforces JSON Content-Type, Sec-Fetch-Site, and loopback Origin
// on state-changing POST and PATCH endpoints so cross-site HTML forms cannot forge writes.
func (s *Server) checkWriteCSRF(w http.ResponseWriter, r *http.Request) bool {
	ct := strings.TrimSpace(r.Header.Get("Content-Type"))
	if ct == "" {
		if r.ContentLength > maxBodyBytes {
			w.Header().Set("Connection", "close")
		}
		s.writeErr(w, http.StatusUnsupportedMediaType, "unsupported-media-type", "")
		return false
	}
	mediaType, _, err := mime.ParseMediaType(ct)
	if err != nil || mediaType != "application/json" {
		s.writeErr(w, http.StatusUnsupportedMediaType, "unsupported-media-type", "")
		return false
	}
	if sfs := strings.ToLower(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site"))); sfs != "" {
		switch sfs {
		case "same-origin", "same-site", "none":
		default:
			s.writeErr(w, http.StatusForbidden, "forbidden", "")
			return false
		}
	}
	if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
		if !allowedLoopbackOrigin(origin) {
			s.writeErr(w, http.StatusForbidden, "forbidden", "")
			return false
		}
	}
	return true
}

func allowedLoopbackOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.User != nil || u.Host == "" {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false
	}
	if u.Path != "" && u.Path != "/" {
		return false
	}
	if u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	return loopbackHost(u.Host)
}

func loopbackHost(hostport string) bool {
	if hostport == "" {
		return false
	}
	for i := 0; i < len(hostport); i++ {
		if hostport[i] <= ' ' || hostport[i] == 0x7f {
			return false
		}
	}
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	} else if strings.HasPrefix(hostport, "[") && strings.HasSuffix(hostport, "]") {
		host = strings.TrimSuffix(strings.TrimPrefix(hostport, "["), "]")
	}
	switch host {
	case "127.0.0.1", "::1", "localhost":
		return true
	default:
		return false
	}
}

func (s *Server) writeLog(start time.Time, r *http.Request, cw *capture) {
	path := routePath(r.Pattern)
	line := fmt.Sprintf("ts=%s method=%s path=%s status=%d bytes=%d duration_ms=%d",
		start.UTC().Format(time.RFC3339Nano), r.Method, path, cw.status, cw.n, time.Since(start).Milliseconds())
	if cw.reason != "" {
		line += " reason=" + cw.reason
	}
	line += "\n"
	s.logMu.Lock()
	_, _ = s.log.Write([]byte(line))
	s.logMu.Unlock()
}

func routePath(pattern string) string {
	if pattern == "" {
		return "-"
	}
	if _, rest, ok := strings.Cut(pattern, " "); ok {
		return rest
	}
	return pattern
}

type errJSON struct {
	Error             string `json:"error"`
	Reason            string `json:"reason,omitempty"`
	Message           string `json:"message,omitempty"`
	RetryAfterSeconds int    `json:"retry_after_seconds,omitempty"`
}

type healthJSON struct {
	OK bool `json:"ok"`
}

func (s *Server) writeJSON(w http.ResponseWriter, status int, v any, reason string) {
	if cw, ok := w.(*capture); ok {
		cw.reason = reason
	}
	b, err := jsonx.Encode(v)
	if err != nil {
		if cw, ok := w.(*capture); ok {
			cw.reason = ""
		}
		msg := []byte("{\"error\":\"internal\"}\n")
		setJSONHeaders(w)
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write(msg)
		return
	}
	setJSONHeaders(w)
	w.WriteHeader(status)
	_, _ = w.Write(b) // #nosec G705 -- JSON from encoding/json with Content-Type application/json, not HTML
}

func setJSONHeaders(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// Awarded feedback is stored in the ledger only. Do not let a browser cache keep a second copy.
	w.Header().Set("Cache-Control", "no-store")
}

func (s *Server) writeErr(w http.ResponseWriter, status int, token, reason string) {
	s.writeJSON(w, status, errJSON{Error: token, Reason: reason}, reason)
}

func (s *Server) writeErrDetail(w http.ResponseWriter, status int, token, reason, message string, retryAfterSec int) {
	if retryAfterSec > 0 {
		w.Header().Set("Retry-After", fmt.Sprintf("%d", retryAfterSec))
	}
	s.writeJSON(w, status, errJSON{
		Error:             token,
		Reason:            reason,
		Message:           message,
		RetryAfterSeconds: retryAfterSec,
	}, reason)
}

func (s *Server) claimErr(w http.ResponseWriter, err error) {
	var nc *engine.NoCakeError
	if errors.As(err, &nc) {
		status := http.StatusUnprocessableEntity
		if nc.Reason == "cooldown" || nc.Reason == "rate-limited" {
			status = http.StatusTooManyRequests
		}
		s.writeErrDetail(w, status, "no-cake", nc.Reason, nc.HumanMessage(), nc.RetryAfterSec)
		return
	}
	if errors.Is(err, ledger.ErrBusy) {
		s.writeErr(w, http.StatusServiceUnavailable, "busy", "")
		return
	}
	s.writeErr(w, http.StatusInternalServerError, "internal", "")
}

type capture struct {
	http.ResponseWriter
	status int
	n      int
	wrote  bool
	reason string
}

func (c *capture) WriteHeader(status int) {
	if c.wrote {
		return
	}
	c.wrote = true
	c.status = status
	c.ResponseWriter.WriteHeader(status)
}

func (c *capture) Write(p []byte) (int, error) {
	if !c.wrote {
		c.WriteHeader(http.StatusOK)
	}
	n, err := c.ResponseWriter.Write(p)
	c.n += n
	return n, err
}

func (c *capture) Unwrap() http.ResponseWriter { return c.ResponseWriter }

func (c *capture) Flush() {
	if fl, ok := c.ResponseWriter.(http.Flusher); ok {
		fl.Flush()
	}
}

func underlyingWriter(w http.ResponseWriter) http.ResponseWriter {
	for range 8 {
		u, ok := w.(interface{ Unwrap() http.ResponseWriter })
		if !ok {
			return w
		}
		next := u.Unwrap()
		if next == nil || next == w {
			return w
		}
		w = next
	}
	return w
}
