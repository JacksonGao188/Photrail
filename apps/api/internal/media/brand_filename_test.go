package media

import (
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
