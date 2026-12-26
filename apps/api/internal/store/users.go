package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"photrail/internal/model"
)

const userColumns = `id, username, display_name, avatar_url, bio, gender, home_city, watermark_template, watermark_enabled, camera_brand, camera_brand_mark, follow_lists_public, footprints_public, created_at`

type scanner interface {
	Scan(dest ...any) error
}

func scanUser(row scanner) (*model.User, error) {
	var u model.User
	err := row.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.Gender, &u.HomeCity,
		&u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.FollowListsPublic, &u.FootprintsPublic, &u.CreatedAt)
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
	// camera_brand_mark 列有 CHECK 约束（只接受 logo / logo-text / text），
	// 调用方没设样式时统一落到默认的 logo，而不是写空串进去撞约束。
	mark := u.CameraBrandMark
	if mark == "" {
		mark = "logo"
	}
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO users (id, email, username, password_hash, display_name, avatar_url, bio, gender, home_city, watermark_template, watermark_enabled, camera_brand, camera_brand_mark)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
		u.ID, strings.ToLower(u.Email), u.Username, u.PasswordHash, u.DisplayName,
		u.AvatarURL, u.Bio, u.Gender, u.HomeCity, u.WatermarkTemplate, u.WatermarkEnabled, u.CameraBrand, mark)
	return err
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (*model.User, error) {
	row := s.Pool.QueryRow(ctx, `
		SELECT id, email, username, password_hash, display_name, avatar_url, bio, gender, home_city,
		       watermark_template, watermark_enabled, camera_brand, camera_brand_mark, follow_lists_public, footprints_public, created_at
		FROM users WHERE email=$1`, strings.ToLower(strings.TrimSpace(email)))
	var u model.User
	err := row.Scan(&u.ID, &u.Email, &u.Username, &u.PasswordHash, &u.DisplayName, &u.AvatarURL,
		&u.Bio, &u.Gender, &u.HomeCity, &u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.FollowListsPublic, &u.FootprintsPublic, &u.CreatedAt)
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
	Gender            *string
	HomeCity          *string
	AvatarURL         *string
	WatermarkTemplate *string
	WatermarkEnabled  *bool
	// CameraBrand 是相机品牌水印的机器值，空字符串表示「无品牌」；nil 表示本次不改。
	CameraBrand *string
	// CameraBrandMark 是品牌位的显示样式（logo / logo-text / text）；nil 表示本次不改。
	CameraBrandMark   *string
	FollowListsPublic *bool
	FootprintsPublic  *bool
}

func (s *Store) UpdateProfile(ctx context.Context, id string, p ProfileUpdate) (*model.User, error) {
	row := s.Pool.QueryRow(ctx, `
		UPDATE users SET
			display_name = COALESCE($2, display_name),
			bio = COALESCE($3, bio),
			gender = COALESCE($4, gender),
			home_city = COALESCE($5, home_city),
			avatar_url = COALESCE($6, avatar_url),
			watermark_template = COALESCE($7, watermark_template),
			watermark_enabled = COALESCE($8, watermark_enabled),
			camera_brand = COALESCE($11, camera_brand),
			camera_brand_mark = COALESCE($12, camera_brand_mark),
			follow_lists_public = COALESCE($9, follow_lists_public),
			footprints_public = COALESCE($10, footprints_public),
			updated_at = now()
		WHERE id=$1
		RETURNING `+userColumns, id, p.DisplayName, p.Bio, p.Gender, p.HomeCity, p.AvatarURL, p.WatermarkTemplate, p.WatermarkEnabled, p.FollowListsPublic, p.FootprintsPublic, p.CameraBrand, p.CameraBrandMark)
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
			(SELECT count(*) FROM guides WHERE user_id=$1 AND is_public=true),
			(SELECT count(*) FROM posts WHERE user_id=$1 AND visibility='public' AND lat IS NOT NULL AND lng IS NOT NULL)`, userID).
		Scan(&c.Posts, &c.Followers, &c.Following, &c.LikesReceived, &c.Guides, &c.Footprints)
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

// ListFollows 返回 userID 的关注者（following=false）或 TA 正在关注的人（following=true）。
// viewerID 用于给每一项标记 isFollowing，列表里可以直接关注/取关。
func (s *Store) ListFollows(ctx context.Context, userID, viewerID string, following bool, limit int) ([]model.User, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	join := `f.follower_id = u.id WHERE f.followee_id = $1`
	if following {
		join = `f.followee_id = u.id WHERE f.follower_id = $1`
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender, u.home_city,
		       u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.footprints_public, u.created_at,
		       EXISTS(SELECT 1 FROM follows vf WHERE vf.follower_id = $2 AND vf.followee_id = u.id)
		FROM follows f JOIN users u ON `+join+`
		ORDER BY f.created_at DESC, u.username ASC
		LIMIT $3`, userID, viewerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	users := []model.User{}
	for rows.Next() {
		var u model.User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.Gender, &u.HomeCity,
			&u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.FootprintsPublic, &u.CreatedAt, &u.IsFollowing); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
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
