package media

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"testing"
)

// buildExifJPEG 生成一张带最小 EXIF（Make / Model / Software）的 JPEG，用于验证元数据读取。
func buildExifJPEG(t *testing.T) []byte {
	t.Helper()

	img := image.NewRGBA(image.Rect(0, 0, 32, 20))
	for y := 0; y < 20; y++ {
		for x := 0; x < 32; x++ {
			img.Set(x, y, color.RGBA{uint8(120 + x*3), uint8(80 + y*4), 90, 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 80}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	raw := buf.Bytes()

	makeVal := []byte("Trailog\x00")
	modelVal := []byte("X100V\x00")
	softwareVal := []byte("Trailog Web\x00")

	// IFD0：3 个条目（Make、Model、Software），数据区从 8 + 2 + 3*12 + 4 = 50 开始。
	const dataStart = 8 + 2 + 3*12 + 4
	makeOff := uint32(dataStart)
	modelOff := makeOff + uint32(len(makeVal))
	softwareOff := modelOff + uint32(len(modelVal))

	tiff := make([]byte, 0, dataStart+len(makeVal)+len(modelVal)+len(softwareVal))
	tiff = append(tiff, 'I', 'I', 42, 0) // little-endian TIFF 头
	tiff = append(tiff, 8, 0, 0, 0)      // IFD0 偏移

	entry := func(tag, typ uint16, count, value uint32) []byte {
		b := make([]byte, 12)
		binary.LittleEndian.PutUint16(b[0:], tag)
		binary.LittleEndian.PutUint16(b[2:], typ)
		binary.LittleEndian.PutUint32(b[4:], count)
		binary.LittleEndian.PutUint32(b[8:], value)
		return b
	}
	tiff = append(tiff, 3, 0) // 条目数
	tiff = append(tiff, entry(0x010F, 2, uint32(len(makeVal)), makeOff)...)
	tiff = append(tiff, entry(0x0110, 2, uint32(len(modelVal)), modelOff)...)
	tiff = append(tiff, entry(0x0131, 2, uint32(len(softwareVal)), softwareOff)...)
	tiff = append(tiff, 0, 0, 0, 0) // 无下一个 IFD
	tiff = append(tiff, makeVal...)
	tiff = append(tiff, modelVal...)
	tiff = append(tiff, softwareVal...)

	payload := append([]byte("Exif\x00\x00"), tiff...)
	app1 := []byte{0xFF, 0xE1}
	length := len(payload) + 2
	app1 = append(app1, byte(length>>8), byte(length))
	app1 = append(app1, payload...)

	// SOI + APP1 + 其余 JPEG 数据
	out := append([]byte{}, raw[:2]...)
	out = append(out, app1...)
	out = append(out, raw[2:]...)
	return out
}

func TestExtractExifReadsCameraTags(t *testing.T) {
	data := buildExifJPEG(t)
	_ = os.WriteFile("/tmp/trailog-exif.jpg", data, 0o644)

	meta := ExtractExif(data)
	if got, want := meta["camera"], "Trailog X100V"; got != want {
		t.Fatalf("camera = %v, want %q (meta: %v)", got, want, meta)
	}
	if got, want := meta["software"], "Trailog Web"; got != want {
		t.Fatalf("software = %v, want %q", got, want)
	}

	w, h := ImageSize(data)
	if w != 32 || h != 20 {
		t.Fatalf("ImageSize = %dx%d, want 32x20", w, h)
	}
}

func TestExtractExifWithoutMetadata(t *testing.T) {
	var buf bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 4, 4))
	if err := jpeg.Encode(&buf, img, nil); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	if meta := ExtractExif(buf.Bytes()); len(meta) != 0 {
		t.Fatalf("expected empty metadata, got %v", meta)
	}
}
