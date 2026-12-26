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
	return buildExifJPEGWithMake(t, "Photrail")
}

// buildExifJPEGWithMake 与 buildExifJPEG 相同，但 Make 可指定：用于验证品牌识别。
// makeVal 传空串时 IFD0 只含 Model / Software 两个条目（无 Make 字段）。
func buildExifJPEGWithMake(t *testing.T, makeVal string) []byte {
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

	modelVal := []byte("X100V\x00")
	softwareVal := []byte("Photrail Web\x00")

	withMake := makeVal != ""
	entryCount := 2
	if withMake {
		entryCount = 3
	}
	// IFD0：2-3 个条目，数据区从 8 + 2 + entryCount*12 + 4 开始。
	dataStart := 8 + 2 + entryCount*12 + 4
	modelOff := uint32(dataStart)
	if withMake {
		m := append([]byte(makeVal), 0x00)
		modelOff += uint32(len(m))
	}
	softwareOff := modelOff + uint32(len(modelVal))

	tiff := make([]byte, 0, 128)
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
	tiff = append(tiff, byte(entryCount), 0) // 条目数
	// TIFF 规范：值 ≤4 字节时直接内联在 entry 的 value 字段，不再占偏移；
	// 否则 goexif 会从偏移处读到错误数据（如 "DJI\0" 只有 4 字节）。
	if withMake {
		m := append([]byte(makeVal), 0x00)
		var makeValue uint32
		if len(m) <= 4 {
			b4 := make([]byte, 4)
			copy(b4, m)
			makeValue = binary.LittleEndian.Uint32(b4)
		} else {
			makeValue = uint32(dataStart)
		}
		tiff = append(tiff, entry(0x010F, 2, uint32(len(m)), makeValue)...)
	}
	tiff = append(tiff, entry(0x0110, 2, uint32(len(modelVal)), modelOff)...)
	tiff = append(tiff, entry(0x0131, 2, uint32(len(softwareVal)), softwareOff)...)
	tiff = append(tiff, 0, 0, 0, 0) // 无下一个 IFD
	if withMake {
		tiff = append(tiff, append([]byte(makeVal), 0x00)...)
	}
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
	_ = os.WriteFile("/tmp/photrail-exif.jpg", data, 0o644)

	meta := ExtractExif(data)
	if got, want := meta["camera"], "Photrail X100V"; got != want {
		t.Fatalf("camera = %v, want %q (meta: %v)", got, want, meta)
	}
	if got, want := meta["software"], "Photrail Web"; got != want {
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

// 带 EXIF 品牌的照片：ExtractExif 必须写入小写品牌机器值，水印层据此叠加品牌 logo。
func TestExtractExifCarriesCameraBrand(t *testing.T) {
	cases := []struct {
		makeVal string
		want    string
	}{
		{makeVal: "Canon", want: "canon"},
		{makeVal: "Canon Canada", want: "canon"},
		{makeVal: "NIKON CORPORATION", want: "nikon"},
		{makeVal: "SONY", want: "sony"},
		{makeVal: "FUJIFILM", want: "fujifilm"},
		{makeVal: "Panasonic", want: "panasonic"},
		{makeVal: "Leica", want: "leica"},
		{makeVal: "DJI", want: "dji"},
	}
	for _, tc := range cases {
		meta := ExtractExif(buildExifJPEGWithMake(t, tc.makeVal))
		if got, ok := meta["cameraBrand"].(string); !ok || got != tc.want {
			t.Fatalf("Make=%q: cameraBrand = %v, want %q (meta: %v)", tc.makeVal, meta["cameraBrand"], tc.want, meta)
		}
		if got, want := meta["camera"], tc.makeVal+" X100V"; got != want {
			t.Fatalf("Make=%q: camera = %v, want %q（原有字段不能被破坏）", tc.makeVal, got, want)
		}
	}
}

// 无 Make 字段：不写 cameraBrand，也不能影响其它字段的读取。
func TestExtractExifWithoutMakeHasNoBrand(t *testing.T) {
	meta := ExtractExif(buildExifJPEGWithMake(t, ""))
	if _, ok := meta["cameraBrand"]; ok {
		t.Fatalf("无 Make 时不应写 cameraBrand，got %v", meta)
	}
	if got, want := meta["camera"], "X100V"; got != want {
		t.Fatalf("camera = %v, want %q", got, want)
	}
}

// Make 无法识别（非内置品牌）：不写 cameraBrand，水印层优雅降级为无 logo。
func TestExtractExifUnknownMakeHasNoBrand(t *testing.T) {
	meta := ExtractExif(buildExifJPEGWithMake(t, "SomeCamera"))
	if _, ok := meta["cameraBrand"]; ok {
		t.Fatalf("未内置品牌不应写 cameraBrand，got %v", meta)
	}
}
