package server

import "testing"

func isoHeader(brand string) []byte {
	h := []byte{0, 0, 0, 0x14, 'f', 't', 'y', 'p'}
	h = append(h, []byte(brand)...)
	return append(h, 0, 0, 0, 0, 0, 0, 0, 0)
}

func TestDetectMediaType(t *testing.T) {
	cases := []struct {
		name   string
		data   []byte
		file   string
		expect string
	}{
		{"quicktime mov", isoHeader("qt  "), "IMG_0001.MOV", "video/quicktime"},
		{"heic still", isoHeader("heic"), "IMG_0001.HEIC", "image/heic"},
		{"heif still", isoHeader("mif1"), "IMG_0001.heif", "image/heif"},
		{"jpeg", []byte{0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0}, "a.jpg", "image/jpeg"},
		{"fake mov is rejected", []byte("not a movie at all"), "evil.mov", "text/plain; charset=utf-8"},
		{"fake heic is rejected", []byte("not a heic file"), "evil.heic", "text/plain; charset=utf-8"},
	}
	for _, tc := range cases {
		if got := detectMediaType(tc.data, tc.file); got != tc.expect {
			t.Errorf("%s: detectMediaType() = %q, want %q", tc.name, got, tc.expect)
		}
	}
}
