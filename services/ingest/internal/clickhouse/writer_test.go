package clickhouse

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"sync"
	"testing"
	"time"
)

type recorder struct {
	mu      sync.Mutex
	batches [][]int
	fail    int
}

func (r *recorder) send(_ context.Context, rows []int) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.fail > 0 {
		r.fail--

		return errors.New("boom")
	}

	r.batches = append(r.batches, append([]int(nil), rows...))

	return nil
}

func (r *recorder) total() int {
	r.mu.Lock()
	defer r.mu.Unlock()

	n := 0

	for _, b := range r.batches {
		n += len(b)
	}

	return n
}

func TestWriterBatchesAndDrains(t *testing.T) {
	rec := &recorder{fail: 1}
	w := NewWriter("test", rec.send, 100, 10, time.Hour, slog.New(slog.NewTextHandler(io.Discard, nil)))
	w.backoff = time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())

	go w.Run(ctx)

	for i := range 25 {
		if !w.Enqueue(i) {
			t.Fatal("unexpected drop")
		}
	}

	deadline := time.Now().Add(2 * time.Second)

	for rec.total() < 20 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}

	cancel()
	<-w.Done()

	if got := rec.total(); got != 25 {
		t.Fatalf("flushed %d rows, want 25 (size-based batches + shutdown drain, with one retry)", got)
	}

	if s := w.Stats(); s.Flushed != 25 || s.FlushErrors != 0 || s.Accepted != 25 {
		t.Fatalf("unexpected stats %+v", s)
	}
}

func TestWriterDropsWhenFull(t *testing.T) {
	w := NewWriter("test", func(context.Context, []int) error { return nil }, 1, 10, time.Hour, slog.Default())

	if !w.Enqueue(1) || w.Enqueue(2) {
		t.Fatal("second enqueue must be dropped when the buffer is full")
	}

	if w.Stats().Dropped != 1 {
		t.Fatal("drop not counted")
	}
}

func TestWriterDrainIsBounded(t *testing.T) {
	// A hung ClickHouse: every send blocks until its context ends.
	hang := func(ctx context.Context, _ []int) error {
		<-ctx.Done()

		return ctx.Err()
	}
	w := NewWriter("test", hang, 100, 10, time.Hour, slog.New(slog.NewTextHandler(io.Discard, nil)))
	w.drain = 50 * time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())

	for i := range 25 {
		w.Enqueue(i)
	}

	go w.Run(ctx)

	time.Sleep(10 * time.Millisecond) // let a flush start, so shutdown has to cut it short

	cancel()

	select {
	case <-w.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("drain must stop at its deadline")
	}

	if s := w.Stats(); s.Dropped != 25 || s.Flushed != 0 {
		t.Fatalf("unflushed rows must be counted as dropped: %+v", s)
	}
}
