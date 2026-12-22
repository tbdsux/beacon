package cache

import (
	"context"
	"fmt"
	"log/slog"
	"maps"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	notifyChannel = "ingest_config_changed"
	pollInterval  = 30 * time.Second
	touchInterval = time.Minute
	// Postgres query budgets: a stalled server must not block startup or wedge the reload loop.
	loadTimeout  = 10 * time.Second
	touchTimeout = 5 * time.Second
)

type Store struct {
	pool  *pgxpool.Pool
	dsn   string
	log   *slog.Logger
	snap  atomic.Pointer[Snapshot]
	touch chan string
}

func NewStore(pool *pgxpool.Pool, dsn string, log *slog.Logger) *Store {
	return &Store{pool: pool, dsn: dsn, log: log, touch: make(chan string, 256)}
}

// Snapshot returns nil until the first successful Load.
func (s *Store) Snapshot() *Snapshot {
	return s.snap.Load()
}

// TouchKey records API key usage; updates are throttled and dropped when the buffer is full.
func (s *Store) TouchKey(id string) {
	select {
	case s.touch <- id:
	default:
	}
}

func (s *Store) Load(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, loadTimeout)
	defer cancel()

	next := &Snapshot{
		Websites: map[string]*Website{},
		Keys:     map[string]*APIKey{},
		LoadedAt: time.Now(),
	}

	if err := s.loadSettings(ctx, next); err != nil {
		return err
	}

	if err := s.loadWebsites(ctx, next); err != nil {
		return err
	}

	if err := s.loadKeys(ctx, next); err != nil {
		return err
	}

	s.snap.Store(next)

	return nil
}

func (s *Store) loadSettings(ctx context.Context, snap *Snapshot) error {
	r := &snap.Routes

	err := s.pool.QueryRow(ctx, `
		SELECT salt_rotation_mode::text, tracker_script_name, ingest_event_path,
		       coalesce(previous_tracker_script_name, ''), coalesce(previous_ingest_event_path, ''),
		       accept_previous_paths
		FROM app.system_settings WHERE id = 1`,
	).Scan(&snap.SaltMode, &r.Script, &r.Event, &r.PrevScript, &r.PrevEvent, &r.AcceptPrev)
	if err != nil {
		return fmt.Errorf("load system settings: %w", err)
	}

	return nil
}

func (s *Store) loadWebsites(ctx context.Context, snap *Snapshot) error {
	rows, err := s.pool.Query(ctx, `
		SELECT id::text, domain, allowed_hostnames, excluded_paths, excluded_ips,
		       track_outbound, track_downloads, track_web_vitals, respect_dnt,
		       track_not_found, track_forms, track_errors, exclude_datacenters
		FROM app.websites WHERE is_active`)
	if err != nil {
		return fmt.Errorf("load websites: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var (
			w           Website
			excludedIPs []string
		)

		if err := rows.Scan(&w.ID, &w.Domain, &w.AllowedHostnames, &w.ExcludedPaths, &excludedIPs,
			&w.TrackOutbound, &w.TrackDownloads, &w.TrackWebVitals, &w.RespectDNT,
			&w.TrackNotFound, &w.TrackForms, &w.TrackErrors, &w.ExcludeDatacenters); err != nil {
			return fmt.Errorf("scan website: %w", err)
		}

		w.ExcludedIPs = parsePrefixes(excludedIPs)
		snap.Websites[w.ID] = &w
	}

	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate websites: %w", err)
	}

	return nil
}

func (s *Store) loadKeys(ctx context.Context, snap *Snapshot) error {
	// A key writes only where its owner may still manage the site: global superadmin keys everywhere,
	// other keys (website-scoped ones too) on their sites the owner owns, administers or is superadmin for.
	rows, err := s.pool.Query(ctx, `
		SELECT k.id::text, k.key_hash, k.expires_at,
		       (k.website_id IS NULL AND u.role = 'superadmin') AS all_sites,
		       ARRAY(
		         SELECT w.id::text FROM app.websites w
		         WHERE (w.id = k.website_id OR (k.website_id IS NULL AND u.role <> 'superadmin'))
		           AND (u.role = 'superadmin' OR w.owner_id = u.id OR EXISTS (
		             SELECT 1 FROM app.website_members m
		             WHERE m.website_id = w.id AND m.user_id = u.id AND m.role = 'admin'))
		       ) AS website_ids
		FROM app.api_keys k JOIN app.users u ON u.id = k.user_id
		WHERE 'write:events' = ANY(k.scopes)`)
	if err != nil {
		return fmt.Errorf("load api keys: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var (
			k    APIKey
			hash string
			ids  []string
		)

		if err := rows.Scan(&k.ID, &hash, &k.ExpiresAt, &k.AllSites, &ids); err != nil {
			return fmt.Errorf("scan api key: %w", err)
		}

		k.Websites = make(map[string]struct{}, len(ids))

		for _, id := range ids {
			k.Websites[id] = struct{}{}
		}

		snap.Keys[strings.ToLower(hash)] = &k
	}

	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate api keys: %w", err)
	}

	return nil
}

// Run reloads on Postgres NOTIFY and every 30s until ctx is cancelled. It returns only after its
// helper goroutines stop, so the pool can be closed right after.
func (s *Store) Run(ctx context.Context) {
	var wg sync.WaitGroup
	defer wg.Wait()

	notify := make(chan struct{}, 1)

	wg.Go(func() { s.listen(ctx, notify) })
	wg.Go(func() { s.touchLoop(ctx) })

	ticker := time.NewTicker(pollInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-notify:
		}

		if err := s.Load(ctx); err != nil && ctx.Err() == nil {
			s.log.Error("cache reload failed", "err", err)
		}
	}
}

func (s *Store) listen(ctx context.Context, notify chan<- struct{}) {
	for ctx.Err() == nil {
		err := s.listenOnce(ctx, notify)
		if ctx.Err() != nil {
			return
		}

		s.log.Warn("postgres listen interrupted; retrying", "err", err)

		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		}
	}
}

func (s *Store) listenOnce(ctx context.Context, notify chan<- struct{}) error {
	conn, err := pgx.Connect(ctx, s.dsn)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer conn.Close(context.WithoutCancel(ctx))

	if _, err := conn.Exec(ctx, "LISTEN "+notifyChannel); err != nil {
		return fmt.Errorf("listen: %w", err)
	}

	// Catch changes made while we were disconnected.
	select {
	case notify <- struct{}{}:
	default:
	}

	for {
		if _, err := conn.WaitForNotification(ctx); err != nil {
			return fmt.Errorf("wait for notification: %w", err)
		}

		select {
		case notify <- struct{}{}:
		default:
		}
	}
}

func (s *Store) touchLoop(ctx context.Context) {
	last := map[string]time.Time{}
	sweep := time.NewTicker(touchInterval)

	defer sweep.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case now := <-sweep.C:
			maps.DeleteFunc(last, func(_ string, t time.Time) bool { return now.Sub(t) >= touchInterval })
		case id := <-s.touch:
			if time.Since(last[id]) < touchInterval {
				continue
			}

			last[id] = time.Now()
			execCtx, cancel := context.WithTimeout(ctx, touchTimeout)
			_, err := s.pool.Exec(execCtx, "UPDATE app.api_keys SET last_used_at = now() WHERE id = $1", id)

			cancel()

			if err != nil {
				s.log.Warn("api key touch failed", "err", err)
			}
		}
	}
}
