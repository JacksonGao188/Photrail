package cache

import (
	"context"
	"encoding/json"
	"log"
	"time"

	"github.com/redis/go-redis/v9"
)

type Cache struct {
	rdb     *redis.Client
	enabled bool
}

// New 连接 Redis；失败时返回降级（no-op）缓存，不阻断服务启动。
func New(ctx context.Context, redisURL string) *Cache {
	opts, err := redis.ParseURL(redisURL)
	if err != nil {
		log.Printf("[cache] Redis URL 无效（%v），使用内存直连模式", err)
		return &Cache{}
	}
	rdb := redis.NewClient(opts)
	pingCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	if err := rdb.Ping(pingCtx).Err(); err != nil {
		log.Printf("[cache] Redis 不可用（%v），缓存已禁用", err)
		_ = rdb.Close()
		return &Cache{}
	}
	log.Printf("[cache] Redis 已连接 %s", opts.Addr)
	return &Cache{rdb: rdb, enabled: true}
}

func (c *Cache) Close() {
	if c != nil && c.rdb != nil {
		_ = c.rdb.Close()
	}
}

func (c *Cache) Enabled() bool { return c != nil && c.enabled }

func (c *Cache) GetJSON(ctx context.Context, key string, dst any) bool {
	if !c.Enabled() {
		return false
	}
	raw, err := c.rdb.Get(ctx, key).Bytes()
	if err != nil {
		return false
	}
	return json.Unmarshal(raw, dst) == nil
}

func (c *Cache) SetJSON(ctx context.Context, key string, value any, ttl time.Duration) {
	if !c.Enabled() {
		return
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return
	}
	_ = c.rdb.Set(ctx, key, raw, ttl).Err()
}

// IncrWindow 简单的滑动窗口限流：返回当前窗口内计数。
func (c *Cache) IncrWindow(ctx context.Context, key string, ttl time.Duration) (int64, bool) {
	if !c.Enabled() {
		return 0, false
	}
	pipe := c.rdb.Pipeline()
	incr := pipe.Incr(ctx, key)
	pipe.Expire(ctx, key, ttl)
	if _, err := pipe.Exec(ctx); err != nil {
		return 0, false
	}
	return incr.Val(), true
}
