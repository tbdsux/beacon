package clickhouse

import (
	"context"
	"fmt"
	"log/slog"
	"sync/atomic"
	"time"
)

const (
	flushAttempts = 3
	flushTimeout  = 15 * time.Second
	// drainTimeout bounds flushing after Run's ctx is cancelled. With main's 5s HTTP shutdown it stays
	// under docker-compose's 15s stop_grace_period, so a dead ClickHouse cannot get us SIGKILLed.
	drainTimeout = 8 * time.Second
)

type Metrics struct {
	Accepted    atomic.Uint64
	Dropped     atomic.Uint64
	Flushed     atomic.Uint64
	FlushErrors atomic.Uint64
	LastFlush   atomic.Int64
}

type Stats struct {
	Queued      int    `json:"queued"`
	Capacity    int    `json:"capacity"`
	Accepted    uint64 `json:"accepted"`
	Dropped     uint64 `json:"dropped"`
	Flushed     uint64 `json:"flushed"`
	FlushErrors uint64 `json:"flushErrors"`
	LastFlush   int64  `json:"lastFlushUnix"`
}

// Writer buffers rows in a bounded channel and flushes every batchSize rows or interval.
type Writer[T any] struct {
	name      string
	rows      chan T
	send      func(context.Context, []T) error
	batchSize int
	interval  time.Duration
	backoff   time.Duration
	drain     time.Duration
	log       *slog.Logger
	metrics   Metrics
	done      chan struct{}
}

func NewWriter[T any](
	name string, send func(context.Context, []T) error, capacity, batchSize int, interval time.Duration, log *slog.Logger,
) *Writer[T] {
	return &Writer[T]{
		name:      name,
		rows:      make(chan T, max(capacity, 1)),
		send:      send,
		batchSize: max(batchSize, 1),
		interval:  interval,
		backoff:   time.Second,
		drain:     drainTimeout,
		log:       log,
		done:      make(chan struct{}),
	}
}

// Enqueue never blocks; it returns false and counts a drop when the buffer is full.
func (w *Writer[T]) Enqueue(row T) bool {
	select {
	case w.rows <- row:
		w.metrics.Accepted.Add(1)

		return true
	default:
		w.metrics.Dropped.Add(1)

		return false
	}
}

func (w *Writer[T]) Stats() Stats {
	return Stats{
		Queued:      len(w.rows),
		Capacity:    cap(w.rows),
		Accepted:    w.metrics.Accepted.Load(),
		Dropped:     w.metrics.Dropped.Load(),
		Flushed:     w.metrics.Flushed.Load(),
		FlushErrors: w.metrics.FlushErrors.Load(),
		LastFlush:   w.metrics.LastFlush.Load(),
	}
}

// Done is closed once Run has drained and flushed after ctx cancellation.
func (w *Writer[T]) Done() <-chan struct{} {
	return w.done
}

// Run flushes until ctx is cancelled, then drains the buffer and flushes once more. Flushes outlive
// ctx, but only for the drain timeout: after that, whatever is left is dropped.
func (w *Writer[T]) Run(ctx context.Context) {
	defer close(w.done)

	flushCtx, abort := context.WithCancel(context.WithoutCancel(ctx))
	defer abort()

	stopDeadline := context.AfterFunc(ctx, func() { time.AfterFunc(w.drain, abort) })
	defer stopDeadline()

	batch := make([]T, 0, w.batchSize)
	ticker := time.NewTicker(w.interval)

	defer ticker.Stop()

	flush := func() {
		w.flush(flushCtx, batch)
		clear(batch) // drop references to flushed rows
		batch = batch[:0]
	}
	add := func(row T) {
		batch = append(batch, row)

		if len(batch) >= w.batchSize {
			flush()
		}
	}

	for {
		select {
		case row := <-w.rows:
			add(row)
		case <-ticker.C:
			flush()
		case <-ctx.Done():
			for {
				select {
				case row := <-w.rows:
					add(row)
				default:
					flush()

					return
				}
			}
		}
	}
}

func (w *Writer[T]) flush(ctx context.Context, rows []T) {
	if len(rows) == 0 {
		return
	}

	var err error

	for attempt := range flushAttempts {
		if attempt > 0 {
			select {
			case <-ctx.Done():
			case <-time.After(time.Duration(attempt) * w.backoff):
			}
		}

		if ctx.Err() != nil {
			err = fmt.Errorf("drain timeout: %w", ctx.Err())

			break
		}

		sendCtx, cancel := context.WithTimeout(ctx, flushTimeout)
		err = w.send(sendCtx, rows)

		cancel()

		if err == nil {
			w.metrics.Flushed.Add(uint64(len(rows)))
			w.metrics.LastFlush.Store(time.Now().Unix())

			return
		}
	}

	w.metrics.FlushErrors.Add(1)
	w.metrics.Dropped.Add(uint64(len(rows)))
	w.log.Error("clickhouse flush failed; batch dropped", "table", w.name, "rows", len(rows), "err", err)
}
