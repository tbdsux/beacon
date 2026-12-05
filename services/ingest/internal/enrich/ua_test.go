package enrich

import "testing"

func TestParseUA(t *testing.T) {
	cases := []struct {
		ua         string
		browser    string
		deviceType string
		bot        bool
	}{
		{"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome", "desktop", false},
		{"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", "Safari", "mobile", false},
		{"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "", "", true},
		{"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36", "", "", true},
		{"Mozilla/5.0 (Linux; Android 10; CUBOT_X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36", "Chrome", "mobile", false},
		{"curl/8.4.0", "", "", true},
		{"", "", "", true},
	}

	for _, tc := range cases {
		got := ParseUA(tc.ua)

		if got.Bot != tc.bot {
			t.Errorf("%q: bot = %v, want %v", tc.ua, got.Bot, tc.bot)
		}

		if tc.bot {
			continue
		}

		if got.Browser != tc.browser || got.DeviceType != tc.deviceType {
			t.Errorf("%q: got %s/%s, want %s/%s", tc.ua, got.Browser, got.DeviceType, tc.browser, tc.deviceType)
		}
	}
}
