package server

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"photrail/internal/model"
	"photrail/internal/store"
)

func (s *Server) listPosts(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	q := store.ListPostsQuery{
		ViewerID: viewerUUID(c),
		Type:     c.Query("type"),
		City:     c.Query("city"),
		POIID:    c.Query("poiId"),
		Username: c.Query("username"),
		Query:    strings.TrimSpace(c.Query("q")),
		Cursor:   c.Query("cursor"),
		Limit:    limit,
	}
	switch c.Query("feed") {
	case "following":
		if currentUserID(c) == "" {
			fail(c, http.StatusUnauthorized, "unauthorized", "登录后查看关注动态")
			return
		}
		q.Following = true
	case "saved":
		if currentUserID(c) == "" {
			fail(c, http.StatusUnauthorized, "unauthorized", "登录后查看收藏")
			return
		}
		q.SavedOnly = true
	}
	if q.Type != "" && !containsString([]string{"photo", "video", "text", "guide"}, q.Type) {
		fail(c, http.StatusBadRequest, "bad_request", "不支持的动态类型")
		return
	}
	posts, next, err := s.store.ListPosts(c.Request.Context(), q)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取动态失败")
		return
	}
	// 没有下一页时必须返回 null，否则前端会把空字符串当成有效游标
	var nextCursor any
	if next != "" {
		nextCursor = next
	}
	ok(c, gin.H{"items": posts, "nextCursor": nextCursor})
}

type mediaInput struct {
	Kind         string         `json:"kind"`
	URL          string         `json:"url"`
	ThumbURL     string         `json:"thumbUrl"`
	OriginalURL  string         `json:"originalUrl"`
	LiveVideoURL string         `json:"liveVideoUrl"`
	Width        int            `json:"width"`
	Height       int            `json:"height"`
	DurationSec  float64        `json:"durationSec"`
	Filter       string         `json:"filter"`
	Exif         map[string]any `json:"exif"`
}

type createPostRequest struct {
	Type         string         `json:"type"`
	Title        string         `json:"title"`
	Content      string         `json:"content"`
	City         string         `json:"city"`
	LocationName string         `json:"locationName"`
	Lat          *float64       `json:"lat"`
	Lng          *float64       `json:"lng"`
	POIID        string         `json:"poiId"`
	Metadata     map[string]any `json:"metadata"`
	Tags         []string       `json:"tags"`
	Visibility   string         `json:"visibility"`
	Media        []mediaInput   `json:"media"`
}

func (s *Server) createPost(c *gin.Context) {
	var req createPostRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "发布内容格式有误")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	req.Content = strings.TrimSpace(req.Content)
	req.POIID = strings.TrimSpace(req.POIID)

	if !containsString([]string{"photo", "video", "text"}, req.Type) {
		fail(c, http.StatusBadRequest, "bad_request", "动态类型无效")
		return
	}
	if len([]rune(req.Title)) > 80 || len([]rune(req.Content)) > 3000 {
		fail(c, http.StatusBadRequest, "bad_request", "标题或正文超出长度限制")
		return
	}
	if len(req.Media) > 9 {
		fail(c, http.StatusBadRequest, "bad_request", "一次最多上传 9 个媒体文件")
		return
	}
	if req.Type != "text" && len(req.Media) == 0 {
		fail(c, http.StatusBadRequest, "bad_request", "请先上传照片或视频")
		return
	}
	if req.Type == "text" && req.Content == "" {
		fail(c, http.StatusBadRequest, "bad_request", "写点什么再发布吧")
		return
	}
	for _, m := range req.Media {
		u, err := url.Parse(m.URL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
			fail(c, http.StatusBadRequest, "bad_request", "媒体地址无效")
			return
		}
	}

	req.Visibility = strings.TrimSpace(req.Visibility)
	if req.Visibility == "" {
		req.Visibility = "public"
	}
	if req.Visibility != "public" && req.Visibility != "private" {
		fail(c, http.StatusBadRequest, "bad_request", "可见性设置无效")
		return
	}

	if req.POIID != "" {
		poi, err := s.store.GetPOI(c.Request.Context(), req.POIID)
		if err != nil || poi == nil {
			fail(c, http.StatusBadRequest, "bad_request", "关联的景点不存在")
			return
		}
		if req.City == "" {
			req.City = poi.City
		}
		if req.LocationName == "" {
			req.LocationName = poi.Name
		}
		if req.Lat == nil {
			lat := poi.Lat
			req.Lat = &lat
		}
		if req.Lng == nil {
			lng := poi.Lng
			req.Lng = &lng
		}
	}
	if req.Metadata == nil {
		req.Metadata = map[string]any{}
	}

	media := make([]model.Media, 0, len(req.Media))
	for _, m := range req.Media {
		kind := m.Kind
		if kind == "" {
			kind = "image"
		}
		if kind != "image" && kind != "video" {
			fail(c, http.StatusBadRequest, "bad_request", "媒体类型无效")
			return
		}
		exif := m.Exif
		if exif == nil {
			exif = map[string]any{}
		}
		filterID := m.Filter
		if filterID == "" {
			filterID = "original"
		}
		media = append(media, model.Media{
			Kind: kind, URL: m.URL, ThumbURL: m.ThumbURL, OriginalURL: m.OriginalURL, LiveVideoURL: m.LiveVideoURL,
			Width: m.Width, Height: m.Height, DurationSec: m.DurationSec,
			Filter: filterID, Exif: exif,
		})
	}

	post, err := s.store.CreatePost(c.Request.Context(), store.CreatePostInput{
		UserID:       currentUserID(c),
		Type:         req.Type,
		Title:        req.Title,
		Content:      req.Content,
		City:         strings.TrimSpace(req.City),
		LocationName: strings.TrimSpace(req.LocationName),
		Lat:          req.Lat,
		Lng:          req.Lng,
		POIID:        req.POIID,
		Metadata:     req.Metadata,
		Tags:         trimAll(req.Tags),
		Visibility:   req.Visibility,
		Media:        media,
	})
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "发布失败，请稍后重试")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"post": post})
}

func (s *Server) getPost(c *gin.Context) {
	post, err := s.store.GetPost(c.Request.Context(), c.Param("id"), viewerUUID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取动态失败")
		return
	}
	if post == nil {
		fail(c, http.StatusNotFound, "not_found", "动态不存在")
		return
	}
	if post.Visibility == "private" && post.User.ID != currentUserID(c) {
		fail(c, http.StatusNotFound, "not_found", "动态不存在")
		return
	}
	if post.User != nil {
		if counts, err := s.store.UserCounts(c.Request.Context(), post.User.ID); err == nil {
			post.User.Counts = counts
		}
	}
	ok(c, gin.H{"post": post})
}

type updatePostRequest struct {
	Title        string   `json:"title"`
	Content      string   `json:"content"`
	City         string   `json:"city"`
	LocationName string   `json:"locationName"`
	Tags         []string `json:"tags"`
	Visibility   string   `json:"visibility"`
}

func (s *Server) updatePost(c *gin.Context) {
	userID := currentUserID(c)
	post, err := s.store.GetPost(c.Request.Context(), c.Param("id"), userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取动态失败")
		return
	}
	if post == nil || post.User == nil || post.User.ID != userID {
		fail(c, http.StatusNotFound, "not_found", "动态不存在或无权编辑")
		return
	}

	var req updatePostRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "编辑内容格式有误")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	req.Content = strings.TrimSpace(req.Content)
	req.City = strings.TrimSpace(req.City)
	req.LocationName = strings.TrimSpace(req.LocationName)
	if len([]rune(req.Title)) > 80 || len([]rune(req.Content)) > 3000 {
		fail(c, http.StatusBadRequest, "bad_request", "标题或正文超出长度限制")
		return
	}
	if req.Title == "" && req.Content == "" {
		fail(c, http.StatusBadRequest, "bad_request", "标题和正文至少保留一项")
		return
	}
	if post.Type == "text" && req.Content == "" {
		fail(c, http.StatusBadRequest, "bad_request", "随笔不能删空正文")
		return
	}
	if post.Type == "guide" && req.Title == "" {
		fail(c, http.StatusBadRequest, "bad_request", "AI 作品需要保留标题")
		return
	}

	req.Visibility = strings.TrimSpace(req.Visibility)
	if req.Visibility == "" {
		req.Visibility = post.Visibility
	}
	if req.Visibility != "public" && req.Visibility != "private" {
		fail(c, http.StatusBadRequest, "bad_request", "可见性设置无效")
		return
	}

	tags := trimAll(req.Tags)
	if len(tags) > 8 {
		fail(c, http.StatusBadRequest, "bad_request", "标签最多 8 个")
		return
	}
	for _, tag := range tags {
		if len([]rune(tag)) > 24 {
			fail(c, http.StatusBadRequest, "bad_request", "单个标签最多 24 个字符")
			return
		}
	}

	updated, err := s.store.UpdatePost(c.Request.Context(), post.ID, userID, store.UpdatePostInput{
		Title:        req.Title,
		Content:      req.Content,
		City:         req.City,
		LocationName: req.LocationName,
		Tags:         tags,
		Visibility:   req.Visibility,
	})
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "保存失败，请稍后重试")
		return
	}
	if updated == nil {
		fail(c, http.StatusNotFound, "not_found", "动态不存在或无权编辑")
		return
	}
	ok(c, gin.H{"post": updated})
}

func (s *Server) deletePost(c *gin.Context) {
	deleted, err := s.store.DeletePost(c.Request.Context(), c.Param("id"), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "删除失败")
		return
	}
	if !deleted {
		fail(c, http.StatusNotFound, "not_found", "动态不存在或无权删除")
		return
	}
	ok(c, gin.H{"deleted": true})
}

func (s *Server) toggleLike(c *gin.Context) {
	liked, count, err := s.store.ToggleLike(c.Request.Context(), c.Param("id"), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "操作失败")
		return
	}
	ok(c, gin.H{"liked": liked, "likeCount": count})
}

func (s *Server) toggleSave(c *gin.Context) {
	saved, count, err := s.store.ToggleSave(c.Request.Context(), c.Param("id"), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "操作失败")
		return
	}
	ok(c, gin.H{"saved": saved, "saveCount": count})
}

func (s *Server) listComments(c *gin.Context) {
	comments, err := s.store.ListComments(c.Request.Context(), c.Param("id"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取评论失败")
		return
	}
	for _, cm := range comments {
		cm.User = publicUser(cm.User)
	}
	ok(c, gin.H{"items": comments})
}

type commentRequest struct {
	Content  string `json:"content"`
	ParentID string `json:"parentId"`
}

func (s *Server) addComment(c *gin.Context) {
	var req commentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "评论格式有误")
		return
	}
	content := strings.TrimSpace(req.Content)
	if content == "" || len([]rune(content)) > 500 {
		fail(c, http.StatusBadRequest, "bad_request", "评论需为 1-500 个字符")
		return
	}
	parentID := strings.TrimSpace(req.ParentID)
	comment, err := s.store.AddComment(c.Request.Context(), c.Param("id"), currentUserID(c), parentID, content)
	if errors.Is(err, store.ErrCommentParentNotFound) {
		fail(c, http.StatusBadRequest, "bad_request", "回复的评论不存在")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "评论失败")
		return
	}
	comment.User = publicUser(comment.User)
	c.JSON(http.StatusCreated, gin.H{"comment": comment})
}
