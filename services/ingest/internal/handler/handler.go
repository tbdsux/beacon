// Package handler holds the thin HTTP layer: decode, call the ingest service, respond.
package handler

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/netip"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"beacon/ingest/internal/cache"
	"beacon/ingest/internal/ingest"
)

const maxBodyBytes = 16 << 10

// ProxyHeader carries the visitor's IP from a first-party proxy (the SDK's proxyBeacon), or
// "unknown". It is believed only with a valid API key.
const ProxyHeader = "Beacon-Forwarded-For"

//go:embed all:assets
var assets embed.FS

var (
	eventPathPlaceholder = []byte("__BEACON_EVENT_PATH__")
	// eventPathRe matches the dashboard's path-segment rule; the path lands inside a JS string literal.
	eventPathRe = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$`)
)

type Handler struct {
	Prefix   string
	Service  *ingest.Service
	Snapshot func() *cache.Snapshot
	ClientIP func(*http.Request) netip.Addr
	script   []byte
	rendered atomic.Pointer[renderedScript]
}

// renderedScript is the tracker with the event path filled in, rebuilt only when the path changes.
type renderedScript struct {
	eventPath string
	body      []byte
	etag      string
}

func New(prefix string, svc *ingest.Service, snapshot func() *cache.Snapshot, clientIP func(*http.Request) netip.Addr) *Handler {
	script, _ := assets.ReadFile("assets/tracker.js") // absent until `pnpm --filter @beacon/tracker build`

	return &Handler{Prefix: prefix, Service: svc, Snapshot: snapshot, ClientIP: clientIP, script: script}
}

// Prefixed routes `<prefix>/<name>` to the tracker script or event endpoint using the live routes.
func (h *Handler) Prefixed(w http.ResponseWriter, r *http.Request) {
	snap := h.Snapshot()
	if snap == nil {
		http.Error(w, "starting", http.StatusServiceUnavailable)

		return
	}

	name := strings.TrimPrefix(r.URL.Path, h.Prefix+"/")

	switch {
	case snap.Routes.IsScript(name) && (r.Method == http.MethodGet || r.Method == http.MethodHead):
		h.serveScript(w, r, snap.Routes.Event)
	case snap.Routes.IsEvent(name) && r.Method == http.MethodPost:
		h.collect(w, r)
	case snap.Routes.IsEvent(name) && r.Method == http.MethodOptions:
		setCORS(w)
		w.Header().Set("Access-Control-Allow-Methods", "POST")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Access-Control-Max-Age", "86400")
		w.WriteHeader(http.StatusNoContent)
	default:
		http.NotFound(w, r)
	}
}

func (h *Handler) serveScript(w http.ResponseWriter, r *http.Request, eventPath string) {
	if len(h.script) == 0 {
		http.Error(w, "tracker not built", http.StatusServiceUnavailable)

		return
	}

	s := h.rendered.Load()

	if s == nil || s.eventPath != eventPath {
		if !eventPathRe.MatchString(eventPath) {
			http.Error(w, "invalid event path", http.StatusServiceUnavailable)

			return
		}

		body := bytes.ReplaceAll(h.script, eventPathPlaceholder, []byte(eventPath))
		sum := sha256.Sum256(body)
		s = &renderedScript{eventPath: eventPath, body: body, etag: `"` + hex.EncodeToString(sum[:8]) + `"`}
		h.rendered.Store(s)
	}

	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.Header().Set("ETag", s.etag)
	setCORS(w)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(s.body))
}

func (h *Handler) collect(w http.ResponseWriter, r *http.Request) {
	setCORS(w)

	apiKey, ok := bearerToken(r.Header.Get("Authorization"))
	if !ok {
		w.WriteHeader(http.StatusUnauthorized)

		return
	}

	proxiedIP, proxied := proxiedFor(r)

	var payload ingest.Payload

	if status := decodeJSON(w, r, &payload); status != http.StatusOK {
		http.Error(w, "invalid payload", status)

		return
	}

	err := h.Service.Handle(ingest.Request{
		Payload:        payload,
		ClientIP:       h.ClientIP(r),
		UserAgent:      r.UserAgent(),
		AcceptLanguage: r.Header.Get("Accept-Language"),
		Origin:         r.Header.Get("Origin"),
		DoNotTrack:     r.Header.Get("DNT") == "1" || r.Header.Get("Sec-GPC") == "1",
		APIKey:         apiKey,
		Proxied:        proxied,
		ProxiedIP:      proxiedIP,
		Now:            time.Now().UTC(),
	})

	w.WriteHeader(statusFor(err))
}

// Limits names what the rate limiter counts a request against: the client's IP, or for a proxied
// request with a live API key the visitor's IP plus the key, since one proxy speaks for many visitors.
// A proxied visitor's IPv6 counts per /48, the usual size of one customer's network, so a single
// connection cannot open hundreds of buckets and use up the key's ceiling. An unknown visitor IP
// comes back zero: such a request counts against the key alone, not the proxy's own address.
func (h *Handler) Limits(r *http.Request) (netip.Addr, string) {
	if ip, proxied := proxiedFor(r); proxied {
		token, ok := bearerToken(r.Header.Get("Authorization"))

		if snap := h.Snapshot(); ok && token != "" && snap != nil {
			if key := snap.Key(token); key != nil && key.Live(time.Now()) {
				if ip.Is6() {
					p, _ := ip.Prefix(48) // cannot fail: 48 fits every IPv6 address
					ip = p.Addr()
				}

				return ip, key.ID
			}
		}
	}

	return h.ClientIP(r), ""
}

// proxiedFor reads ProxyHeader: whether it is present, and the visitor IP in it (zero when unknown).
// Some platforms report the client with its port (Azure's "203.0.113.7:51234", "[2001:db8::1]:443").
func proxiedFor(r *http.Request) (netip.Addr, bool) {
	values := r.Header.Values(ProxyHeader)
	if len(values) == 0 {
		return netip.Addr{}, false
	}

	raw := strings.TrimSpace(values[0])

	if ip, err := netip.ParseAddr(raw); err == nil {
		return ip.Unmap(), true
	}

	if ap, err := netip.ParseAddrPort(raw); err == nil {
		return ap.Addr().Unmap(), true
	}

	return netip.Addr{}, true
}

// decodeJSON reads exactly one JSON value; it returns 413 past maxBodyBytes and 400 for anything else wrong.
func decodeJSON(w http.ResponseWriter, r *http.Request, v any) int {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))

	err := dec.Decode(v)
	if err == nil {
		if _, err = dec.Token(); errors.Is(err, io.EOF) {
			return http.StatusOK
		}
	}

	if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
		return http.StatusRequestEntityTooLarge
	}

	return http.StatusBadRequest
}

// bearerToken accepts no Authorization header, or "Bearer <token>" with the scheme in any case (RFC 9110).
func bearerToken(header string) (string, bool) {
	if header == "" {
		return "", true
	}

	scheme, token, _ := strings.Cut(header, " ")
	token = strings.TrimSpace(token)

	return token, strings.EqualFold(scheme, "Bearer") && token != ""
}

func statusFor(err error) int {
	switch {
	case err == nil, errors.Is(err, ingest.ErrIgnored):
		return http.StatusAccepted
	case errors.Is(err, ingest.ErrInvalidPayload):
		return http.StatusBadRequest
	case errors.Is(err, ingest.ErrUnauthorized):
		return http.StatusUnauthorized
	case errors.Is(err, ingest.ErrForbidden):
		return http.StatusForbidden
	case errors.Is(err, ingest.ErrUnknownWebsite):
		return http.StatusNotFound
	default:
		return http.StatusServiceUnavailable
	}
}

func setCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
}

// ClientIP believes trustedHeader only from trusted proxy peers. It walks the header right to left
// (X-Forwarded-For appends each hop) past trusted proxies and returns the first untrusted address.
func ClientIP(trustedHeader string, trustedProxies []netip.Prefix) func(*http.Request) netip.Addr {
	trusted := func(ip netip.Addr) bool {
		for _, p := range trustedProxies {
			if p.Contains(ip) {
				return true
			}
		}

		return false
	}

	return func(r *http.Request) netip.Addr {
		ap, err := netip.ParseAddrPort(r.RemoteAddr)
		if err != nil {
			return netip.Addr{}
		}

		ip := ap.Addr().Unmap()

		if trustedHeader == "" {
			return ip
		}

		hops := strings.Split(strings.Join(r.Header.Values(trustedHeader), ","), ",")

		for i := len(hops) - 1; i >= 0 && trusted(ip); i-- {
			hop, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
			if err != nil {
				break
			}

			ip = hop.Unmap()
		}

		return ip
	}
}
