package media

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"testing"
)

func TestThumbnailFitsMaxEdge(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 2000, 1000))
	for y := 0; y < 1000; y++ {
		for x := 0; x < 2000; x++ {
			src.Set(x, y, color.RGBA{uint8(x % 255), uint8(y % 255), 120, 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, src, &jpeg.Options{Quality: 85}); err != nil {
		t.Fatalf("encode source: %v", err)
	}

	out, w, h, err := Thumbnail(buf.Bytes(), 1280, 82)
	if err != nil {
		t.Fatalf("thumbnail: %v", err)
	}
	if w != 1280 || h != 640 {
		t.Fatalf("unexpected size %dx%d, want 1280x640", w, h)
	}
	decoded, err := jpeg.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatalf("decode thumbnail: %v", err)
	}
	if got := decoded.Bounds().Dx(); got != w {
		t.Fatalf("encoded width %d, want %d", got, w)
	}
	if got := decoded.Bounds().Dy(); got != h {
		t.Fatalf("encoded height %d, want %d", got, h)
	}
}

func TestThumbKey(t *testing.T) {
	cases := map[string]string{
		"posts/u/photo.jpg":   "posts/u/photo-thumb.jpg",
		"posts/u/noext":       "posts/u/noext-thumb.jpg",
		"/seed/sample.png":    "seed/sample-thumb.jpg",
		"posts/u/already.jpg": "posts/u/already-thumb.jpg",
	}
	for in, want := range cases {
		if got := ThumbKey(in); got != want {
			t.Errorf("ThumbKey(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestApplyOrientationRotate90(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 3, 2))
	colors := map[image.Point]color.RGBA{
		{0, 0}: {255, 0, 0, 255},
		{1, 0}: {0, 255, 0, 255},
		{2, 0}: {0, 0, 255, 255},
		{0, 1}: {255, 255, 0, 255},
		{1, 1}: {0, 255, 255, 255},
		{2, 1}: {255, 0, 255, 255},
	}
	for p, c := range colors {
		src.Set(p.X, p.Y, c)
	}

	got := applyOrientation(src, 6) // rotate 90° CW
	b := got.Bounds()
	if b.Dx() != 2 || b.Dy() != 3 {
		t.Fatalf("unexpected size %dx%d, want 2x3", b.Dx(), b.Dy())
	}
	// dst(x,y) = src(y, sh-1-x)
	for y := 0; y < 3; y++ {
		for x := 0; x < 2; x++ {
			want := colors[image.Pt(y, 1-x)]
			r, g, bb, _ := got.At(x, y).RGBA()
			if uint8(r>>8) != want.R || uint8(g>>8) != want.G || uint8(bb>>8) != want.B {
				t.Fatalf("pixel (%d,%d) = (%d,%d,%d), want %v", x, y, r>>8, g>>8, bb>>8, want)
			}
		}
	}
}
