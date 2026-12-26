package server

import (
	"context"
	"log"
	"sync"
	"sync/atomic"
	"time"

	"photrail/internal/media"
)

type thumbTarget struct {
	id  string
	url string
}

// BackfillMediaThumbs 给历史图片补生成缩略图。新上传的图片在 upload 时
// 已经生成过，这里只处理 thumb_url 为空、且地址属于当前存储的数据。
// 在独立 goroutine 中运行，失败不影响服务启动。
func (s *Server) BackfillMediaThumbs(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()

	rows, err := s.store.Pool.Query(ctx, `
		SELECT id, url FROM post_media
		WHERE kind = 'image' AND thumb_url = '' AND url <> ''
		LIMIT 200`)
	if err != nil {
		log.Printf("[thumb] 查询待补缩略图失败: %v", err)
		return
	}
	var targets []thumbTarget
	for rows.Next() {
		var t thumbTarget
		if err := rows.Scan(&t.id, &t.url); err != nil {
			rows.Close()
			log.Printf("[thumb] 读取待补数据失败: %v", err)
			return
		}
		targets = append(targets, t)
	}
	rows.Close()
	if len(targets) == 0 {
		return
	}

	var done atomic.Int64
	sem := make(chan struct{}, 4)
	var wg sync.WaitGroup
	for _, t := range targets {
		select {
		case sem <- struct{}{}:
		case <-ctx.Done():
		}
		if ctx.Err() != nil {
			break
		}
		wg.Add(1)
		go func(t thumbTarget) {
			defer wg.Done()
			defer func() { <-sem }()

			key, ok := s.storage.KeyFromURL(t.url)
			if !ok {
				// 外部图源（如历史 seed 数据）没有本地 key，由 seed 镜像流程处理。
				return
			}
			data, err := s.storage.Get(ctx, key)
			if err != nil {
				return
			}
			thumb, _, _, err := media.Thumbnail(data, media.ThumbMaxEdge, 82)
			if err != nil {
				return
			}
			thumbURL, err := s.storage.Put(ctx, media.ThumbKey(key), thumb, "image/jpeg")
			if err != nil {
				return
			}
			if _, err := s.store.Pool.Exec(ctx, `UPDATE post_media SET thumb_url=$2 WHERE id=$1`, t.id, thumbURL); err != nil {
				return
			}
			done.Add(1)
		}(t)
	}
	wg.Wait()
	if n := done.Load(); n > 0 {
		log.Printf("[thumb] 已为 %d 张历史图片补生成缩略图", n)
	}
}
