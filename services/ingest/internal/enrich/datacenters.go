package enrich

import (
	_ "embed"
	"fmt"
	"net/netip"
	"slices"
	"strings"
)

// Written by infra/scripts/datacenter-ranges.ts from the lists the cloud providers publish.
//
//go:embed datacenters.txt
var datacenterRanges string

type ipRange struct{ from, to netip.Addr }

// Datacenters knows the IP addresses of cloud providers. A nil *Datacenters contains nothing.
type Datacenters struct {
	// Sorted (IPv4 before IPv6) and disjoint, which Contains relies on.
	ranges []ipRange
}

// LoadDatacenters reads the ranges embedded in the binary.
func LoadDatacenters() (*Datacenters, error) {
	return ParseDatacenters(datacenterRanges)
}

// ParseDatacenters reads one `from-to` range per line, skipping blank lines and `#` comments.
func ParseDatacenters(text string) (*Datacenters, error) {
	var ranges []ipRange

	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)

		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}

		from, to, _ := strings.Cut(line, "-")

		first, err := netip.ParseAddr(from)
		if err != nil {
			return nil, fmt.Errorf("range %q: %w", line, err)
		}

		last, err := netip.ParseAddr(to)
		if err != nil {
			return nil, fmt.Errorf("range %q: %w", line, err)
		}

		sorted := len(ranges) == 0 || ranges[len(ranges)-1].to.Less(first)

		if !sorted || last.Less(first) || first.BitLen() != last.BitLen() {
			return nil, fmt.Errorf("range %q is out of order", line)
		}

		ranges = append(ranges, ipRange{from: first, to: last})
	}

	return &Datacenters{ranges: ranges}, nil
}

// Contains reports whether ip belongs to a cloud provider; never for the zero Addr.
func (d *Datacenters) Contains(ip netip.Addr) bool {
	if d == nil {
		return false
	}

	ip = ip.Unmap()
	// The first range that ends at or after ip is the only one that can hold it.
	i, _ := slices.BinarySearchFunc(d.ranges, ip, func(r ipRange, ip netip.Addr) int { return r.to.Compare(ip) })

	return ip.IsValid() && i < len(d.ranges) && d.ranges[i].from.Compare(ip) <= 0
}
