package media

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"strings"

	"github.com/rwcarlsen/goexif/exif"
)

const (
	// ThumbMaxEdge 缩略图长边上限。列表卡片在 2x 屏上约 1200px，1280 足够。
	ThumbMaxEdge = 1280
	// 超过这个像素数的原图不参与缩略图生成，避免解码时内存暴涨。
	maxDecodePixels = 45_000_000
)

// 限制同时解码的照片数量，避免多张 4000 万像素原图同时上传时内存峰值过高。
var thumbSem = make(chan struct{}, 2)

// Thumbnail 把原图等比缩到长边 maxEdge，并编码为 JPEG。
// 返回缩略图字节、宽、高；解码失败（例如暂不支持的 WebP/HEIC）时返回错误，
// 调用方应回退到原图地址。
func Thumbnail(data []byte, maxEdge, quality int) ([]byte, int, int, error) {
	thumbSem <- struct{}{}
	defer func() { <-thumbSem }()

	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, 0, 0, fmt.Errorf("decode config: %w", err)
	}
	if cfg.Width <= 0 || cfg.Height <= 0 {
		return nil, 0, 0, fmt.Errorf("invalid image size")
	}
	if cfg.Width*cfg.Height > maxDecodePixels {
		return nil, 0, 0, fmt.Errorf("image too large: %dx%d", cfg.Width, cfg.Height)
	}

	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, 0, 0, fmt.Errorf("decode image: %w", err)
	}
	src = applyOrientation(src, readOrientation(data))

	b := src.Bounds()
	sw, sh := b.Dx(), b.Dy()
	tw, th := fitSize(sw, sh, maxEdge)

	flat := flatten(src)
	resized := resizeBox(flat, tw, th)

	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, resized, &jpeg.Options{Quality: quality}); err != nil {
		return nil, 0, 0, fmt.Errorf("encode jpeg: %w", err)
	}
	return buf.Bytes(), tw, th, nil
}

// ThumbKey 由原图 key 推导缩略图 key：posts/a/b.jpg -> posts/a/b-thumb.jpg。
func ThumbKey(key string) string {
	key = strings.TrimLeft(key, "/")
	if i := strings.LastIndex(key, "."); i > strings.LastIndex(key, "/") {
		key = key[:i]
	}
	return key + "-thumb.jpg"
}

func fitSize(w, h, maxEdge int) (int, int) {
	if maxEdge <= 0 || (w <= maxEdge && h <= maxEdge) {
		return w, h
	}
	if w >= h {
		return maxEdge, max(1, h*maxEdge/w)
	}
	return max(1, w*maxEdge/h), maxEdge
}

// flatten 把任意色彩模型（含透明通道）铺到白底 RGBA 上，避免 JPEG 透明区域发黑。
func flatten(src image.Image) *image.RGBA {
	b := src.Bounds()
	dst := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src)
	draw.Draw(dst, dst.Bounds(), src, b.Min, draw.Over)
	return dst
}

// resizeBox 用面积平均（box filter）做缩小。每个目标像素对应的源像素恰好
// 铺满整张图，因此总计算量与源图像素数成正比，适合一次性缩略图生成。
func resizeBox(src *image.RGBA, tw, th int) *image.RGBA {
	sw, sh := src.Bounds().Dx(), src.Bounds().Dy()
	dst := image.NewRGBA(image.Rect(0, 0, tw, th))
	if tw == 0 || th == 0 {
		return dst
	}
	for ty := 0; ty < th; ty++ {
		y0 := ty * sh / th
		y1 := (ty + 1) * sh / th
		if y1 <= y0 {
			y1 = y0 + 1
		}
		if y1 > sh {
			y1 = sh
		}
		for tx := 0; tx < tw; tx++ {
			x0 := tx * sw / tw
			x1 := (tx + 1) * sw / tw
			if x1 <= x0 {
				x1 = x0 + 1
			}
			if x1 > sw {
				x1 = sw
			}
			var r, g, b, a uint64
			var n uint64
			for y := y0; y < y1; y++ {
				row := src.Pix[y*src.Stride:]
				for x := x0; x < x1; x++ {
					i := x * 4
					r += uint64(row[i])
					g += uint64(row[i+1])
					b += uint64(row[i+2])
					a += uint64(row[i+3])
					n++
				}
			}
			if n == 0 {
				continue
			}
			o := dst.PixOffset(tx, ty)
			dst.Pix[o] = uint8(r / n)
			dst.Pix[o+1] = uint8(g / n)
			dst.Pix[o+2] = uint8(b / n)
			dst.Pix[o+3] = uint8(a / n)
		}
	}
	return dst
}

func readOrientation(data []byte) int {
	x, err := exif.Decode(bytes.NewReader(data))
	if err != nil {
		return 1
	}
	tag, err := x.Get(exif.Orientation)
	if err != nil {
		return 1
	}
	v, err := tag.Int(0)
	if err != nil || v < 1 || v > 8 {
		return 1
	}
	return v
}

// applyOrientation 按 EXIF Orientation 把像素摆正，否则相机竖拍的照片
// 在缩略图里会横着显示（浏览器显示原图时会自己处理，服务端不会）。
func applyOrientation(src image.Image, orientation int) image.Image {
	if orientation <= 1 || orientation > 8 {
		return src
	}
	b := src.Bounds()
	sw, sh := b.Dx(), b.Dy()
	dw, dh := sw, sh
	swap := orientation >= 5
	if swap {
		dw, dh = sh, sw
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))

	for y := 0; y < dh; y++ {
		for x := 0; x < dw; x++ {
			var sx, sy int
			switch orientation {
			case 2:
				sx, sy = sw-1-x, y
			case 3:
				sx, sy = sw-1-x, sh-1-y
			case 4:
				sx, sy = x, sh-1-y
			case 5:
				sx, sy = y, x
			case 6:
				sx, sy = y, sh-1-x
			case 7:
				sx, sy = sw-1-y, sh-1-x
			case 8:
				sx, sy = sw-1-y, x
			}
			r, g, bb, a := src.At(b.Min.X+sx, b.Min.Y+sy).RGBA()
			o := dst.PixOffset(x, y)
			dst.Pix[o] = uint8(r >> 8)
			dst.Pix[o+1] = uint8(g >> 8)
			dst.Pix[o+2] = uint8(bb >> 8)
			dst.Pix[o+3] = uint8(a >> 8)
		}
	}
	return dst
}
