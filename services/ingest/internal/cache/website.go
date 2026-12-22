// Package cache keeps an in-memory snapshot of websites, API keys and live routes synced from Postgres.
package cache

import (
	"crypto/sha256"
	"encoding/hex"
	"net/netip"
	"strings"
	"time"

	"beacon/ingest/internal/config"
)

type Website struct {
	ID               string
	Domain           string
	AllowedHostnames []string
	ExcludedPaths    []string
	ExcludedIPs      []netip.Prefix
	TrackOutbound    bool
	TrackDownloads   bool
	TrackWebVitals   bool
	TrackNotFound    bool
	TrackForms       bool
	TrackErrors      bool
	RespectDNT       bool
	// ExcludeDatacenters drops browser traffic from cloud provider IPs.
	ExcludeDatacenters bool
}

// AllowsHost accepts listed hostnames (or the site domain when none are listed) and their subdomains.
func (w *Website) AllowsHost(host string) bool {
	host = strings.TrimSuffix(strings.ToLower(host), ".")

	if host == "" || strings.HasPrefix(host, ".") || strings.Contains(host, "..") {
		return false
	}

	allowed := w.AllowedHostnames

	if len(allowed) == 0 {
		allowed = []string{w.Domain}
	}

	for _, h := range allowed {
		h = strings.Trim(strings.ToLower(strings.TrimSpace(h)), ".")

		if h != "" && (host == h || strings.HasSuffix(host, "."+h)) {
			return true
		}
	}

	return false
}

// ExcludesPath matches exact paths, or prefixes for patterns ending in `*` (e.g. `/admin/*`).
func (w *Website) ExcludesPath(path string) bool {
	for _, pattern := range w.ExcludedPaths {
		if prefix, ok := strings.CutSuffix(pattern, "*"); ok {
			if strings.HasPrefix(path, prefix) {
				return true
			}
		} else if path == pattern {
			return true
		}
	}

	return false
}

func (w *Website) ExcludesIP(ip netip.Addr) bool {
	for _, prefix := range w.ExcludedIPs {
		if prefix.Contains(ip) {
			return true
		}
	}

	return false
}

type APIKey struct {
	ID        string
	AllSites  bool
	Websites  map[string]struct{}
	ExpiresAt *time.Time
}

// Live reports whether the key can still write somewhere: not expired, and with a website.
func (k *APIKey) Live(now time.Time) bool {
	return (k.ExpiresAt == nil || !now.After(*k.ExpiresAt)) && (k.AllSites || len(k.Websites) > 0)
}

func (k *APIKey) Allows(websiteID string, now time.Time) bool {
	if k.ExpiresAt != nil && now.After(*k.ExpiresAt) {
		return false
	}

	if k.AllSites {
		return true
	}

	_, ok := k.Websites[websiteID]

	return ok
}

type Routes struct {
	Script     string
	Event      string
	PrevScript string
	PrevEvent  string
	AcceptPrev bool
}

func (r Routes) IsScript(name string) bool {
	return name == r.Script || (r.AcceptPrev && r.PrevScript != "" && name == r.PrevScript)
}

func (r Routes) IsEvent(name string) bool {
	return name == r.Event || (r.AcceptPrev && r.PrevEvent != "" && name == r.PrevEvent)
}

type Snapshot struct {
	Websites map[string]*Website
	// Keyed by SHA-256 hex of the full API key.
	Keys     map[string]*APIKey
	Routes   Routes
	SaltMode string
	LoadedAt time.Time
}

// Key finds an API key by its full token; nil when unknown.
func (s *Snapshot) Key(token string) *APIKey {
	digest := sha256.Sum256([]byte(token))

	return s.Keys[hex.EncodeToString(digest[:])]
}

func parsePrefixes(values []string) []netip.Prefix {
	prefixes := make([]netip.Prefix, 0, len(values))

	for _, v := range values {
		v = strings.TrimSpace(v)

		if p, err := netip.ParsePrefix(v); err == nil {
			prefixes = append(prefixes, config.UnmapPrefix(p))

			continue
		}

		if a, err := netip.ParseAddr(v); err == nil {
			prefixes = append(prefixes, netip.PrefixFrom(a.Unmap(), a.Unmap().BitLen()))
		}
	}

	return prefixes
}
