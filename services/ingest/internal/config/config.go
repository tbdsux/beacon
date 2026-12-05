// Package config loads the ingest service configuration from environment variables.
package config

import (
	"errors"
	"fmt"
	"net/netip"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// defaultTrustedProxies covers loopback and private networks, where Nginx and Docker peers live.
const defaultTrustedProxies = "127.0.0.0/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7"

// prefixRe keeps INGEST_PREFIX to plain path segments, which ServeMux accepts as a literal pattern.
var prefixRe = regexp.MustCompile(`^(/[A-Za-z0-9._~-]+)+$`)

type Config struct {
	Addr               string
	Prefix             string
	PostgresURL        string
	ClickhouseAddr     string
	ClickhouseUser     string
	ClickhousePassword string
	Secret             []byte
	BatchSize          int
	FlushInterval      time.Duration
	QueueCapacity      int
	GeoIPPath          string
	TrustedProxyHeader string
	// TrustedProxies are the peers whose TrustedProxyHeader is believed.
	TrustedProxies []netip.Prefix
	RateLimit      int
	RateBurst      int
	// KeyRateLimit caps requests per second through one API key's first-party proxy, in all: an abuse
	// guard, set above the busiest site's peak, since traffic from many addresses can use it up. One
	// IPv6 /48, and the visitors whose IP the proxy could not tell, get a tenth of it each.
	KeyRateLimit int
}

// Load reads configuration through getenv (os.Getenv in production).
func Load(getenv func(string) string) (Config, error) {
	get := func(key, fallback string) string {
		if v := strings.TrimSpace(getenv(key)); v != "" {
			return v
		}

		return fallback
	}

	var errs []error

	num := func(key string, fallback int) int {
		raw := get(key, strconv.Itoa(fallback))

		n, err := strconv.Atoi(raw)
		if err != nil || n <= 0 {
			errs = append(errs, fmt.Errorf("%s must be a positive integer, got %q", key, raw))

			return fallback
		}

		return n
	}

	cfg := Config{
		Addr:               get("INGEST_ADDR", ":8080"),
		Prefix:             "/" + strings.Trim(get("INGEST_PREFIX", "/x"), "/"),
		PostgresURL:        get("POSTGRES_URL", ""),
		ClickhouseAddr:     get("CLICKHOUSE_NATIVE_ADDR", "localhost:9000"),
		ClickhouseUser:     get("CLICKHOUSE_USER", "default"),
		ClickhousePassword: getenv("CLICKHOUSE_PASSWORD"),
		Secret:             []byte(getenv("INGEST_SECRET")),
		BatchSize:          num("BATCH_SIZE", 1000),
		FlushInterval:      time.Duration(num("FLUSH_INTERVAL_MS", 2000)) * time.Millisecond,
		QueueCapacity:      num("QUEUE_CAPACITY", 50000),
		GeoIPPath:          get("GEOIP_DB_PATH", ""),
		TrustedProxyHeader: get("TRUSTED_PROXY_HEADER", ""),
		RateLimit:          num("RATE_LIMIT_PER_SECOND", 20),
		RateBurst:          num("RATE_LIMIT_BURST", 60),
		KeyRateLimit:       num("RATE_LIMIT_PER_KEY", 1000),
	}

	if cfg.PostgresURL == "" {
		errs = append(errs, errors.New("POSTGRES_URL is required"))
	}

	if len(cfg.Secret) < 16 {
		errs = append(errs, errors.New("INGEST_SECRET must be at least 16 characters"))
	}

	switch cfg.Prefix {
	case "/":
		errs = append(errs, errors.New("INGEST_PREFIX must not be empty"))
	case "/healthz", "/readyz", "/metrics":
		errs = append(errs, fmt.Errorf("INGEST_PREFIX %q is reserved", cfg.Prefix))
	default:
		// ServeMux cleans request paths, so a prefix with dot segments would never match.
		if !prefixRe.MatchString(cfg.Prefix) || path.Clean(cfg.Prefix) != cfg.Prefix {
			errs = append(errs, fmt.Errorf("INGEST_PREFIX %q may only contain letters, digits and . _ ~ - segments, and no . or .. segments", cfg.Prefix))
		}
	}

	for raw := range strings.SplitSeq(get("TRUSTED_PROXY_CIDRS", defaultTrustedProxies), ",") {
		p, err := netip.ParsePrefix(strings.TrimSpace(raw))
		if err != nil {
			errs = append(errs, fmt.Errorf("TRUSTED_PROXY_CIDRS: %w", err))

			continue
		}

		cfg.TrustedProxies = append(cfg.TrustedProxies, UnmapPrefix(p))
	}

	return cfg, errors.Join(errs...)
}

// UnmapPrefix turns an IPv4-mapped IPv6 prefix (::ffff:10.0.0.0/104) into its IPv4 form, since client
// addresses are always unmapped before matching.
func UnmapPrefix(p netip.Prefix) netip.Prefix {
	if p.Addr().Is4In6() && p.Bits() >= 96 {
		p = netip.PrefixFrom(p.Addr().Unmap(), p.Bits()-96)
	}

	return p.Masked()
}
