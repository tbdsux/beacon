package enrich

import (
	"net/netip"
	"testing"
)

func TestDatacentersContains(t *testing.T) {
	d, err := ParseDatacenters("# comment\n\n3.0.0.0-3.0.0.255\n3.0.2.0-3.0.2.0\n2600:1f00::-2600:1f00:ffff::\n")
	if err != nil {
		t.Fatal(err)
	}

	for ip, want := range map[string]bool{
		"2.255.255.255": false, "3.0.0.0": true, "3.0.0.77": true, "3.0.0.255": true, "3.0.1.0": false,
		"3.0.2.0": true, "3.0.2.1": false, "255.255.255.255": false, "::ffff:3.0.0.1": true,
		"::1": false, "2600:1f00::": true, "2600:1f00::1": true, "2600:1f00:ffff::1": false, "ffff::": false,
	} {
		if got := d.Contains(netip.MustParseAddr(ip)); got != want {
			t.Errorf("Contains(%s) = %v, want %v", ip, got, want)
		}
	}

	var none *Datacenters

	if d.Contains(netip.Addr{}) || none.Contains(netip.MustParseAddr("3.0.0.0")) {
		t.Error("an unknown IP or a missing list must not match")
	}
}

func TestParseDatacentersRejectsBadFiles(t *testing.T) {
	for name, text := range map[string]string{
		"not an address": "3.0.0.0-x",
		"no end":         "3.0.0.0",
		"reversed":       "3.0.0.9-3.0.0.1",
		"mixed families": "3.0.0.0-2600::",
		"unsorted":       "4.0.0.0-4.0.0.9\n3.0.0.0-3.0.0.9",
		"overlapping":    "3.0.0.0-3.0.0.9\n3.0.0.9-3.0.0.20",
	} {
		if _, err := ParseDatacenters(text); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}

// The embedded list: well-known cloud addresses are in it, networks that carry people are not.
func TestEmbeddedDatacenters(t *testing.T) {
	d, err := LoadDatacenters()
	if err != nil {
		t.Fatal(err)
	}

	if len(d.ranges) < 5000 {
		t.Fatalf("only %d ranges", len(d.ranges))
	}

	for name, tc := range map[string]struct {
		ip   string
		want bool
	}{
		"AWS EC2 us-east-1":        {"3.80.0.1", true},
		"AWS EC2 IPv6":             {"2600:1f18::1", true},
		"Google Cloud":             {"34.64.32.1", true},
		"Google Cloud IPv6":        {"2600:1900:4000::1", true},
		"Azure":                    {"20.42.0.1", true},
		"Oracle":                   {"129.146.0.1", true},
		"DigitalOcean":             {"159.65.0.1", true},
		"Cloudflare":               {"104.16.0.1", false},
		"Cloudflare WARP":          {"104.28.0.1", false},
		"Cloudflare IPv6":          {"2606:4700::1", false},
		"Fastly":                   {"151.101.1.1", false},
		"Akamai":                   {"23.32.0.1", false},
		"iCloud Private Relay":     {"172.224.226.1", false},
		"AWS CloudFront":           {"13.32.0.1", false},
		"Comcast":                  {"73.1.1.1", false},
		"Deutsche Telekom":         {"91.0.0.1", false},
		"T-Mobile US IPv6":         {"2607:fb90::1", false},
		"private network":          {"192.168.1.10", false},
		"Google Public DNS (8.8.)": {"8.8.8.8", false},
	} {
		if got := d.Contains(netip.MustParseAddr(tc.ip)); got != tc.want {
			t.Errorf("%s (%s): got %v, want %v", name, tc.ip, got, tc.want)
		}
	}
}

func BenchmarkDatacentersContains(b *testing.B) {
	d, err := LoadDatacenters()
	if err != nil {
		b.Fatal(err)
	}

	ips := []netip.Addr{
		netip.MustParseAddr("3.80.0.1"), netip.MustParseAddr("198.51.100.4"),
		netip.MustParseAddr("2600:1f18::1"), netip.MustParseAddr("2607:fb90::1"),
	}

	b.ReportAllocs()

	for i := 0; b.Loop(); i++ {
		d.Contains(ips[i%len(ips)])
	}
}

func BenchmarkLoadDatacenters(b *testing.B) {
	for b.Loop() {
		if _, err := LoadDatacenters(); err != nil {
			b.Fatal(err)
		}
	}
}
