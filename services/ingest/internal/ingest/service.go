package ingest

import (
	"crypto/rand"
	"net/netip"
	"net/url"
	"path"
	"strings"
	"time"

	"beacon/ingest/internal/cache"
	"beacon/ingest/internal/clickhouse"
	"beacon/ingest/internal/enrich"
	"beacon/ingest/internal/privacy"
)

type Sink[T any] interface {
	Enqueue(row T) bool
}

// Request carries a decoded payload plus the request metadata needed for filtering and hashing.
type Request struct {
	Payload        Payload
	ClientIP       netip.Addr
	UserAgent      string
	AcceptLanguage string
	// Origin is the browser's Origin header; empty for non-browser clients.
	Origin     string
	DoNotTrack bool
	APIKey     string
	// Proxied marks a browser request forwarded by a first-party proxy (the SDK's proxyBeacon).
	// With a valid API key its headers are the browser's, browser rules still apply, and ProxiedIP
	// (the visitor's IP as the proxy saw it, zero when it could not tell) replaces the proxy's own.
	Proxied   bool
	ProxiedIP netip.Addr
	Now       time.Time
}

type Service struct {
	Snapshot    func() *cache.Snapshot
	TouchKey    func(keyID string)
	Hasher      *privacy.Hasher
	Geo         *enrich.GeoIP
	Datacenters *enrich.Datacenters
	Events      Sink[clickhouse.EventRow]
	Vitals      Sink[clickhouse.VitalRow]
	Errors      Sink[clickhouse.ErrorRow]
}

// visitor is the resolved, enriched identity of the request sender.
type visitor struct {
	site      *cache.Website
	page      *url.URL
	device    enrich.Device
	geo       enrich.Geo
	visitorID string
	visitID   string
	// When it happened: now, or for engagement the time of the pageview it adds to.
	at time.Time
}

// Handle validates and enqueues one payload. It never blocks and never stores the client IP.
func (s *Service) Handle(req Request) error {
	v, err := s.resolve(&req)
	if err != nil {
		return err
	}

	p := req.Payload

	if p.Type == "vitals" {
		return s.handleVitals(&req, v)
	}

	if p.Type == "error" {
		return s.handleError(&req, v)
	}

	eventType, ok := eventTypes[p.Type]
	if !ok {
		return ErrInvalidPayload
	}

	name := clip(strings.TrimSpace(p.Name), maxEventName)

	switch {
	case eventType == TypeCustom && name == "", eventType == TypeIdentify && strings.TrimSpace(p.ID) == "":
		return ErrInvalidPayload
	case eventType == TypeOutbound && !v.site.TrackOutbound, eventType == TypeDownload && !v.site.TrackDownloads,
		eventType == TypeNotFound && !v.site.TrackNotFound, eventType == TypeFormSubmit && !v.site.TrackForms:
		return ErrIgnored
	case eventType == TypePageview:
		name = ""
	case eventType == TypeFormSubmit:
		// Only which form it was: never a field's value, whatever the client sends.
		p.Props = map[string]any{"form": p.Props["form"]}
	}

	query := v.page.Query()
	ref := parseReferrer(p.Referrer, v.page.Hostname())
	row := clickhouse.EventRow{
		WebsiteID:      v.site.ID,
		VisitorID:      v.visitorID,
		VisitID:        v.visitID,
		DistinctID:     clip(p.ID, maxText),
		CreatedAt:      v.at,
		EventType:      eventType,
		EventName:      name,
		EventProps:     normalizeProps(p.Props),
		Hostname:       clip(strings.ToLower(v.page.Hostname()), maxText),
		URLPath:        clip(v.page.Path, maxText),
		URLQuery:       clip(v.page.RawQuery, maxText),
		PageTitle:      clip(p.Title, maxText),
		ReferrerDomain: ref.domain,
		ReferrerPath:   ref.path,
		UTMSource:      clip(query.Get("utm_source"), maxText),
		UTMMedium:      clip(query.Get("utm_medium"), maxText),
		UTMCampaign:    clip(query.Get("utm_campaign"), maxText),
		UTMTerm:        clip(query.Get("utm_term"), maxText),
		UTMContent:     clip(query.Get("utm_content"), maxText),
		Browser:        clip(v.device.Browser, maxShortField),
		BrowserVersion: clip(v.device.BrowserVersion, maxShortField),
		OS:             clip(v.device.OS, maxShortField),
		OSVersion:      clip(v.device.OSVersion, maxShortField),
		DeviceType:     v.device.DeviceType,
		Language:       firstLanguage(p.Language, req.AcceptLanguage),
		Country:        v.geo.Country,
		Region:         clip(v.geo.Region, maxText),
		City:           clip(v.geo.City, maxText),
	}

	if screenRe.MatchString(p.Screen) {
		row.Screen = p.Screen
	}

	if e := p.Engagement; e != nil && eventType == TypeEngagement {
		// A page cannot have been in use for longer than it was open.
		row.EngagedMs = uint32(min(max(e.Time, 0), max(e.Age, 0)))
		row.ScrollDepth = uint8(min(max(e.Scroll, 0), 100))

		if e.First {
			row.EngagedViews = 1
		}
	}

	if !s.Events.Enqueue(row) {
		return ErrOverloaded
	}

	return nil
}

func (s *Service) handleError(req *Request, v *visitor) error {
	if !v.site.TrackErrors {
		return ErrIgnored
	}

	if req.Payload.Error == nil {
		return ErrInvalidPayload
	}

	load := req.Payload.Load
	if !loadRe.MatchString(load) {
		load = rand.Text()
	}

	report := req.Payload.Error.normalize()
	row := clickhouse.ErrorRow{
		WebsiteID:      v.site.ID,
		CreatedAt:      v.at,
		PageLoadID:     load,
		URLPath:        clip(v.page.Path, maxText),
		Message:        report.Message,
		Source:         report.Source,
		Line:           report.Line,
		Column:         report.Column,
		Stack:          report.Stack,
		Browser:        clip(v.device.Browser, maxShortField),
		BrowserVersion: clip(v.device.BrowserVersion, maxShortField),
		OS:             clip(v.device.OS, maxShortField),
		DeviceType:     v.device.DeviceType,
		Country:        v.geo.Country,
	}

	if !s.Errors.Enqueue(row) {
		return ErrOverloaded
	}

	return nil
}

func (s *Service) handleVitals(req *Request, v *visitor) error {
	if !v.site.TrackWebVitals {
		return ErrIgnored
	}

	// Clients older than page load ids sent each page's vitals once, so a fresh id is right for them.
	load := req.Payload.Load
	if !loadRe.MatchString(load) {
		load = rand.Text()
	}

	for name, raw := range req.Payload.Props {
		value, ok := raw.(float64)
		if !ok {
			continue
		}

		rating, ok := rateVital(name, value)
		if !ok {
			continue
		}

		cause := req.Payload.Causes[name].clean(name)
		row := clickhouse.VitalRow{
			WebsiteID:       v.site.ID,
			CreatedAt:       req.Now,
			URLPath:         clip(v.page.Path, maxText),
			MetricName:      name,
			MetricValue:     value,
			Rating:          rating,
			DeviceType:      v.device.DeviceType,
			Browser:         clip(v.device.Browser, maxShortField),
			Country:         v.geo.Country,
			PageLoadID:      load,
			Target:          cause.Target,
			TargetURL:       cause.URL,
			InteractionType: cause.Type,
		}

		if !s.Vitals.Enqueue(row) {
			return ErrOverloaded
		}
	}

	return nil
}

// resolve authenticates the request, applies site rules and derives the hashed identity.
func (s *Service) resolve(req *Request) (*visitor, error) {
	snap := s.Snapshot()
	if snap == nil {
		return nil, ErrOverloaded
	}

	p := req.Payload
	site := snap.Websites[strings.ToLower(strings.TrimSpace(p.Website))]

	ip, userAgent, err := s.authenticate(req, snap, site)
	if err != nil {
		return nil, err
	}

	page, err := url.Parse(p.URL)
	if err != nil || (p.URL != "" && page.Scheme != "http" && page.Scheme != "https") {
		return nil, ErrInvalidPayload
	}

	// Server events carry their own visitor details; browser rules apply to everything else,
	// proxied browser requests included.
	server := req.APIKey != "" && !req.Proxied

	if !server && (p.URL == "" || !site.AllowsHost(page.Hostname()) || !allowsOrigin(site, req.Origin)) {
		return nil, ErrForbidden
	}

	if p.URL != "" {
		page.Path = cleanPath(page.Path)
	}

	device := enrich.ParseUA(userAgent)

	switch {
	case !server && device.Bot:
		return nil, ErrIgnored
	case !server && site.RespectDNT && req.DoNotTrack:
		return nil, ErrIgnored
	case ip.IsValid() && site.ExcludesIP(ip):
		return nil, ErrIgnored
	case !server && site.ExcludeDatacenters && s.Datacenters.Contains(ip):
		return nil, ErrIgnored
	case site.ExcludesPath(page.Path):
		return nil, ErrIgnored
	}

	// A report can arrive hours after its pageview. Dated back to it, the report gets the same visitor and
	// visit ids, even when the hour or the salt has changed since.
	at := req.Now

	if p.Type == "engagement" {
		age, err := p.Engagement.pageAge()
		if err != nil {
			return nil, err
		}

		at = at.Add(-age)
	}

	ipText := ""

	if ip.IsValid() {
		ipText = ip.String()
	}

	// Server events without IP or user agent would all share one visitor; the distinct id tells them apart.
	if server && ipText == "" && userAgent == "" && p.ID != "" {
		ipText = "id:" + p.ID
	}

	visitorID := s.Hasher.VisitorID(privacy.Mode(snap.SaltMode), site.ID, ipText, userAgent, at)

	return &visitor{
		site:      site,
		page:      page,
		device:    device,
		geo:       s.Geo.Lookup(ip),
		visitorID: visitorID,
		visitID:   s.Hasher.VisitID(visitorID, at),
		at:        at,
	}, nil
}

// authenticate checks the optional API key and returns the effective client IP and user agent.
// The key is checked before the website, so an invalid key cannot probe which website ids exist.
func (s *Service) authenticate(req *Request, snap *cache.Snapshot, site *cache.Website) (netip.Addr, string, error) {
	if req.APIKey == "" {
		if site == nil {
			return netip.Addr{}, "", ErrUnknownWebsite
		}

		return req.ClientIP, req.UserAgent, nil
	}

	key := snap.Key(req.APIKey)

	switch {
	case key == nil:
		return netip.Addr{}, "", ErrUnauthorized
	case site == nil:
		return netip.Addr{}, "", ErrUnknownWebsite
	case !key.Allows(site.ID, req.Now):
		return netip.Addr{}, "", ErrForbidden
	}

	if s.TouchKey != nil {
		s.TouchKey(key.ID)
	}

	// A proxy forwards the browser's own headers; the key vouches for the visitor IP it reports.
	if req.Proxied {
		return req.ProxiedIP, req.UserAgent, nil
	}

	// The request comes from the customer's server, so its own IP, user agent and Accept-Language
	// (Node's fetch sends "node" and "*") say nothing about the visitor: only forwarded values count.
	req.AcceptLanguage = ""

	var ip netip.Addr

	if forwarded, err := netip.ParseAddr(strings.TrimSpace(req.Payload.IP)); err == nil {
		ip = forwarded.Unmap()
	}

	return ip, req.Payload.UserAgent, nil
}

// allowsOrigin rejects browser requests sent from pages outside the site. "null" (sandboxed or opaque
// origins) has no hostname and never matches; no Origin at all means no browser cross-site request.
func allowsOrigin(site *cache.Website, origin string) bool {
	if origin == "" {
		return true
	}

	u, err := url.Parse(origin)

	return err == nil && site.AllowsHost(u.Hostname())
}

// cleanPath resolves dot segments and repeated slashes so path exclusions cannot be sidestepped, keeps
// a trailing slash, and turns a bare origin's empty path into "/".
func cleanPath(p string) string {
	clean := path.Clean("/" + p)

	if strings.HasSuffix(p, "/") && clean != "/" {
		clean += "/"
	}

	return clean
}
