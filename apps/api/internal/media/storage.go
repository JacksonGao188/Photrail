package media

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"photrail/internal/config"
)

type Storage interface {
	Put(ctx context.Context, key string, data []byte, contentType string) (string, error)
	Get(ctx context.Context, key string) ([]byte, error)
	PublicURL(key string) string
	// KeyFromURL 把本存储的公开地址还原成 key，用于给历史图片补缩略图。
	KeyFromURL(publicURL string) (string, bool)
	Driver() string
}

func NewStorage(ctx context.Context, cfg config.Config) (Storage, error) {
	if cfg.StorageDriver == "s3" {
		s, err := newS3Storage(ctx, cfg)
		if err == nil {
			return s, nil
		}
		log.Printf("[storage] MinIO 不可用（%v），回退到本地磁盘存储", err)
	}
	return newLocalStorage(cfg), nil
}

// ---------- S3 / MinIO ----------

type s3Storage struct {
	client *minio.Client
	bucket string
	base   string
}

func newS3Storage(ctx context.Context, cfg config.Config) (*s3Storage, error) {
	client, err := minio.New(cfg.S3Endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(cfg.S3AccessKey, cfg.S3SecretKey, ""),
		Secure: cfg.S3UseSSL,
	})
	if err != nil {
		return nil, err
	}
	exists, err := client.BucketExists(ctx, cfg.S3Bucket)
	if err != nil {
		return nil, err
	}
	if !exists {
		if err := client.MakeBucket(ctx, cfg.S3Bucket, minio.MakeBucketOptions{}); err != nil {
			return nil, err
		}
	}
	policy := fmt.Sprintf(`{
		"Version": "2012-10-17",
		"Statement": [{
			"Effect": "Allow",
			"Principal": {"AWS": ["*"]},
			"Action": ["s3:GetObject"],
			"Resource": ["arn:aws:s3:::%s/*"]
		}]
	}`, cfg.S3Bucket)
	if err := client.SetBucketPolicy(ctx, cfg.S3Bucket, policy); err != nil {
		log.Printf("[storage] 无法设置公开读策略: %v", err)
	}
	scheme := "http"
	if cfg.S3UseSSL {
		scheme = "https"
	}
	return &s3Storage{
		client: client,
		bucket: cfg.S3Bucket,
		base:   fmt.Sprintf("%s://%s/%s", scheme, cfg.S3Endpoint, cfg.S3Bucket),
	}, nil
}

func (s *s3Storage) Put(ctx context.Context, key string, data []byte, contentType string) (string, error) {
	_, err := s.client.PutObject(ctx, s.bucket, key, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{
		ContentType:  contentType,
		CacheControl: "public, max-age=31536000, immutable",
	})
	if err != nil {
		return "", err
	}
	return s.PublicURL(key), nil
}

func (s *s3Storage) Get(ctx context.Context, key string) ([]byte, error) {
	obj, err := s.client.GetObject(ctx, s.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	defer obj.Close()
	return io.ReadAll(obj)
}

func (s *s3Storage) PublicURL(key string) string {
	return strings.TrimRight(s.base, "/") + "/" + strings.TrimLeft(key, "/")
}

func (s *s3Storage) KeyFromURL(publicURL string) (string, bool) {
	prefix := strings.TrimRight(s.base, "/") + "/"
	if !strings.HasPrefix(publicURL, prefix) {
		return "", false
	}
	key := strings.TrimPrefix(publicURL, prefix)
	if key == "" {
		return "", false
	}
	return key, true
}

func (s *s3Storage) Driver() string { return "s3" }

// ---------- 本地磁盘 ----------

type localStorage struct {
	dir     string
	baseURL string
}

func newLocalStorage(cfg config.Config) *localStorage {
	dir := cfg.LocalUploadDir
	_ = os.MkdirAll(filepath.Join(dir, "posts"), 0o755)
	return &localStorage{dir: dir, baseURL: strings.TrimRight(cfg.PublicAPIURL, "/") + "/uploads"}
}

func (s *localStorage) Put(_ context.Context, key string, data []byte, _ string) (string, error) {
	full := filepath.Join(s.dir, filepath.FromSlash(key))
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		return "", err
	}
	if err := os.WriteFile(full, data, 0o644); err != nil {
		return "", err
	}
	parts := strings.Split(key, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	return s.baseURL + "/" + strings.Join(parts, "/"), nil
}

func (s *localStorage) Get(_ context.Context, key string) ([]byte, error) {
	full := filepath.Join(s.dir, filepath.FromSlash(key))
	rel, err := filepath.Rel(s.dir, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil, fmt.Errorf("invalid storage key")
	}
	return os.ReadFile(full)
}

func (s *localStorage) PublicURL(key string) string {
	return s.baseURL + "/" + key
}

func (s *localStorage) KeyFromURL(publicURL string) (string, bool) {
	prefix := strings.TrimRight(s.baseURL, "/") + "/"
	if !strings.HasPrefix(publicURL, prefix) {
		return "", false
	}
	key, err := url.PathUnescape(strings.TrimPrefix(publicURL, prefix))
	if err != nil || key == "" {
		return "", false
	}
	return key, true
}

func (s *localStorage) Driver() string { return "local" }

func (s *localStorage) Dir() string { return s.dir }
