package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealthcheck(t *testing.T) {
	ready := true

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/readyz" || !ready {
			w.WriteHeader(http.StatusServiceUnavailable)

			return
		}

		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	addr := strings.TrimPrefix(srv.URL, "http://")

	if err := healthcheck(addr); err != nil {
		t.Fatalf("ready server: %v", err)
	}

	ready = false

	if err := healthcheck(addr); err == nil {
		t.Fatal("expected error when not ready")
	}

	if err := healthcheck("not-an-addr"); err == nil {
		t.Fatal("expected error for a bad INGEST_ADDR")
	}
}
