package media

import (
	"bytes"
	"image"
	"image/color"
	_ "image/jpeg" // 注册标准 JPEG 解码器，供 image.Decode 验证样张可完整解码
	"math"
	"os"
	"path/filepath"
	"testing"
)

// TestCameraBrandKeyFromFilename 验证出厂默认命名前缀 → 品牌机器值的推断，
// 以及普通文件名 / 剥离扩展名差异的优雅降级。
func TestCameraBrandKeyFromFilename(t *testing.T) {
	cases := []struct {
		filename string
		want     string
	}{
		{"IMG_1234.JPG", "canon"},
		{"img_0201.jpg", "canon"},
		{"DSC_5320.jpg", "nikon"},
		{"DSCN1101.jpg", "nikon"},
		{"DSCF6123.JPG", "fujifilm"},
		{"DSC06421.jpg", "sony"},
		{"P1010231.JPG", "panasonic"},
		{"L1004321.JPG", "leica"},
		{"DJI_0301.JPG", "dji"},
		{"DJIC0002.JPG", "dji"},
		{"GOPR0123.JPG", "gopro"},
		{"HAC_0123.JPG", "hasselblad"},
		{"GR0123.JPG", "ricoh"},
		{"PX123456.JPG", "pentax"},
		// 优雅降级：非出厂命名不能误判
		{"vacation-photo.jpg", ""},
		{"screenshot_20260224.png", ""},
		{"DSC.jpg", ""},
		{"", ""},
	}
	for _, tc := range cases {
		if got := CameraBrandKeyFromFilename(tc.filename); got != tc.want {
			t.Fatalf("CameraBrandKeyFromFilename(%q) = %q, want %q", tc.filename, got, tc.want)
		}
	}
}

// TestExtractExifBrandSamples 逐张解析 testdata/brand-samples 下的带品牌样张
// （由 scripts/generate-brand-exif-samples.mjs 生成），
// 验证「带品牌 EXIF 的照片」经 ExtractExif 后写入正确的 cameraBrand——
// 这是水印 logo 显示链路的数据源；无品牌样张必须不写该字段。
//
// 防空校验（Regression：样张曾因生成脚本内嵌的字节流不完整而变成空图——
// goexif 仍能从 APP1 读出 Make/Model，但图片打开没有内容）：
// 每张样张必须非空、以 SOI/EOI 完整收尾、能被标准 JPEG 解码器完整解码，
// 且解码出的像素与逐像素基准渐变一致——空文件 / 无效图片直接让测试失败。
func TestExtractExifBrandSamples(t *testing.T) {
	samples := []struct {
		filename string
		want     string
	}{
		{"canon-eos-r5.jpg", "canon"},
		{"nikon-z6ii.jpg", "nikon"},
		{"sony-ilce-7m4.jpg", "sony"},
		{"apple-iphone-15-pro.jpg", "apple"},
		{"fujifilm-x100v.jpg", "fujifilm"},
		{"leica-q3.jpg", "leica"},
		{"dji-mavic-3pro.jpg", "dji"},
		{"no-brand.jpg", ""},
	}
	for _, tc := range samples {
		data, err := os.ReadFile(filepath.Join("testdata", "brand-samples", tc.filename))
		if err != nil {
			t.Fatalf("读取样张 %s 失败（运行 node scripts/generate-brand-exif-samples.mjs 生成）: %v", tc.filename, err)
		}
		// ---- 防空校验 1：非空且体积下限，空文件 / 空壳直接失败 ----
		if len(data) == 0 {
			t.Fatalf("防空校验失败：%s 是空文件", tc.filename)
		}
		if len(data) < 256 {
			t.Fatalf("防空校验失败：%s 仅 %dB，小到不可能承载有效像素内容", tc.filename, len(data))
		}
		// ---- 防空校验 2：SOI 开头、EOI 收尾，防字节流截断（历史坏样张缺 EOI）----
		if data[0] != 0xff || data[1] != 0xd8 {
			t.Fatalf("防空校验失败：%s 缺少 JPEG SOI（FFD8）开头", tc.filename)
		}
		if data[len(data)-2] != 0xff || data[len(data)-1] != 0xd9 {
			t.Fatalf("防空校验失败：%s 缺少 EOI（FFD9）收尾，文件尾 %x，疑似字节流不完整", tc.filename, data[len(data)-2:])
		}
		// ---- 防空校验 3：标准解码器完整解码 + 像素内容比对，无效图片 / 空图必失败 ----
		decoded, format, err := image.Decode(bytes.NewReader(data))
		if err != nil {
			t.Fatalf("防空校验失败：%s 无法被标准解码器解码: %v", tc.filename, err)
		}
		if format != "jpeg" {
			t.Fatalf("防空校验失败：%s 解码格式为 %s，期望 jpeg", tc.filename, format)
		}
		bounds := decoded.Bounds()
		if bounds.Dx() == 0 || bounds.Dy() == 0 {
			t.Fatalf("防空校验失败：%s 解码后无像素内容（%dx%d）", tc.filename, bounds.Dx(), bounds.Dy())
		}
		if got := decoded.At(bounds.Min.X, bounds.Min.Y); !samePixel(got, samplePixel(tc.filename, bounds.Min.X, bounds.Min.Y)) {
			t.Fatalf("防空校验失败：%s 解码像素与预期渐变不符（%v）", tc.filename, got)
		}
		midX := bounds.Min.X + bounds.Dx()/2
		midY := bounds.Min.Y + bounds.Dy()/2
		if got := decoded.At(midX, midY); !samePixel(got, samplePixel(tc.filename, midX, midY)) {
			t.Fatalf("防空校验失败：%s 解码像素与预期渐变不符（%v）", tc.filename, got)
		}

		meta := ExtractExif(data)
		if tc.want == "" {
			if _, ok := meta["cameraBrand"]; ok {
				t.Fatalf("%s 不应写 cameraBrand，got %v", tc.filename, meta)
			}
			continue
		}
		if got, ok := meta["cameraBrand"].(string); !ok || got != tc.want {
			t.Fatalf("%s: cameraBrand = %v, want %q (meta: %v)", tc.filename, meta["cameraBrand"], tc.want, meta)
		}
	}
}

// samplePixel 返回样张在（脚本 gradientPixels 的对角余弦渐变定义下）应有的像素值；
// no-brand.jpg 也走同一渐变，只是两端色不同。
func samplePixel(filename string, x, y int) color.RGBA {
	var from, to [3]int
	switch filename {
	case "canon-eos-r5.jpg":
		from, to = [3]int{38, 42, 48}, [3]int{214, 218, 224}
	case "nikon-z6ii.jpg":
		from, to = [3]int{30, 32, 36}, [3]int{228, 224, 180}
	case "sony-ilce-7m4.jpg":
		from, to = [3]int{24, 26, 30}, [3]int{200, 204, 212}
	case "apple-iphone-15-pro.jpg":
		from, to = [3]int{222, 224, 228}, [3]int{88, 92, 100}
	case "fujifilm-x100v.jpg":
		from, to = [3]int{46, 58, 44}, [3]int{216, 222, 198}
	case "leica-q3.jpg":
		from, to = [3]int{48, 24, 26}, [3]int{228, 214, 208}
	case "dji-mavic-3pro.jpg":
		from, to = [3]int{30, 40, 52}, [3]int{190, 206, 224}
	default: // no-brand.jpg
		from, to = [3]int{64, 64, 64}, [3]int{200, 200, 200}
	}
	t := (float64(x) + float64(y)) / 158.0
	w := 0.5 - 0.5*cosPix(3.141592653589793*t)
	return color.RGBA{
		clamp8(from[0] + int(0.5+(float64(to[0]-from[0]))*w)),
		clamp8(from[1] + int(0.5+(float64(to[1]-from[1]))*w)),
		clamp8(from[2] + int(0.5+(float64(to[2]-from[2]))*w)),
		0xff,
	}
}

func cosPix(x float64) float64 { return math.Cos(x) }

func clamp8(v int) uint8 {
	if v < 0 {
		return 0
	}
	if v > 255 {
		return 255
	}
	return uint8(v)
}

// samePixel 容忍 JPEG 有损压缩的少量色差（每通道 ≤3）。
func samePixel(got color.Color, want color.RGBA) bool {
	r, g, b, _ := got.RGBA()
	return absDiff(int(r>>8), int(want.R)) <= 3 &&
		absDiff(int(g>>8), int(want.G)) <= 3 &&
		absDiff(int(b>>8), int(want.B)) <= 3
}

func absDiff(a, b int) int {
	if a > b {
		return a - b
	}
	return b - a
}
