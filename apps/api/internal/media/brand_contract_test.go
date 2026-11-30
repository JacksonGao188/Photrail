package media

import (
	"testing"
)

// TestCameraBrandKeySharedContract 锁定「EXIF 品牌 → 前端渲染白名单」的契约：
// packages/shared 的 CameraBrand 是前后端唯一展示口径，EXIF 识别链路返回的机器值
// 必须全部落在该白名单内，否则前端 Watermark.tsx 的 isCameraBrand 会静默丢弃，
// 表现为「照片明明带品牌 EXIF，水印却不显示 logo」。
//
// 与 shared/src/index.ts CAMERA_BRAND_OPTIONS 的一致性由
// apps/web/src/components/Watermark.camera-brand-root-cause.test.tsx 反向锁定。
func TestCameraBrandKeySharedContract(t *testing.T) {
	sharedCameraBrands := map[string]bool{
		"canon":     true,
		"nikon":     true,
		"sony":      true,
		"fujifilm":  true,
		"leica":     true,
		"dji":       true,
		"apple":     true,
	}

	// EXIF Make 的真实写法（含带后缀噪音词的变体）→ 必须映射到 shared 白名单内的机器值
	cases := []struct{ makeVal, want string }{
		{"Canon", "canon"},
		{"Canon Canada", "canon"},
		{"NIKON CORPORATION", "nikon"},
		{"SONY", "sony"},
		{"FUJIFILM", "fujifilm"},
		{"Leica", "leica"},
		{"DJI", "dji"},
		{"Apple", "apple"},
	}
	for _, tc := range cases {
		got := CameraBrandKey(tc.makeVal, "X100V")
		if got != tc.want {
			t.Fatalf("CameraBrandKey(%q) = %q, want %q", tc.makeVal, got, tc.want)
		}
		if !sharedCameraBrands[got] {
			t.Fatalf("识别结果 %q 不在前端渲染白名单内，会被 Watermark 静默丢弃", got)
		}
	}

	// 白名单外的品牌（panasonic / ricoh …）能被识别，但前端不渲染品牌位：
	// 这不是解析缺陷，而是「识别能力 ⊇ 渲染白名单」的设计口径（apple 已于本轮纳入白名单）。
	extra := map[string]string{
		"Panasonic": "panasonic",
		"RICOH":     "ricoh",
		"OLYMPUS":   "olympus",
	}
	for makeVal, want := range extra {
		got := CameraBrandKey(makeVal, "")
		if got != want {
			t.Fatalf("CameraBrandKey(%q) = %q, want %q", makeVal, got, want)
		}
		if sharedCameraBrands[got] {
			t.Fatalf("%q 不应落入前端渲染白名单", makeVal)
		}
	}
}
