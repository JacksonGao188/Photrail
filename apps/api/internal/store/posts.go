package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"photrail/internal/model"
)

const postSelect = `
SELECT p.id, p.type, p.title, p.content, p.city, p.location_name, p.lat, p.lng,
       p.metadata, p.tags, p.visibility, p.like_count, p.comment_count, p.save_count, p.created_at,
       u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender, u.home_city,
       u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.created_at,
       COALESCE(p.poi_id::text, '') AS poi_id,
       EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=$1) AS liked,
       EXISTS(SELECT 1 FROM saves s WHERE s.post_id=p.id AND s.user_id=$1) AS saved
FROM posts p JOIN users u ON u.id=p.user_id`

type scannedPost struct {
	post  model.Post
	user  model.User
	poiID string
	liked bool
	saved bool
}

func scanPost(row scanner) (*scannedPost, error) {
	var sp scannedPost
	var lat, lng pgtype.Float8
	var metadata []byte
	var userCreated time.Time
	err := row.Scan(
		&sp.post.ID, &sp.post.Type, &sp.post.Title, &sp.post.Content, &sp.post.City, &sp.post.LocationName,
		&lat, &lng, &metadata, &sp.post.Tags, &sp.post.Visibility,
		&sp.post.LikeCount, &sp.post.CommentCount, &sp.post.SaveCount, &sp.post.CreatedAt,
		&sp.user.ID, &sp.user.Username, &sp.user.DisplayName, &sp.user.AvatarURL, &sp.user.Bio,
		&sp.user.Gender, &sp.user.HomeCity, &sp.user.WatermarkTemplate, &sp.user.WatermarkEnabled, &sp.user.CameraBrand, &sp.user.CameraBrandMark, &userCreated,
		&sp.poiID, &sp.liked, &sp.saved,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	sp.user.CreatedAt = userCreated
	if lat.Valid {
		v := lat.Float64
		sp.post.Lat = &v
	}
	if lng.Valid {
		v := lng.Float64
		sp.post.Lng = &v
	}
	sp.post.Metadata = map[string]any{}
	_ = json.Unmarshal(metadata, &sp.post.Metadata)
	if sp.post.Metadata == nil {
		sp.post.Metadata = map[string]any{}
	}
	if sp.post.Tags == nil {
		sp.post.Tags = []string{}
	}
	sp.post.Liked = sp.liked
	sp.post.Saved = sp.saved
	sp.post.User = &sp.user
	sp.post.Media = []model.Media{}
	return &sp, nil
}

func (s *Store) attachPostRelations(ctx context.Context, posts []model.Post) error {
	if len(posts) == 0 {
		return nil
	}
	ids := make([]string, 0, len(posts))
	for _, p := range posts {
		ids = append(ids, p.ID)
	}

	rows, err := s.Pool.Query(ctx, `
		SELECT id, post_id, kind, url, thumb_url, original_url, live_video_url, width, height, duration_sec, filter, exif, sort_order
		FROM post_media WHERE post_id = ANY($1::uuid[]) ORDER BY sort_order ASC`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	mediaByPost := map[string][]model.Media{}
	for rows.Next() {
		var m model.Media
		var postID string
		var exifRaw []byte
		if err := rows.Scan(&m.ID, &postID, &m.Kind, &m.URL, &m.ThumbURL, &m.OriginalURL, &m.LiveVideoURL, &m.Width, &m.Height,
			&m.DurationSec, &m.Filter, &exifRaw, &m.SortOrder); err != nil {
			return err
		}
		m.Exif = map[string]any{}
		_ = json.Unmarshal(exifRaw, &m.Exif)
		if m.Exif == nil {
			m.Exif = map[string]any{}
		}
		mediaByPost[postID] = append(mediaByPost[postID], m)
	}
	if err := rows.Err(); err != nil {
		return err
	}

	for i := range posts {
		if media, ok := mediaByPost[posts[i].ID]; ok {
			posts[i].Media = media
		}
	}
	return nil
}

func (s *Store) attachPOIs(ctx context.Context, posts []model.Post, idsByPost map[string]string) error {
	poiIDs := make([]string, 0, len(idsByPost))
	seen := map[string]bool{}
	for _, id := range idsByPost {
		if id != "" && !seen[id] {
			seen[id] = true
			poiIDs = append(poiIDs, id)
		}
	}
	if len(poiIDs) == 0 {
		return nil
	}
	rows, err := s.Pool.Query(ctx, `SELECT `+poiColumns+` FROM pois p WHERE p.id = ANY($1::uuid[])`, poiIDs)
	if err != nil {
		return err
	}
	defer rows.Close()
	poiMap := map[string]*model.POI{}
	for rows.Next() {
		// 复用 scanPOI，避免 poiColumns 增删字段时这里的手写 Scan 漏改。
		p, err := scanPOI(rows)
		if err != nil {
			return err
		}
		if p != nil {
			poiMap[p.ID] = p
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range posts {
		if pid, ok := idsByPost[posts[i].ID]; ok && pid != "" {
			posts[i].POI = poiMap[pid]
		}
	}
	return nil
}

type ListPostsQuery struct {
	ViewerID  string
	Type      string
	City      string
	POIID     string
	Username  string
	Query     string
	Cursor    string
	Following bool
	SavedOnly bool
	Limit     int
}

func (s *Store) ListPosts(ctx context.Context, q ListPostsQuery) ([]model.Post, string, error) {
	if q.Limit <= 0 || q.Limit > 50 {
		q.Limit = 20
	}
	args := []any{q.ViewerID}
	where := []string{"(p.visibility='public' OR p.user_id=$1)"}

	add := func(v any) string {
		args = append(args, v)
		return "$" + itoa(len(args))
	}

	if q.Type != "" {
		where = append(where, "p.type="+add(q.Type))
	}
	if q.City != "" {
		where = append(where, "p.city="+add(q.City))
	}
	if q.POIID != "" {
		where = append(where, "p.poi_id="+add(q.POIID))
	}
	if q.Username != "" {
		where = append(where, "lower(u.username)=lower("+add(q.Username)+")")
	}
	if q.Query != "" {
		like := add("%" + q.Query + "%")
		where = append(where, "(p.title ILIKE "+like+" OR p.content ILIKE "+like+
			" OR p.city ILIKE "+like+" OR u.username ILIKE "+like+" OR u.display_name ILIKE "+like+
			" OR EXISTS (SELECT 1 FROM unnest(p.tags) t WHERE t ILIKE "+like+"))")
	}
	if q.Following {
		where = append(where, "u.id IN (SELECT followee_id FROM follows WHERE follower_id=$1)")
	}
	if q.SavedOnly {
		where = append(where, "EXISTS(SELECT 1 FROM saves sv WHERE sv.post_id=p.id AND sv.user_id=$1)")
	}
	if q.Cursor != "" {
		if ts, id, ok := decodeCursor(q.Cursor); ok {
			p1 := add(ts)
			p2 := add(id)
			where = append(where, "(p.created_at, p.id) < ("+p1+", "+p2+")")
		}
	}
	args = append(args, q.Limit+1)
	limitPlaceholder := "$" + itoa(len(args))

	sql := postSelect + " WHERE " + strings.Join(where, " AND ") +
		" ORDER BY p.created_at DESC, p.id DESC LIMIT " + limitPlaceholder

	rows, err := s.Pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, "", fmt.Errorf("list posts: %w", err)
	}
	defer rows.Close()

	posts := []model.Post{}
	poiIDs := map[string]string{}
	for rows.Next() {
		sp, err := scanPost(rows)
		if err != nil {
			return nil, "", err
		}
		if sp == nil {
			continue
		}
		posts = append(posts, sp.post)
		poiIDs[sp.post.ID] = sp.poiID
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(posts) > q.Limit {
		posts = posts[:q.Limit]
		last := posts[len(posts)-1]
		nextCursor = encodeCursor(last.CreatedAt, last.ID)
	}
	if err := s.attachPostRelations(ctx, posts); err != nil {
		return nil, "", err
	}
	if err := s.attachPOIs(ctx, posts, poiIDs); err != nil {
		return nil, "", err
	}
	return posts, nextCursor, nil
}

func (s *Store) GetPost(ctx context.Context, id, viewerID string) (*model.Post, error) {
	row := s.Pool.QueryRow(ctx, postSelect+" WHERE p.id=$2", viewerID, id)
	sp, err := scanPost(row)
	if err != nil {
		return nil, err
	}
	if sp == nil {
		return nil, nil
	}
	post := sp.post
	posts := []model.Post{post}
	if err := s.attachPostRelations(ctx, posts); err != nil {
		return nil, err
	}
	if err := s.attachPOIs(ctx, posts, map[string]string{post.ID: sp.poiID}); err != nil {
		return nil, err
	}
	return &posts[0], nil
}

type CreatePostInput struct {
	UserID       string
	Type         string
	Title        string
	Content      string
	City         string
	LocationName string
	Lat          *float64
	Lng          *float64
	POIID        string
	Metadata     map[string]any
	Tags         []string
	Visibility   string
	Media        []model.Media
}

func (s *Store) CreatePost(ctx context.Context, in CreatePostInput) (*model.Post, error) {
	postID := uuid.NewString()
	if in.Metadata == nil {
		in.Metadata = map[string]any{}
	}
	if in.Tags == nil {
		in.Tags = []string{}
	}
	meta, err := json.Marshal(in.Metadata)
	if err != nil {
		return nil, err
	}
	var poiID any
	if in.POIID != "" {
		poiID = in.POIID
	}

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	_, err = tx.Exec(ctx, `
		INSERT INTO posts (id, user_id, type, title, content, city, location_name, lat, lng, poi_id, metadata, tags, visibility)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
		postID, in.UserID, in.Type, in.Title, in.Content, in.City, in.LocationName,
		in.Lat, in.Lng, poiID, meta, in.Tags, in.Visibility)
	if err != nil {
		return nil, fmt.Errorf("insert post: %w", err)
	}

	for i, m := range in.Media {
		exif, err := json.Marshal(m.Exif)
		if err != nil {
			return nil, err
		}
		if exif == nil {
			exif = []byte("{}")
		}
		kind := m.Kind
		if kind == "" {
			kind = "image"
		}
		filterID := m.Filter
		if filterID == "" {
			filterID = "original"
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO post_media (id, post_id, kind, url, thumb_url, original_url, live_video_url, width, height, duration_sec, filter, exif, sort_order)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
			uuid.NewString(), postID, kind, m.URL, m.ThumbURL, m.OriginalURL, m.LiveVideoURL, m.Width, m.Height,
			m.DurationSec, filterID, exif, i); err != nil {
			return nil, fmt.Errorf("insert media: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetPost(ctx, postID, in.UserID)
}

type UpdatePostInput struct {
	Title        string
	Content      string
	City         string
	LocationName string
	Tags         []string
	Visibility   string
}

// UpdatePost 更新作者自己的动态文案与可见性。AI 攻略/路线作品会同步标题、
// 城市、摘要和公开状态，避免动态卡片与详情页出现两份不一致的内容。
func (s *Store) UpdatePost(ctx context.Context, postID, userID string, in UpdatePostInput) (*model.Post, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `
		UPDATE posts SET title=$3, content=$4, city=$5, location_name=$6, tags=$7,
		                 visibility=$8, updated_at=now()
		WHERE id=$1 AND user_id=$2`,
		postID, userID, in.Title, in.Content, in.City, in.LocationName, in.Tags, in.Visibility)
	if err != nil {
		return nil, fmt.Errorf("update post: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, nil
	}

	isPublic := in.Visibility == "public"
	if _, err := tx.Exec(ctx, `
		UPDATE guides SET title=$3, city=$4, is_public=$5,
		                  content=jsonb_set(content, '{summary}', to_jsonb($6::text), true)
		WHERE post_id=$1 AND user_id=$2`,
		postID, userID, in.Title, in.City, isPublic, in.Content); err != nil {
		return nil, fmt.Errorf("sync guide: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE route_plans SET title=$3, city=$4, is_public=$5, summary=$6
		WHERE post_id=$1 AND user_id=$2`,
		postID, userID, in.Title, in.City, isPublic, in.Content); err != nil {
		return nil, fmt.Errorf("sync route: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetPost(ctx, postID, userID)
}

// DeletePost 删除动态，并清掉由它生成的攻略/路线，避免留下无法访问的孤立作品。
func (s *Store) DeletePost(ctx context.Context, postID, userID string) (bool, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `DELETE FROM guides WHERE post_id=$1 AND user_id=$2`, postID, userID); err != nil {
		return false, fmt.Errorf("delete guide: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM route_plans WHERE post_id=$1 AND user_id=$2`, postID, userID); err != nil {
		return false, fmt.Errorf("delete route: %w", err)
	}
	tag, err := tx.Exec(ctx, `DELETE FROM posts WHERE id=$1 AND user_id=$2`, postID, userID)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}
	if err := tx.Commit(ctx); err != nil {
		return false, err
	}
	return true, nil
}

func (s *Store) ToggleLike(ctx context.Context, postID, userID string) (bool, int, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `DELETE FROM likes WHERE user_id=$1 AND post_id=$2`, userID, postID)
	if err != nil {
		return false, 0, err
	}
	liked := tag.RowsAffected() == 0
	if liked {
		if _, err := tx.Exec(ctx, `INSERT INTO likes(user_id, post_id) VALUES($1,$2)`, userID, postID); err != nil {
			return false, 0, err
		}
		if _, err := tx.Exec(ctx, `UPDATE posts SET like_count=like_count+1 WHERE id=$1`, postID); err != nil {
			return false, 0, err
		}
	} else {
		if _, err := tx.Exec(ctx, `UPDATE posts SET like_count=GREATEST(like_count-1,0) WHERE id=$1`, postID); err != nil {
			return false, 0, err
		}
	}
	var count int
	if err := tx.QueryRow(ctx, `SELECT like_count FROM posts WHERE id=$1`, postID).Scan(&count); err != nil {
		return false, 0, err
	}
	return liked, count, tx.Commit(ctx)
}

func (s *Store) ToggleSave(ctx context.Context, postID, userID string) (bool, int, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `DELETE FROM saves WHERE user_id=$1 AND post_id=$2`, userID, postID)
	if err != nil {
		return false, 0, err
	}
	saved := tag.RowsAffected() == 0
	if saved {
		if _, err := tx.Exec(ctx, `INSERT INTO saves(user_id, post_id) VALUES($1,$2)`, userID, postID); err != nil {
			return false, 0, err
		}
		if _, err := tx.Exec(ctx, `UPDATE posts SET save_count=save_count+1 WHERE id=$1`, postID); err != nil {
			return false, 0, err
		}
	} else {
		if _, err := tx.Exec(ctx, `UPDATE posts SET save_count=GREATEST(save_count-1,0) WHERE id=$1`, postID); err != nil {
			return false, 0, err
		}
	}
	var count int
	if err := tx.QueryRow(ctx, `SELECT save_count FROM posts WHERE id=$1`, postID).Scan(&count); err != nil {
		return false, 0, err
	}
	return saved, count, tx.Commit(ctx)
}

func (s *Store) ListComments(ctx context.Context, postID string) ([]model.Comment, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT c.id, c.content, c.created_at, COALESCE(c.parent_id::text, ''),
			COALESCE(parent_user.username, ''), COALESCE(parent_user.display_name, ''),
			u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender, u.home_city,
			u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.created_at
		FROM comments c
		JOIN users u ON u.id=c.user_id
		LEFT JOIN comments parent ON parent.id=c.parent_id
		LEFT JOIN users parent_user ON parent_user.id=parent.user_id
		WHERE c.post_id=$1 ORDER BY c.created_at ASC LIMIT 200`, postID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Comment{}
	for rows.Next() {
		var c model.Comment
		u := model.User{}
		if err := rows.Scan(&c.ID, &c.Content, &c.CreatedAt, &c.ParentID,
			&c.ReplyToUsername, &c.ReplyToDisplayName,
			&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.Gender, &u.HomeCity,
			&u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.CreatedAt); err != nil {
			return nil, err
		}
		c.User = &u
		out = append(out, c)
	}
	return out, rows.Err()
}

var ErrCommentParentNotFound = errors.New("parent comment not found")

func (s *Store) AddComment(ctx context.Context, postID, userID, parentID, content string) (*model.Comment, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var parentUserID string
	var replyUsername, replyDisplayName string
	if parentID != "" {
		if _, err := uuid.Parse(parentID); err != nil {
			return nil, ErrCommentParentNotFound
		}
		if err := tx.QueryRow(ctx, `
			SELECT c.user_id::text, u.username, u.display_name
			FROM comments c JOIN users u ON u.id=c.user_id
			WHERE c.id=$1 AND c.post_id=$2`, parentID, postID).
			Scan(&parentUserID, &replyUsername, &replyDisplayName); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrCommentParentNotFound
			}
			return nil, err
		}
	}

	id := uuid.NewString()
	var parentArg any
	if parentID != "" {
		parentArg = parentID
	}
	if _, err := tx.Exec(ctx, `INSERT INTO comments(id, post_id, user_id, parent_id, content) VALUES($1,$2,$3,$4,$5)`,
		id, postID, userID, parentArg, content); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE posts SET comment_count=comment_count+1 WHERE id=$1`, postID); err != nil {
		return nil, err
	}
	var createdAt time.Time
	if err := tx.QueryRow(ctx, `SELECT created_at FROM comments WHERE id=$1`, id).Scan(&createdAt); err != nil {
		return nil, err
	}
	user, err := s.GetUserByID(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &model.Comment{
		ID: id, Content: content, User: user, ParentID: parentID,
		ReplyToUsername: replyUsername, ReplyToDisplayName: replyDisplayName,
		CreatedAt: createdAt,
	}, nil
}
