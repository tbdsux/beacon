// Command ingest is the Beacon event ingestion service.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"beacon/ingest/internal/cache"
	"beacon/ingest/internal/clickhouse"
	"beacon/ingest/internal/config"
	"beacon/ingest/internal/enrich"
	"beacon/ingest/internal/handler"
	"beacon/ingest/internal/ingest"
	"beacon/ingest/internal/privacy"
	"beacon/ingest/internal/server"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(log)

	// `ingest healthcheck` is the Docker HEALTHCHECK: the distroless image has no shell or curl.
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		if err := healthcheck(os.Getenv("INGEST_ADDR")); err != nil {
			log.Error("unhealthy", "err", err)
			os.Exit(1)
		}

		return
	}

	if err := run(log); err != nil {
		log.Error("ingest stopped", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return fmt.Errorf("config: %w", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, cfg.PostgresURL)
	if err != nil {
		return fmt.Errorf("postgres pool: %w", err)
	}
	defer pool.Close()

	store := cache.NewStore(pool, cfg.PostgresURL, log)

	if loadErr := store.Load(ctx); loadErr != nil {
		log.Warn("initial config load failed; readyz stays down until it succeeds", "err", loadErr)
	}

	conn, err := clickhouse.Open(clickhouse.Options{
		Addr: cfg.ClickhouseAddr, User: cfg.ClickhouseUser, Password: cfg.ClickhousePassword,
	})
	if err != nil {
		return fmt.Errorf("clickhouse: %w", err)
	}
	defer conn.Close()

	geo, err := enrich.OpenGeoIP(cfg.GeoIPPath, log)
	if err != nil {
		return fmt.Errorf("geoip: %w", err)
	}
	defer geo.Close()

	datacenters, err := enrich.LoadDatacenters()
	if err != nil {
		return fmt.Errorf("datacenter ranges: %w", err)
	}

	events := clickhouse.NewWriter("events", clickhouse.BatchSender[clickhouse.EventRow](conn, clickhouse.InsertEvents),
		cfg.QueueCapacity, cfg.BatchSize, cfg.FlushInterval, log)
	vitals := clickhouse.NewWriter("web_vitals", clickhouse.BatchSender[clickhouse.VitalRow](conn, clickhouse.InsertVitals),
		cfg.QueueCapacity/4, cfg.BatchSize, cfg.FlushInterval, log)
	jsErrors := clickhouse.NewWriter("js_errors", clickhouse.BatchSender[clickhouse.ErrorRow](conn, clickhouse.InsertErrors),
		cfg.QueueCapacity/4, cfg.BatchSize, cfg.FlushInterval, log)

	storeCtx, stopStore := context.WithCancel(ctx)
	// Writers outlive the signal context so they can drain after the HTTP server stops.
	writerCtx, stopWriters := context.WithCancel(context.WithoutCancel(ctx))

	var background sync.WaitGroup

	background.Go(func() { events.Run(writerCtx) })
	background.Go(func() { vitals.Run(writerCtx) })
	background.Go(func() { jsErrors.Run(writerCtx) })
	background.Go(func() { store.Run(storeCtx) })

	stopBackground := func() {
		stopStore()
		stopWriters()
		background.Wait()
	}
	// Deferred after the closes above, so on any early return background work stops before they run.
	defer stopBackground()

	svc := &ingest.Service{
		Snapshot:    store.Snapshot,
		TouchKey:    store.TouchKey,
		Hasher:      privacy.NewHasher(cfg.Secret),
		Geo:         geo,
		Datacenters: datacenters,
		Events:      events,
		Vitals:      vitals,
		Errors:      jsErrors,
	}
	clientIP := handler.ClientIP(cfg.TrustedProxyHeader, cfg.TrustedProxies)
	h := handler.New(cfg.Prefix, svc, store.Snapshot, clientIP)
	started := time.Now()
	srv := server.New(server.Deps{
		Addr:         cfg.Addr,
		Prefix:       cfg.Prefix,
		Ingest:       h.Prefixed,
		Limits:       h.Limits,
		RateLimit:    cfg.RateLimit,
		RateBurst:    cfg.RateBurst,
		KeyRateLimit: cfg.KeyRateLimit,
		Ready: func(ctx context.Context) bool {
			return store.Snapshot() != nil && conn.Ping(ctx) == nil
		},
		Metrics: func() any {
			snap := store.Snapshot()
			websites := 0

			if snap != nil {
				websites = len(snap.Websites)
			}

			return map[string]any{
				"uptimeSeconds": int(time.Since(started).Seconds()),
				"cacheLoaded":   snap != nil,
				"websites":      websites,
				"events":        events.Stats(),
				"webVitals":     vitals.Stats(),
				"jsErrors":      jsErrors.Stats(),
			}
		},
	})

	serveErr := make(chan error, 1)

	go func() {
		log.Info("ingest listening", "addr", cfg.Addr, "prefix", cfg.Prefix)

		serveErr <- srv.ListenAndServe()
	}()

	select {
	case <-ctx.Done():
	case err := <-serveErr:
		if !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("serve: %w", err)
		}
	}

	// 5s here plus the writers' 8s drain stays under docker-compose's 15s stop_grace_period.
	shutdownCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Warn("http shutdown", "err", err)
	}

	stopBackground()
	log.Info("ingest stopped cleanly")

	return nil
}

// healthcheck asks the local server's /readyz (ClickHouse reachable, config cache loaded).
func healthcheck(addr string) error {
	if addr == "" {
		addr = ":8080"
	}

	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("INGEST_ADDR: %w", err)
	}

	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	url := "http://" + net.JoinHostPort(host, port) + "/readyz"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil) //nolint:gosec // URL comes from the operator's INGEST_ADDR
	if err != nil {
		return fmt.Errorf("readyz request: %w", err)
	}

	resp, err := http.DefaultClient.Do(req) //nolint:gosec // same local URL as above
	if err != nil {
		return fmt.Errorf("readyz: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("readyz: %s", resp.Status)
	}

	return nil
}
