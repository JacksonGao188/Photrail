package media

import (
	"bytes"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"

	"github.com/rwcarlsen/goexif/exif"
)

// ExtractExif 从照片原始字节中读取 EXIF 元数据。失败时返回空 map（不阻断上传）。
func ExtractExif(data []byte) map[string]any {
	out := map[string]any{}
	x, err := exif.Decode(bytes.NewReader(data))
	if err != nil {
		return out
	}
	if t, err := x.DateTime(); err == nil && !t.IsZero() {
		out["dateTaken"] = t.Format("2006-01-02 15:04:05")
	}
	if lat, lng, err := x.LatLong(); err == nil {
		out["gpsLat"] = lat
		out["gpsLng"] = lng
	}

	makeVal := tagString(x, exif.Make)
	modelVal := tagString(x, exif.Model)
	if makeVal != "" || modelVal != "" {
		out["camera"] = joinNonEmpty(" ", makeVal, modelVal)
	}
	// 识别 EXIF 相机品牌（Make / Model）：命中内置品牌才写入 cameraBrand，
	// 水印渲染层据此叠加品牌 logo；无 EXIF / 未内置的品牌不写字段，
	// 与新增该能力之前的行为完全一致。
	if key := CameraBrandKey(makeVal, modelVal); key != "" {
		out["cameraBrand"] = key
	}
	if v := tagString(x, exif.LensModel); v != "" {
		out["lens"] = v
	}
	if v := tagString(x, exif.Software); v != "" {
		out["software"] = v
	}
	if v := tagString(x, exif.ISOSpeedRatings); v != "" {
		out["iso"] = v
	}
	if v := tagString(x, exif.FNumber); v != "" {
		out["aperture"] = "f/" + v
	}
	if v := tagString(x, exif.ExposureTime); v != "" {
		out["shutter"] = v + "s"
	}
	if v := tagString(x, exif.FocalLength); v != "" {
		out["focalLength"] = v + "mm"
	}
	return out
}

func tagString(x *exif.Exif, name exif.FieldName) (out string) {
	defer func() {
		if recover() != nil {
			out = ""
		}
	}()
	tag, err := x.Get(name)
	if err != nil || tag == nil {
		return ""
	}
	s, err := tag.StringVal()
	if err == nil && s != "" {
		return s
	}
	if i, err := tag.Int(0); err == nil {
		return fmt.Sprintf("%d", i)
	}
	if r, err := tag.Rat(0); err == nil && r != nil {
		f, _ := r.Float64()
		return trimFloat(f)
	}
	return tag.String()
}

func trimFloat(f float64) string {
	if f == float64(int64(f)) {
		return fmt.Sprintf("%d", int64(f))
	}
	return fmt.Sprintf("%.1f", f)
}

func joinNonEmpty(sep string, parts ...string) string {
	out := ""
	for _, p := range parts {
		if p == "" {
			continue
		}
		if out != "" {
			out += sep
		}
		out += p
	}
	return out
}

// ImageSize 读取图片宽高，失败返回 0,0。
func ImageSize(data []byte) (int, int) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return 0, 0
	}
	return cfg.Width, cfg.Height
}

func ExifDimensions(data []byte) map[string]any {
	w, h := ImageSize(data)
	return map[string]any{"width": w, "height": h}
}
