package config

import (
	"testing"
	"time"
)

func TestLoad(t *testing.T) {
	env := map[string]string{
		"POSTGRES_URL":      "postgres://x",
		"INGEST_SECRET":     "0123456789abcdef",
		"INGEST_PREFIX":     "x/",
		"FLUSH_INTERVAL_MS": "500",
	}

	cfg, err := Load(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}

	if cfg.Prefix != "/x" || cfg.FlushInterval != 500*time.Millisecond || cfg.BatchSize != 1000 {
		t.Fatalf("unexpected config: %+v", cfg)
	}

	if len(cfg.TrustedProxies) != 6 || cfg.RateLimit != 20 || cfg.RateBurst != 60 || cfg.KeyRateLimit != 1000 {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}

	env["TRUSTED_PROXY_CIDRS"] = "::ffff:10.0.0.0/104"

	if cfg, err = Load(func(k string) string { return env[k] }); err != nil || cfg.TrustedProxies[0].String() != "10.0.0.0/8" {
		t.Fatalf("mapped CIDR must load as IPv4: %v %v", cfg.TrustedProxies, err)
	}

	for key, value := range map[string]string{
		"TRUSTED_PROXY_CIDRS": "10.0.0.1", "INGEST_PREFIX": "/x y", "RATE_LIMIT_BURST": "0",
	} {
		bad := map[string]string{"POSTGRES_URL": "postgres://x", "INGEST_SECRET": "0123456789abcdef", key: value}

		if _, err := Load(func(k string) string { return bad[k] }); err == nil {
			t.Errorf("%s=%q must be rejected", key, value)
		}
	}

	for _, prefix := range []string{"/metrics", "/{x}", "/a//b", "/.", "/..", "/a/..", "/./x", "/a/../healthz"} {
		bad := map[string]string{"POSTGRES_URL": "postgres://x", "INGEST_SECRET": "0123456789abcdef", "INGEST_PREFIX": prefix}

		if _, err := Load(func(k string) string { return bad[k] }); err == nil {
			t.Errorf("INGEST_PREFIX=%q must be rejected", prefix)
		}
	}

	env["INGEST_PREFIX"] = "/.well-known"

	if cfg, err := Load(func(k string) string { return env[k] }); err != nil || cfg.Prefix != "/.well-known" {
		t.Fatalf("INGEST_PREFIX=/.well-known must be accepted: %q %v", cfg.Prefix, err)
	}

	env["INGEST_SECRET"] = "short"
	env["BATCH_SIZE"] = "-1"

	if _, err := Load(func(k string) string { return env[k] }); err == nil {
		t.Fatal("expected validation errors")
	}
}
