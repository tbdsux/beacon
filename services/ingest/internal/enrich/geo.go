package enrich

import (
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/netip"
	"os"

	"github.com/oschwald/maxminddb-golang/v2"
)

type Geo struct {
	Country string
	Region  string
	City    string
}

// GeoIP wraps an optional MaxMind/DB-IP .mmdb file. A nil *GeoIP returns empty results.
type GeoIP struct {
	db *maxminddb.Reader
}

type geoRecord struct {
	Country struct {
		ISOCode string `maxminddb:"iso_code"`
	} `maxminddb:"country"`
	Subdivisions []struct {
		Names map[string]string `maxminddb:"names"`
	} `maxminddb:"subdivisions"`
	City struct {
		Names map[string]string `maxminddb:"names"`
	} `maxminddb:"city"`
}

// OpenGeoIP returns nil without error when path is empty or the file is missing.
func OpenGeoIP(path string, log *slog.Logger) (*GeoIP, error) {
	if path == "" {
		return nil, nil //nolint:nilnil // geo enrichment is optional
	}

	if _, err := os.Stat(path); errors.Is(err, fs.ErrNotExist) {
		log.Warn("geoip database not found; geo fields disabled", "path", path)

		return nil, nil //nolint:nilnil // geo enrichment is optional
	}

	db, err := maxminddb.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open geoip database: %w", err)
	}

	return &GeoIP{db: db}, nil
}

func (g *GeoIP) Lookup(ip netip.Addr) Geo {
	if g == nil || !ip.IsValid() {
		return Geo{}
	}

	var rec geoRecord

	if err := g.db.Lookup(ip).Decode(&rec); err != nil {
		return Geo{}
	}

	geo := Geo{City: rec.City.Names["en"]}

	if len(rec.Country.ISOCode) == 2 {
		geo.Country = rec.Country.ISOCode
	}

	if len(rec.Subdivisions) > 0 {
		geo.Region = rec.Subdivisions[0].Names["en"]
	}

	return geo
}

func (g *GeoIP) Close() error {
	if g == nil {
		return nil
	}

	if err := g.db.Close(); err != nil {
		return fmt.Errorf("close geoip database: %w", err)
	}

	return nil
}
