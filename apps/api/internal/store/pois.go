package store

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	"trailog/internal/model"
)

const poiColumns = `p.id, p.name, p.city, p.district, p.category, p.lat, p.lng, p.description,
	p.cover_url, p.rating, p.ticket_price, p.opening_hours, p.best_season, p.tags`

func scanPOI(row scanner) (*model.POI, error) {
	var p model.POI
	err := row.Scan(&p.ID, &p.Name, &p.City, &p.District, &p.Category, &p.Lat, &p.Lng,
		&p.Description, &p.CoverURL, &p.Rating, &p.TicketPrice, &p.OpeningHours, &p.BestSeason, &p.Tags)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if p.Tags == nil {
		p.Tags = []string{}
	}
	return &p, nil
}

func (s *Store) ListPOIs(ctx context.Context, city, query, category string, limit int) ([]model.POI, error) {
	if limit <= 0 || limit > 100 {
		limit = 60
	}
	args := []any{}
	where := []string{"1=1"}
	if city != "" {
		args = append(args, city)
		where = append(where, "p.city=$"+itoa(len(args)))
	}
	if category != "" {
		args = append(args, category)
		where = append(where, "p.category=$"+itoa(len(args)))
	}
	if query != "" {
		args = append(args, "%"+query+"%")
		like := "$" + itoa(len(args))
		where = append(where, "(p.name ILIKE "+like+" OR p.description ILIKE "+like+
			" OR p.city ILIKE "+like+" OR p.district ILIKE "+like+" OR p.category ILIKE "+like+
			" OR EXISTS (SELECT 1 FROM unnest(p.tags) t WHERE t ILIKE "+like+"))")
	}
	args = append(args, limit)

	sql := `SELECT ` + poiColumns + `, (SELECT count(*) FROM posts po WHERE po.poi_id=p.id AND po.visibility='public') AS photo_count
		FROM pois p WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY p.rating DESC, p.name ASC LIMIT $` + itoa(len(args))
	rows, err := s.Pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.POI{}
	for rows.Next() {
		var p model.POI
		if err := rows.Scan(&p.ID, &p.Name, &p.City, &p.District, &p.Category, &p.Lat, &p.Lng,
			&p.Description, &p.CoverURL, &p.Rating, &p.TicketPrice, &p.OpeningHours, &p.BestSeason,
			&p.Tags, &p.PhotoCount); err != nil {
			return nil, err
		}
		if p.Tags == nil {
			p.Tags = []string{}
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) GetPOI(ctx context.Context, id string) (*model.POI, error) {
	row := s.Pool.QueryRow(ctx, `SELECT `+poiColumns+`,
		(SELECT count(*) FROM posts po WHERE po.poi_id=p.id AND po.visibility='public') AS photo_count
		FROM pois p WHERE p.id=$1`, id)
	var p model.POI
	err := row.Scan(&p.ID, &p.Name, &p.City, &p.District, &p.Category, &p.Lat, &p.Lng,
		&p.Description, &p.CoverURL, &p.Rating, &p.TicketPrice, &p.OpeningHours, &p.BestSeason,
		&p.Tags, &p.PhotoCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if p.Tags == nil {
		p.Tags = []string{}
	}
	return &p, nil
}

func (s *Store) POIsByCity(ctx context.Context, city string, limit int) ([]model.POI, error) {
	return s.ListPOIs(ctx, city, "", "", limit)
}

func (s *Store) Cities(ctx context.Context) ([]model.CitySummary, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT p.city,
		       count(DISTINCT p.id),
		       (SELECT count(*) FROM posts po WHERE po.city=p.city AND po.visibility='public'),
		       (array_agg(p.cover_url ORDER BY p.rating DESC))[1]
		FROM pois p
		GROUP BY p.city
		ORDER BY count(DISTINCT p.id) DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.CitySummary{}
	for rows.Next() {
		var c model.CitySummary
		if err := rows.Scan(&c.Name, &c.POICount, &c.PostCount, &c.CoverURL); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) SearchPOIs(ctx context.Context, query string, limit int) ([]model.POI, error) {
	return s.ListPOIs(ctx, "", query, "", limit)
}
