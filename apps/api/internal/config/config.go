package config

import (
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Port           string
	PublicAPIURL   string
	DatabaseURL    string
	RedisURL       string
	JWTSecret      string
	StorageDriver  string
	S3Endpoint     string
	S3AccessKey    string
	S3SecretKey    string
	S3Bucket       string
	S3UseSSL       bool
	LocalUploadDir string
	AIKey          string
	AIModel        string
	AIBase         string
	AMapWebKey     string
	SeedDemo       bool
	AllowedOrigins []string

	// AI 助手任务队列
	AssistantWorkers         int
	AssistantUserConcurrency int
}

func Load() Config {
	loadDotEnv()
	return Config{
		Port:           env("PORT", "8080"),
		PublicAPIURL:   env("PUBLIC_API_URL", "http://localhost:8080"),
		DatabaseURL:    env("DATABASE_URL", "postgres://photrail:photrail_dev@localhost:5433/photrail?sslmode=disable"),
		RedisURL:       env("REDIS_URL", "redis://localhost:6380/0"),
		JWTSecret:      env("JWT_SECRET", "photrail-local-dev-secret"),
		StorageDriver:  env("STORAGE_DRIVER", "local"),
		S3Endpoint:     env("S3_ENDPOINT", "localhost:9000"),
		S3AccessKey:    env("S3_ACCESS_KEY", "photrail"),
		S3SecretKey:    env("S3_SECRET_KEY", "photrail_dev_secret"),
		S3Bucket:       env("S3_BUCKET", "photrail-media"),
		S3UseSSL:       envBool("S3_USE_SSL", false),
		LocalUploadDir: env("LOCAL_UPLOAD_DIR", "./uploads"),
		AIKey:          envFirst("AI_API_KEY", "ANTHROPIC_API_KEY"),
		AIModel:        envFirst("AI_MODEL", "ANTHROPIC_MODEL", "claude-opus-5-5"),
		AIBase:         envFirst("AI_BASE_URL", "ANTHROPIC_BASE_URL"),
		AMapWebKey:     os.Getenv("AMAP_WEB_KEY"),
		SeedDemo:       envBool("SEED_DEMO", true),
		AllowedOrigins: strings.Split(env("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"), ","),

		AssistantWorkers:         envInt("AI_ASSISTANT_WORKERS", 32),
		AssistantUserConcurrency: envInt("AI_ASSISTANT_USER_CONCURRENCY", 10),
	}
}

func env(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

// envFirst 返回第一个非空环境变量；用于项目专用变量优先、兼容旧变量名。
func envFirst(keys ...string) string {
	for _, k := range keys {
		if v := strings.TrimSpace(os.Getenv(k)); v != "" {
			return v
		}
	}
	return ""
}

func envInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

func envBool(key string, fallback bool) bool {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return fallback
	}
	return b
}

// loadDotEnv 从当前目录向上查找 .env（最多 4 层），已存在的环境变量优先。
func loadDotEnv() {
	dir, err := os.Getwd()
	if err != nil {
		return
	}
	for i := 0; i < 4; i++ {
		path := filepath.Join(dir, ".env")
		if _, err := os.Stat(path); err == nil {
			if err := godotenv.Load(path); err != nil {
				log.Printf("[config] 读取 %s 失败: %v", path, err)
			}
			return
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return
		}
		dir = parent
	}
}
