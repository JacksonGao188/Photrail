package store

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	"photrail/internal/model"
)

const poiColumns = `p.id, p.name, p.country, p.province, p.city, p.district, p.category, p.lat, p.lng, p.description,
	p.cover_url, p.rating, p.ticket_price, p.opening_hours, p.best_season, p.tags`

func scanPOI(row scanner) (*model.POI, error) {
	var p model.POI
	err := row.Scan(&p.ID, &p.Name, &p.Country, &p.Province, &p.City, &p.District, &p.Category, &p.Lat, &p.Lng,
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

func (s *Store) ListPOIs(ctx context.Context, country, province, city, query, category string, limit int) ([]model.POI, error) {
	if limit <= 0 || limit > 100 {
		limit = 60
	}
	args := []any{}
	where := []string{"1=1"}
	if country != "" {
		args = append(args, country)
		where = append(where, "p.country=$"+itoa(len(args)))
	}
	if province != "" {
		args = append(args, province)
		where = append(where, "p.province=$"+itoa(len(args)))
	}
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
			" OR p.country ILIKE "+like+" OR p.province ILIKE "+like+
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
		if err := rows.Scan(&p.ID, &p.Name, &p.Country, &p.Province, &p.City, &p.District, &p.Category, &p.Lat, &p.Lng,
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
	err := row.Scan(&p.ID, &p.Name, &p.Country, &p.Province, &p.City, &p.District, &p.Category, &p.Lat, &p.Lng,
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
	return s.ListPOIs(ctx, "", "", city, "", "", limit)
}

// Regions 汇总景点所在的国家 / 省州 / 城市，供发布页的级联选择器使用。
// 各层级按景点数从多到少排序，热门目的地优先出现。
func (s *Store) Regions(ctx context.Context) ([]model.RegionCountry, error) {
	rows, err := s.Pool.Query(ctx, `
		WITH city_counts AS (
			SELECT country, province, city, count(*) AS poi_count
			FROM pois
			WHERE country <> ''
			GROUP BY country, province, city
		)
		SELECT country, province, city, poi_count,
		       sum(poi_count) OVER (PARTITION BY country) AS country_total,
		       sum(poi_count) OVER (PARTITION BY country, province) AS province_total
		FROM city_counts
		ORDER BY country_total DESC, country,
		         province_total DESC, province,
		         poi_count DESC, city`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []model.RegionCountry{}
	var currentCountry *model.RegionCountry
	var currentProvince *model.RegionProvince
	for rows.Next() {
		var country, province, city string
		var cityCount, countryCount, provinceCount int
		if err := rows.Scan(&country, &province, &city, &cityCount, &countryCount, &provinceCount); err != nil {
			return nil, err
		}
		if currentCountry == nil || currentCountry.Name != country {
			out = append(out, model.RegionCountry{Name: country, POICount: countryCount})
			currentCountry = &out[len(out)-1]
			currentProvince = nil
		}
		if currentProvince == nil || currentProvince.Name != province {
			currentCountry.Provinces = append(currentCountry.Provinces,
				model.RegionProvince{Name: province, POICount: provinceCount})
			currentProvince = &currentCountry.Provinces[len(currentCountry.Provinces)-1]
		}
		currentProvince.Cities = append(currentProvince.Cities,
			model.RegionCity{Name: city, POICount: cityCount})
	}
	return out, rows.Err()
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
	return s.ListPOIs(ctx, "", "", "", query, "", limit)
}
