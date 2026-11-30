package media

import (
	"strings"
)

// cameraBrandAliases 是常见相机品牌 → 内置品牌机器值（全部小写）的别名表。
// EXIF Make 的写法五花八门（NIKON CORPORATION / Canon Canada / OM Digital Solutions），
// 命中后统一落到同一个小写机器值；识别逻辑见 CameraBrandKey。
var cameraBrandAliases = map[string]string{
	// Canon
	"canon": "canon",
	// Nikon（部分老机型把 Make 写成 NIKON CORPORATION）
	"nikon":             "nikon",
	"nikon corporation": "nikon",
	// Sony（部分机型是 Sony Corporation）
	"sony":             "sony",
	"sony corporation": "sony",
	// Fujifilm（EXIF 常见全大写 FUJIFILM，小写归一后匹配）
	"fujifilm": "fujifilm",
	"fuji":     "fujifilm",
	// Panasonic
	"panasonic": "panasonic",
	// Leica
	"leica": "leica",
	// DJI（无人机照片 Make 常写 DJI）
	"dji": "dji",
	// Hasselblad
	"hasselblad": "hasselblad",
	// Olympus（部分新机型把 Make 写成 OM Digital Solutions）
	"olympus":              "olympus",
	"om digital solutions": "olympus",
	// Ricoh（理光 GR 系列 Make 常写 RICOH IMAGING）
	"ricoh":         "ricoh",
	"ricoh imaging": "ricoh",
	// Pentax（现属理光，但品牌标识独立）
	"pentax": "pentax",
	// GoPro（运动相机）
	"gopro": "gopro",
	// Apple：iPhone 照片 Make=Apple，Model=iPhone 15 Pro 等
	"apple": "apple",
}

// cameraBrandLogos 是内置的品牌 logo 图标资源：12x12 viewBox 的自绘 SVG 简标
// （品牌意象的极简几何标识，不是真实商标），与前端 Watermark.tsx 的 BrandGlyph
// 同一视觉语言。渲染层把它包进 fill="currentColor" 的 <svg> 里，即可统一控制
// 颜色与透明度，不引入任何第三方商标图片资源。
// 找不到品牌或该品牌没有内置 logo 时，水印层不叠加 logo，不影响原水印生成。
var cameraBrandLogos = map[string]string{
	"canon":      "<path d=\"M2 3.2h8v1.5H2z\"/><path d=\"M3.4 5.4h5.2v1.5H3.4z\"/><path d=\"M4.7 7.6h2.6v1.5H4.7z\"/>",
	"nikon":      "<path d=\"M2 3h1.5v7H2z\"/><path d=\"M5.2 2h1.6v9H5.2z\"/><path d=\"M8.5 3H10v7H8.5z\"/>",
	"sony":       "<path d=\"M6 1.2A4.8 4.8 0 1 0 10.8 6A4.8 4.8 0 0 0 6 1.2Zm0 1.5A3.3 3.3 0 1 1 2.7 6A3.3 3.3 0 0 1 6 2.7Z\"/><path d=\"M3.9 8.1 8.1 3.9l1 1L4.9 9.1Z\"/>",
	"fujifilm":   "<path d=\"M6 1.2A4.8 4.8 0 1 0 10.8 6A4.8 4.8 0 0 0 6 1.2Zm-1.5 1.6c.6-.4 1.1-.4 1.5-.4s.9 0 1.5.4L6.4 5.6c-.2.4-.6.4-.8 0Z\"/>",
	"panasonic":  "<path d=\"M1.5 3.6h9v1.5h-9z\"/><path d=\"M1.5 6h9v1.5h-9z\"/><path d=\"M3.5 8.4h5v1.5h-5z\"/>",
	"leica":      "<path d=\"M6 1.2A4.8 4.8 0 1 0 10.8 6A4.8 4.8 0 0 0 6 1.2Zm0 1.5A3.3 3.3 0 1 1 2.7 6A3.3 3.3 0 0 1 6 2.7Z\"/><circle cx=\"6\" cy=\"6\" r=\"1.3\"/>",
	"dji":        "<path d=\"M1.6 3h2.2L6 6.7L8.2 3h2.2L6 9.9Z\"/>",
	"hasselblad": "<path d=\"M2.2 2.4h2.4v3H2.2z\"/><path d=\"M7.4 2.4h2.4v3H7.4z\"/><path d=\"M2.2 6.6h7.6v3H2.2z\"/>",
	"olympus":    "<path d=\"M6 1.2A4.8 4.8 0 1 0 10.8 6A4.8 4.8 0 0 0 6 1.2Zm0 1.5A3.3 3.3 0 1 1 2.7 6A3.3 3.3 0 0 1 6 2.7Z\"/><path d=\"M4.7 4.7h2.6v2.6H4.7z\"/>",
	"ricoh":      "<path d=\"M6 1.2A4.8 4.8 0 1 0 10.8 6A4.8 4.8 0 0 0 6 1.2Zm0 1.5A3.3 3.3 0 1 1 2.7 6A3.3 3.3 0 0 1 6 2.7Z\"/><path d=\"M5.2 4.9h1.6v2.2H5.2z\"/>",
	"pentax":     "<path d=\"M2.2 3h7.6v1.5H2.2z\"/><path d=\"M3.2 5.2h5.6v1.5H3.2z\"/><path d=\"M4.4 7.5h3.2v1.5H4.4z\"/>",
	"gopro":      "<path d=\"M3.2 2h5.6A1.2 1.2 0 0 1 10 3.2v3.6A1.2 1.2 0 0 1 8.8 8H6.9v2H5.1V8H3.2A1.2 1.2 0 0 1 2 6.8V3.2A1.2 1.2 0 0 1 3.2 2Zm.4 1.6v3.2h4.8V3.6Z\"/>",
	"apple":      "<path d=\"M8.9 6.4c0-1.3 1.1-1.9 1.1-1.9c-.6-.9-1.5-1-1.8-1c-.8-.1-1.5.5-1.9.5c-.4 0-1-.5-1.7-.5c-.9 0-1.7.5-2.2 1.3c-.9 1.6-.2 4 0.7 5.3c.4.6.9 1.3 1.6 1.3c.6 0 .9-.4 1.6-.4c.7 0 1 .4 1.6.4c.7 0 1.1-.6 1.5-1.2c.5-.7.7-1.4.7-1.5C10.1 8.7 8.9 8.2 8.9 6.4Z\"/><path d=\"M7.7 2.7c.3-.4.6-1 .5-1.7c-.6 0-1.3.4-1.7.9c-.3.4-.6 1-.5 1.6C6.6 3.5 7.4 3.1 7.7 2.7Z\"/>",
}

// CameraBrandKey 从 EXIF 的 Make / Model 字符串中识别内置品牌的机器值。
// 命中返回小写机器值（如 "canon"）；识别失败返回空串——调用方不叠加 logo、
// 不影响原水印生成。
// 规则：
//  1. Make 优先：小写 + 空白归一后先精确匹配别名表，再前缀匹配（如 "Canon Canada"）；
//  2. 前缀未命中时按已知品牌后缀噪音词裁剪（"corporation" / "imaging" / "solutions" 等）再试；
//  3. Make 为空或未命中时用 Model 兜底：先过别名表，再做特征匹配
//     （sony 的 ILCE/α、apple 的 iPhone、dji 的 Mavic 等）。
func CameraBrandKey(makeVal, modelVal string) string {
	normalize := func(s string) string {
		return strings.ToLower(strings.Join(strings.Fields(s), " "))
	}

	trimNoise := func(s string) string {
		// 噪音词按长度降序裁剪，避免 "corporation" 被 "co" 提前截断。
		noises := []string{
			" corporation", " kabushikigaisha", " imaging", " solutions", " optical",
			" digital", " canada", " inc.", " inc", " co., ltd.", " co ltd", " ltd.",
		}
		changed := true
		for changed {
			changed = false
			for _, n := range noises {
				if strings.HasSuffix(s, n) {
					s = strings.TrimSuffix(s, n)
					changed = true
				}
			}
		}
		return s
	}

	match := func(raw string) string {
		s := normalize(raw)
		if s == "" {
			return ""
		}
		if key, ok := cameraBrandAliases[s]; ok {
			return key
		}
		// 别名都是独立单词或带空格的短语：前缀 + 单词边界匹配，避免 "canonite" 误判。
		for alias, key := range cameraBrandAliases {
			if strings.HasPrefix(s, alias+" ") {
				return key
			}
		}
		if key, ok := cameraBrandAliases[trimNoise(s)]; ok {
			return key
		}
		return ""
	}

	if key := match(makeVal); key != "" {
		return key
	}

	// Make 缺失或未命中时用 Model 兜底。
	m := normalize(modelVal)
	if m == "" {
		return ""
	}
	if key := match(m); key != "" {
		return key
	}
	switch {
	case strings.HasPrefix(m, "ilce"), strings.HasPrefix(m, "α"), strings.HasPrefix(m, "a7"), strings.HasPrefix(m, "a9"):
		return "sony"
	case strings.HasPrefix(m, "iphone"):
		return "apple"
	case strings.HasPrefix(m, "mavic"), strings.HasPrefix(m, "air "), strings.HasPrefix(m, "mini "), strings.HasPrefix(m, "phantom"):
		return "dji"
	case strings.HasPrefix(m, "gr "), strings.HasPrefix(m, "gr iii"), strings.HasPrefix(m, "gr ii"):
		return "ricoh"
	}
	return ""
}

// CameraBrandLogo 返回内置的品牌 logo SVG path 片段（fill="currentColor" 风格）。
// 未内置的品牌返回空串，渲染层据此跳过 logo 叠加。
func CameraBrandLogo(key string) string {
	return cameraBrandLogos[key]
}

// CameraBrandKeys 返回全部内置品牌的机器值（顺序无意义，仅用于白名单下发与测试）。
func CameraBrandKeys() []string {
	keys := make([]string, 0, len(cameraBrandLogos))
	for key := range cameraBrandLogos {
		keys = append(keys, key)
	}
	return keys
}

// CameraBrandKeyFromFilename 从照片文件名推断品牌：只认各品牌相机的出厂默认命名
// 前缀（IMG_ / DSCF / DJI_ 等）。未命中返回空串，调用方按「无品牌」降级。
func CameraBrandKeyFromFilename(filename string) string {
	name := strings.ToLower(strings.TrimSpace(filename))
	if name == "" {
		return ""
	}
	for _, p := range cameraBrandFilenamePatterns {
		if strings.HasPrefix(name, p.pattern) {
			return p.key
		}
	}
	return ""
}

// cameraBrandFilenamePatterns 是各品牌相机的出厂默认文件名命名 → 内置品牌机器值，
// 全部小写；按前缀匹配。顺序有讲究：长前缀必须排在短前缀之前，避免
// "p1"（panasonic）抢在 "p10"（olympus）之前命中。
var cameraBrandFilenamePatterns = []struct {
	pattern string
	key     string
}{
	{"img_", "canon"},      // IMG_1234.JPG
	{"dsc_", "nikon"},      // DSC_1234.JPG
	{"dscn", "nikon"},      // DSCN1234.JPG（老 COOLPIX 系列）
	{"dscf", "fujifilm"},   // DSCF1234.JPG
	{"dsc0", "sony"},       // DSC01234.JPG
	// P1010231.JPG：Panasonic 与 Olympus 的出厂命名完全同名（P+3 位文件夹+4 位序号），
	// 无法区分；归入白名单内的 panasonic（olympus 不在前端共享白名单，无品牌角标可渲染）。
	{"p1", "panasonic"},    // P1010123.JPG
	{"l1", "leica"},        // L1001234.JPG
	{"dji_", "dji"},        // DJI_0301.JPG
	{"djic", "dji"},        // DJIC0002.JPG（云台相机）
	{"gopr", "gopro"},      // GOPR0123.JPG
	{"gs", "gopro"},        // GS0123.JPG / GSXR / GSHX 分段
	{"hac_", "hasselblad"}, // HAC_0123.JPG（X 系统部分机身固件）
	{"gr", "ricoh"},        // GR0123.JPG（理光 GR 机内编号）
	{"px", "pentax"},       // PX123456.JPG
}
