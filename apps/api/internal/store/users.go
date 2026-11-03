package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"trailog/internal/model"
)

const userColumns = `id, username, display_name, avatar_url, bio, home_city, watermark_template, watermark_enabled, created_at`

type scanner interface {
	Scan(dest ...any) error
}

func scanUser(row scanner) (*model.User, error) {
	var u model.User
	err := row.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.HomeCity,
		&u.WatermarkTemplate, &u.WatermarkEnabled, &u.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func IsUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func (s *Store) CreateUser(ctx context.Context, u *model.User) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO users (id, email, username, password_hash, display_name, avatar_url, bio, home_city, watermark_template, watermark_enabled)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		u.ID, strings.ToLower(u.Email), u.Username, u.PasswordHash, u.DisplayName,
		u.AvatarURL, u.Bio, u.HomeCity, u.WatermarkTemplate, u.WatermarkEnabled)
	return err
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (*model.User, error) {
	row := s.Pool.QueryRow(ctx, `
		SELECT id, email, username, password_hash, display_name, avatar_url, bio, home_city,
		       watermark_template, watermark_enabled, created_at
		FROM users WHERE email=$1`, strings.ToLower(strings.TrimSpace(email)))
	var u model.User
	err := row.Scan(&u.ID, &u.Email, &u.Username, &u.PasswordHash, &u.DisplayName, &u.AvatarURL,
		&u.Bio, &u.HomeCity, &u.WatermarkTemplate, &u.WatermarkEnabled, &u.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) GetUserByID(ctx context.Context, id string) (*model.User, error) {
	row := s.Pool.QueryRow(ctx, `SELECT `+userColumns+` FROM users WHERE id=$1`, id)
	return scanUser(row)
}

func (s *Store) GetUserByUsername(ctx context.Context, username string) (*model.User, error) {
	row := s.Pool.QueryRow(ctx, `SELECT `+userColumns+` FROM users WHERE lower(username)=lower($1)`, username)
	return scanUser(row)
}

type ProfileUpdate struct {
	DisplayName       *string
	Bio               *string
	HomeCity          *string
	AvatarURL         *string
	WatermarkTemplate *string
	WatermarkEnabled  *bool
}

func (s *Store) UpdateProfile(ctx context.Context, id string, p ProfileUpdate) (*model.User, error) {
	row := s.Pool.QueryRow(ctx, `
		UPDATE users SET
			display_name = COALESCE($2, display_name),
			bio = COALESCE($3, bio),
			home_city = COALESCE($4, home_city),
			avatar_url = COALESCE($5, avatar_url),
			watermark_template = COALESCE($6, watermark_template),
			watermark_enabled = COALESCE($7, watermark_enabled),
			updated_at = now()
		WHERE id=$1
		RETURNING `+userColumns, id, p.DisplayName, p.Bio, p.HomeCity, p.AvatarURL, p.WatermarkTemplate, p.WatermarkEnabled)
	return scanUser(row)
}

func (s *Store) UserCounts(ctx context.Context, userID string) (*model.Counts, error) {
	var c model.Counts
	err := s.Pool.QueryRow(ctx, `
		SELECT
			(SELECT count(*) FROM posts WHERE user_id=$1 AND visibility='public'),
			(SELECT count(*) FROM follows WHERE followee_id=$1),
			(SELECT count(*) FROM follows WHERE follower_id=$1),
			(SELECT count(*) FROM likes l JOIN posts p ON p.id=l.post_id WHERE p.user_id=$1),
			(SELECT count(*) FROM guides WHERE user_id=$1 AND is_public=true)`, userID).
		Scan(&c.Posts, &c.Followers, &c.Following, &c.LikesReceived, &c.Guides)
	return &c, err
}

func (s *Store) IsFollowing(ctx context.Context, followerID, followeeID string) (bool, error) {
	var exists bool
	err := s.Pool.QueryRow(ctx,
		`SELECT EXISTS(SELECT 1 FROM follows WHERE follower_id=$1 AND followee_id=$2)`,
		followerID, followeeID).Scan(&exists)
	return exists, err
}

func (s *Store) ToggleFollow(ctx context.Context, followerID, followeeID string) (bool, error) {
	if followerID == followeeID {
		return false, errors.New("cannot follow yourself")
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `DELETE FROM follows WHERE follower_id=$1 AND followee_id=$2`, followerID, followeeID)
	if err != nil {
		return false, err
	}
	following := false
	if tag.RowsAffected() == 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO follows(follower_id, followee_id) VALUES($1,$2)`, followerID, followeeID); err != nil {
			return false, err
		}
		following = true
	}
	return following, tx.Commit(ctx)
}

func (s *Store) RecentCities(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT city, max(created_at) AS latest FROM posts
		WHERE user_id=$1 AND city <> '' GROUP BY city ORDER BY latest DESC LIMIT 5`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cities := []string{}
	for rows.Next() {
		var city string
		var latest time.Time
		if err := rows.Scan(&city, &latest); err != nil {
			return nil, err
		}
		cities = append(cities, city)
	}
	return cities, rows.Err()
}
