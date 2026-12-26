package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"photrail/internal/model"
)

func (s *Store) CreateGuideWithPost(ctx context.Context, userID string, g model.Guide, visibility string) (*model.Guide, *model.Post, error) {
	guideID := uuid.NewString()
	content, err := json.Marshal(g.Content)
	if err != nil {
		return nil, nil, err
	}
	if g.Interests == nil {
		g.Interests = []string{}
	}

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `
		INSERT INTO guides (id, user_id, title, city, days, budget, interests, content, generated_by, is_public)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		guideID, userID, g.Title, g.City, g.Days, g.Budget, g.Interests, content, g.GeneratedBy, visibility == "public"); err != nil {
		return nil, nil, fmt.Errorf("insert guide: %w", err)
	}

	postID := uuid.NewString()
	meta, _ := json.Marshal(map[string]any{
		"guideId":    guideID,
		"days":       g.Days,
		"budget":     g.Budget,
		"interests":  g.Interests,
		"highlights": g.Content.Highlights,
		"waypoints":  guideWaypoints(g.Content.Days),
	})
	if _, err := tx.Exec(ctx, `
		INSERT INTO posts (id, user_id, type, title, content, city, metadata, tags, visibility)
		VALUES ($1,$2,'guide',$3,$4,$5,$6,$7,$8)`,
		postID, userID, g.Title, g.Content.Summary, g.City, meta, g.Interests, visibility); err != nil {
		return nil, nil, fmt.Errorf("insert guide post: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE guides SET post_id=$1 WHERE id=$2`, postID, guideID); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, nil, err
	}

	guide, err := s.GetGuide(ctx, guideID)
	if err != nil {
		return nil, nil, err
	}
	post, err := s.GetPost(ctx, postID, userID)
	if err != nil {
		return nil, nil, err
	}
	if guide != nil {
		guide.Post = post
	}
	return guide, post, nil
}

// guideWaypoints 把逐日行程里带坐标的站点抽成缩略地图可用的路线点。
// 同一坐标只保留第一次出现，避免地标在封面里重复编号。
func guideWaypoints(days []model.GuideDay) []model.Waypoint {
	points := []model.Waypoint{}
	seen := map[string]bool{}
	for _, day := range days {
		for _, item := range day.Items {
			if item.Lat == 0 || item.Lng == 0 {
				continue
			}
			key := fmt.Sprintf("%.4f,%.4f", item.Lat, item.Lng)
			if seen[key] {
				continue
			}
			seen[key] = true
			name := item.POIName
			if name == "" {
				name = item.Title
			}
			points = append(points, model.Waypoint{Name: name, Lat: item.Lat, Lng: item.Lng})
		}
	}
	return points
}

func (s *Store) GetGuide(ctx context.Context, id string) (*model.Guide, error) {
	row := s.Pool.QueryRow(ctx, `
		SELECT g.id, COALESCE(g.post_id::text, ''), g.title, g.city, g.days, g.budget, g.interests, g.content, g.generated_by, g.created_at,
		       u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender, u.home_city,
		       u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.created_at
		FROM guides g JOIN users u ON u.id=g.user_id
		WHERE g.id=$1 AND g.is_public=true`, id)
	var g model.Guide
	var content []byte
	var u model.User
	err := row.Scan(&g.ID, &g.PostID, &g.Title, &g.City, &g.Days, &g.Budget, &g.Interests, &content, &g.GeneratedBy, &g.CreatedAt,
		&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.Gender, &u.HomeCity,
		&u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(content, &g.Content)
	g.User = &u
	return &g, nil
}

func (s *Store) ListGuides(ctx context.Context, username, city string, limit int) ([]model.Guide, error) {
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	args := []any{}
	where := []string{"g.is_public=true"}
	if username != "" {
		args = append(args, username)
		where = append(where, "lower(u.username)=lower($"+itoa(len(args))+")")
	}
	if city != "" {
		args = append(args, city)
		where = append(where, "g.city=$"+itoa(len(args)))
	}
	args = append(args, limit)

	rows, err := s.Pool.Query(ctx, `
		SELECT g.id, COALESCE(g.post_id::text, ''), g.title, g.city, g.days, g.budget, g.interests, g.content, g.generated_by, g.created_at,
		       u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender, u.home_city,
		       u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.created_at
		FROM guides g JOIN users u ON u.id=g.user_id
		WHERE `+joinAnd(where)+`
		ORDER BY g.created_at DESC LIMIT $`+itoa(len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Guide{}
	for rows.Next() {
		var g model.Guide
		var content []byte
		var u model.User
		if err := rows.Scan(&g.ID, &g.PostID, &g.Title, &g.City, &g.Days, &g.Budget, &g.Interests, &content, &g.GeneratedBy, &g.CreatedAt,
			&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.Gender, &u.HomeCity,
			&u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(content, &g.Content)
		g.User = &u
		out = append(out, g)
	}
	return out, rows.Err()
}
