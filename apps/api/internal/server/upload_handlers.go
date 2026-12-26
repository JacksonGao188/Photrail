package server

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"photrail/internal/media"
)

const (
	maxImageBytes     = 30 << 20
	maxVideoBytes     = 300 << 20
	maxLiveVideoBytes = 80 << 20
	maxClientExifSize = 16 << 10
)

func (s *Server) upload(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxVideoBytes+16<<20)

	kind := strings.TrimSpace(c.DefaultPostForm("kind", "image"))
	if kind != "image" && kind != "video" {
		fail(c, http.StatusBadRequest, "bad_request", "媒体类型无效")
		return
	}

	fileHeader, err := c.FormFile("file")
	if err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "缺少上传文件")
		return
	}
	maxBytes := int64(maxImageBytes)
	if kind == "video" {
		maxBytes = maxVideoBytes
	}
	if fileHeader.Size > maxBytes {
		fail(c, http.StatusRequestEntityTooLarge, "too_large", "文件超出大小限制")
		return
	}
	data, err := readFile(fileHeader)
	if err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "读取上传文件失败")
		return
	}
	contentType := detectMediaType(data, fileHeader.Filename)
	if kind == "image" && !strings.HasPrefix(contentType, "image/") {
		fail(c, http.StatusBadRequest, "bad_request", "仅支持常见图片格式")
		return
	}
	if kind == "video" && !strings.HasPrefix(contentType, "video/") {
		fail(c, http.StatusBadRequest, "bad_request", "仅支持常见视频格式")
		return
	}

	ext := extensionFor(contentType, fileHeader.Filename)
	userID := currentUserID(c)
	key := fmt.Sprintf("posts/%s/%s%s", userID, uuid.NewString(), ext)
	publicURL, err := s.storage.Put(c.Request.Context(), key, data, contentType)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "保存文件失败")
		return
	}

	width, height := 0, 0
	exif := map[string]any{}
	filterID := strings.TrimSpace(c.PostForm("filter"))
	if filterID == "" {
		filterID = "original"
	}
	originalURL := ""
	thumbURL := ""
	liveVideoURL := ""

	if kind == "image" {
		width, height = media.ImageSize(data)
		// 列表卡片只需要 1280px 以内的缩略图，避免把几 MB 的原图塞进信息流。
		if thumb, _, _, err := media.Thumbnail(data, media.ThumbMaxEdge, 82); err == nil {
			if u, err := s.storage.Put(c.Request.Context(), media.ThumbKey(key), thumb, "image/jpeg"); err == nil {
				thumbURL = u
			} else {
				log.Printf("[upload] 保存缩略图失败: %v", err)
			}
		} else {
			log.Printf("[upload] 生成缩略图失败（回退原图）: %v", err)
		}
		exifSource := data
		exifSourceName := fileHeader.Filename
		if originalHeader, err := c.FormFile("original"); err == nil && originalHeader.Size > 0 && originalHeader.Size <= maxImageBytes {
			if originalData, err := readFile(originalHeader); err == nil {
				exifSource = originalData
				exifSourceName = originalHeader.Filename
				originalType := detectMediaType(originalData, originalHeader.Filename)
				origKey := fmt.Sprintf("posts/%s/%s-original%s", userID, uuid.NewString(), extensionFor(originalType, originalHeader.Filename))
				if u, err := s.storage.Put(c.Request.Context(), origKey, originalData, originalType); err == nil {
					originalURL = u
				}
			}
		}
		exif = media.ExtractExif(exifSource)
		// 无 EXIF 或 EXIF 里识别不出品牌时（元数据被剥离 / 转换丢失），
		// 用原始文件名做最后一层兕底：IMG_ / DSCF / DJI_ 等出厂命名能推断品牌。
		if exif["cameraBrand"] == "" {
			if key := media.CameraBrandKeyFromFilename(exifSourceName); key != "" {
				exif["cameraBrand"] = key
			}
		}
		// HEIC 的原图 EXIF 无法在服务端可靠解析，允许前端用 exifr 解析后补上；
		// 只接受白名单字段，服务端已解析出的值优先。
		for k, v := range parseClientExif(c.PostForm("exif")) {
			if _, exists := exif[k]; !exists {
				exif[k] = v
			}
		}

		if liveHeader, err := c.FormFile("liveVideo"); err == nil && liveHeader.Size > 0 {
			if liveHeader.Size > maxLiveVideoBytes {
				fail(c, http.StatusRequestEntityTooLarge, "too_large", "实况片段超出大小限制")
				return
			}
			liveData, err := readFile(liveHeader)
			if err != nil {
				fail(c, http.StatusBadRequest, "bad_request", "读取实况片段失败")
				return
			}
			liveType := detectMediaType(liveData, liveHeader.Filename)
			if !strings.HasPrefix(liveType, "video/") {
				fail(c, http.StatusBadRequest, "bad_request", "实况片段格式无效")
				return
			}
			liveKey := fmt.Sprintf("posts/%s/%s-live%s", userID, uuid.NewString(), extensionFor(liveType, liveHeader.Filename))
			liveURL, err := s.storage.Put(c.Request.Context(), liveKey, liveData, liveType)
			if err != nil {
				fail(c, http.StatusInternalServerError, "internal", "保存实况片段失败")
				return
			}
			liveVideoURL = liveURL
		}

		if width > 0 {
			exif["width"] = width
			exif["height"] = height
		}
	}

	durationSec := 0.0
	if v := c.PostForm("durationSec"); v != "" {
		durationSec, _ = strconv.ParseFloat(v, 64)
	}

	c.JSON(http.StatusCreated, gin.H{
		"media": gin.H{
			"kind":         kind,
			"url":          publicURL,
			"thumbUrl":     thumbURL,
			"originalUrl":  originalURL,
			"liveVideoUrl": liveVideoURL,
			"width":        width,
			"height":       height,
			"durationSec":  durationSec,
			"filter":       filterID,
			"exif":         exif,
			"sizeBytes":    len(data),
		},
	})
}

func readFile(header *multipart.FileHeader) ([]byte, error) {
	f, err := header.Open()
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(f)
}

func extensionFor(contentType, filename string) string {
	switch contentType {
	case "image/jpeg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/gif":
		return ".gif"
	case "image/webp":
		return ".webp"
	case "image/heic", "image/heif":
		return ".heic"
	case "video/mp4":
		return ".mp4"
	case "video/quicktime":
		return ".mov"
	case "video/webm":
		return ".webm"
	}
	ext := strings.ToLower(filepath.Ext(filename))
	if ext != "" && len(ext) <= 6 {
		return ext
	}
	return ".bin"
}

// detectMediaType 补上标准库未内置的 HEIF / QuickTime 识别。
// 只按 ISO BMFF 的文件魔数判断，避免仅凭扩展名把任意文件当成图片或视频。
func detectMediaType(data []byte, filename string) string {
	detected := http.DetectContentType(data)
	if detected != "application/octet-stream" {
		return detected
	}
	switch brand := isoBMFFBrand(data); brand {
	case "heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1":
		if strings.EqualFold(filepath.Ext(filename), ".heif") {
			return "image/heif"
		}
		return "image/heic"
	case "qt  ":
		return "video/quicktime"
	}
	return detected
}

// isoBMFFBrand 返回 "ftyp" 盒子里的 major brand（如 heic、qt）。
func isoBMFFBrand(data []byte) string {
	if len(data) < 12 || string(data[4:8]) != "ftyp" {
		return ""
	}
	return string(data[8:12])
}

// clientExifStringKeys 是客户端补充 exif 的字符串字段白名单（任意字符串都收，
// 服务端已解析出的值优先）；cameraBrand 是枚举值，单独走内置品牌白名单校验。
var clientExifStringKeys = map[string]bool{
	"dateTaken":   true,
	"camera":      true,
	"lens":        true,
	"software":    true,
	"iso":         true,
	"aperture":    true,
	"shutter":     true,
	"focalLength": true,
	// cameraBrand 是枚举值：放行进分支后由 validClientCameraBrand 按内置品牌校验
	"cameraBrand": true,
}

// validClientCameraBrand 校验客户端补充的品牌值是否属于后端内置品牌白名单。
func validClientCameraBrand(v string) bool {
	for _, key := range media.CameraBrandKeys() {
		if key == v {
			return true
		}
	}
	return false
}

// parseClientExif 只接收前端补充的已知 EXIF 字段，避免任意 JSON 写入数据库。
// cameraBrand（照片 EXIF 中识别出的相机品牌，水印叠加品牌 logo 用）单独校验：
// 只接受后端内置品牌机器值（media.CameraBrandKeys），大小写 / 未知品牌一律拒绝；
// HEIC / 解析失败等场景由前端用 exifr 补充，服务端自己解析出的值优先。
func parseClientExif(raw string) map[string]any {
	if raw == "" || len(raw) > maxClientExifSize {
		return nil
	}
	var input map[string]any
	if err := json.Unmarshal([]byte(raw), &input); err != nil {
		return nil
	}
	out := map[string]any{}
	for key, value := range input {
		if clientExifStringKeys[key] {
			if s, ok := value.(string); ok {
				if s = strings.TrimSpace(s); s != "" && len(s) <= 256 {
					// cameraBrand 是枚举：只放行后端内置品牌，大小写偏差一律拒绝
					if key == "cameraBrand" && !validClientCameraBrand(s) {
						continue
					}
					out[key] = s
				}
			}
			continue
		}
		f, ok := value.(float64)
		if !ok {
			continue
		}
		switch key {
		case "gpsLat":
			if f >= -90 && f <= 90 {
				out[key] = f
			}
		case "gpsLng":
			if f >= -180 && f <= 180 {
				out[key] = f
			}
		}
	}
	return out
}
