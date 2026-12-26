package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"photrail/internal/model"
)

func (s *Store) CreateRouteWithPost(ctx context.Context, userID string, r model.RoutePlan, visibility string) (*model.RoutePlan, *model.Post, error) {
	routeID := uuid.NewString()
	waypoints, err := json.Marshal(r.Waypoints)
	if err != nil {
		return nil, nil, err
	}
	if r.Title == "" {
		r.Title = "「" + r.City + "」路线"
	}
	summary := r.Summary
	if summary == "" {
		names := make([]string, 0, len(r.Waypoints))
		for _, w := range r.Waypoints {
			names = append(names, w.Name)
		}
		summary = "途经 " + strings.Join(names, " → ")
	}
	aiPlan, err := json.Marshal(struct {
		AIMode        bool                    `json:"aiMode"`
		SuggestedMode string                  `json:"suggestedMode"`
		Strategy      string                  `json:"strategy"`
		Suggestions   []model.RouteSuggestion `json:"suggestions"`
		Segments      []model.RouteSegment    `json:"segments"`
		Tips          []string                `json:"tips"`
		GeneratedBy   string                  `json:"generatedBy"`
	}{
		AIMode:        r.AIMode,
		SuggestedMode: r.SuggestedMode,
		Strategy:      r.Strategy,
		Suggestions:   r.Suggestions,
		Segments:      r.Segments,
		Tips:          r.Tips,
		GeneratedBy:   r.GeneratedBy,
	})
	if err != nil {
		return nil, nil, err
	}

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `
		INSERT INTO route_plans (id, user_id, title, city, travel_mode, waypoints, polyline,
		                         distance_meters, duration_seconds, summary, ai_plan, is_public)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
		routeID, userID, r.Title, r.City, r.Mode, waypoints, r.Polyline,
		r.DistanceMeters, r.DurationSeconds, summary, aiPlan, visibility == "public"); err != nil {
		return nil, nil, fmt.Errorf("insert route: %w", err)
	}

	postID := uuid.NewString()
	meta, _ := json.Marshal(map[string]any{
		"routeId":         routeID,
		"mode":            r.Mode,
		"distanceMeters":  r.DistanceMeters,
		"durationSeconds": r.DurationSeconds,
		"waypoints":       r.Waypoints,
	})
	if _, err := tx.Exec(ctx, `
		INSERT INTO posts (id, user_id, type, title, content, city, metadata, visibility)
		VALUES ($1,$2,'guide',$3,$4,$5,$6,$7)`,
		postID, userID, r.Title, summary, r.City, meta, visibility); err != nil {
		return nil, nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE route_plans SET post_id=$1 WHERE id=$2`, postID, routeID); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, nil, err
	}

	route, err := s.GetRoute(ctx, routeID)
	if err != nil {
		return nil, nil, err
	}
	post, err := s.GetPost(ctx, postID, userID)
	if err != nil {
		return nil, nil, err
	}
	return route, post, nil
}

func scanRoute(row scanner) (*model.RoutePlan, error) {
	var r model.RoutePlan
	var waypoints, aiPlan []byte
	err := row.Scan(&r.ID, &r.Title, &r.City, &r.Mode, &waypoints, &r.Polyline,
		&r.DistanceMeters, &r.DurationSeconds, &r.Summary, &aiPlan, &r.CreatedAt, &r.PostID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(waypoints, &r.Waypoints)
	if r.Waypoints == nil {
		r.Waypoints = []model.Waypoint{}
	}
	var extra struct {
		AIMode        bool                    `json:"aiMode"`
		SuggestedMode string                  `json:"suggestedMode"`
		Strategy      string                  `json:"strategy"`
		Suggestions   []model.RouteSuggestion `json:"suggestions"`
		Segments      []model.RouteSegment    `json:"segments"`
		Tips          []string                `json:"tips"`
		GeneratedBy   string                  `json:"generatedBy"`
	}
	if len(aiPlan) > 0 {
		_ = json.Unmarshal(aiPlan, &extra)
	}
	r.AIMode = extra.AIMode
	r.SuggestedMode = extra.SuggestedMode
	r.Strategy = extra.Strategy
	r.Suggestions = extra.Suggestions
	r.Segments = extra.Segments
	r.Tips = extra.Tips
	r.GeneratedBy = extra.GeneratedBy
	return &r, nil
}

func (s *Store) GetRoute(ctx context.Context, id string) (*model.RoutePlan, error) {
	row := s.Pool.QueryRow(ctx, `
		SELECT id, title, city, travel_mode, waypoints, polyline, distance_meters, duration_seconds, summary, ai_plan, created_at,
		       COALESCE(post_id::text, '')
		FROM route_plans WHERE id=$1 AND is_public=true`, id)
	return scanRoute(row)
}

func (s *Store) ListRoutes(ctx context.Context, username string, limit int) ([]model.RoutePlan, error) {
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	if username == "" {
		rows, err := s.Pool.Query(ctx, `
			SELECT r.id, r.title, r.city, r.travel_mode, r.waypoints, r.polyline,
			       r.distance_meters, r.duration_seconds, r.summary, r.ai_plan, r.created_at,
			       COALESCE(r.post_id::text, '')
			FROM route_plans r WHERE r.is_public=true ORDER BY r.created_at DESC LIMIT $1`, limit)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		out := []model.RoutePlan{}
		for rows.Next() {
			r, err := scanRoute(rows)
			if err != nil {
				return nil, err
			}
			out = append(out, *r)
		}
		return out, rows.Err()
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT r.id, r.title, r.city, r.travel_mode, r.waypoints, r.polyline,
		       r.distance_meters, r.duration_seconds, r.summary, r.ai_plan, r.created_at,
		       COALESCE(r.post_id::text, '')
		FROM route_plans r JOIN users u ON u.id=r.user_id
		WHERE r.is_public=true AND lower(u.username)=lower($1)
		ORDER BY r.created_at DESC LIMIT $2`, username, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.RoutePlan{}
	for rows.Next() {
		r, err := scanRoute(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *r)
	}
	return out, rows.Err()
}
