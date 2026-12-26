package store

import (
	"context"
	"encoding/json"
	"fmt"

	"photrail/internal/model"
)

// ListFootprints 返回用户所有带坐标的动态，按时间倒序。
// includePrivate 为 true 时（本人查看）会包含仅自己可见的旅记，访客永远只能看到公开内容。
func (s *Store) ListFootprints(ctx context.Context, userID string, includePrivate bool) ([]model.Footprint, *model.FootprintStats, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT p.id, p.type, p.title, p.city, p.location_name, p.lat, p.lng, p.visibility,
		       p.like_count, p.comment_count, p.metadata, p.created_at,
		       COALESCE(
		           NULLIF((SELECT pm.thumb_url FROM post_media pm WHERE pm.post_id=p.id ORDER BY pm.sort_order ASC LIMIT 1), ''),
		           (SELECT pm.url FROM post_media pm WHERE pm.post_id=p.id ORDER BY pm.sort_order ASC LIMIT 1),
		           ''
		       ) AS cover_url,
		       COALESCE((SELECT pm.kind FROM post_media pm WHERE pm.post_id=p.id ORDER BY pm.sort_order ASC LIMIT 1), '') AS media_kind
		FROM posts p
		WHERE p.user_id=$1
		  AND p.lat IS NOT NULL AND p.lng IS NOT NULL
		  AND p.lat BETWEEN -90 AND 90 AND p.lng BETWEEN -180 AND 180
		  AND ($2 OR p.visibility='public')
		ORDER BY p.created_at DESC
		LIMIT 1000`, userID, includePrivate)
	if err != nil {
		return nil, nil, fmt.Errorf("list footprints: %w", err)
	}
	defer rows.Close()

	items := []model.Footprint{}
	cities := map[string]bool{}
	places := map[string]bool{}
	for rows.Next() {
		var f model.Footprint
		var metadata []byte
		if err := rows.Scan(
			&f.ID, &f.Type, &f.Title, &f.City, &f.LocationName, &f.Lat, &f.Lng, &f.Visibility,
			&f.LikeCount, &f.CommentCount, &metadata, &f.CreatedAt, &f.CoverURL, &f.MediaKind,
		); err != nil {
			return nil, nil, err
		}
		f.Metadata = map[string]any{}
		_ = json.Unmarshal(metadata, &f.Metadata)
		if f.Metadata == nil {
			f.Metadata = map[string]any{}
		}
		if f.City != "" {
			cities[f.City] = true
		}
		// 约 100 米内视为同一个打卡地点；前端会用同样的精度做聚合。
		places[fmt.Sprintf("%.3f,%.3f", f.Lat, f.Lng)] = true
		items = append(items, f)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	stats := &model.FootprintStats{
		Posts:  len(items),
		Cities: len(cities),
		Places: len(places),
	}
	if len(items) > 0 {
		last := items[0].CreatedAt
		first := items[len(items)-1].CreatedAt
		stats.LastAt = &last
		stats.FirstAt = &first
	}
	return items, stats, nil
}
