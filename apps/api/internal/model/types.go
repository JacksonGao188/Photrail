package model

import "time"

type User struct {
	ID           string `json:"id"`
	Email        string `json:"email,omitempty"`
	Username     string `json:"username"`
	PasswordHash string `json:"-"`
	DisplayName  string `json:"displayName"`
	AvatarURL    string `json:"avatarUrl"`
	Bio          string `json:"bio"`
	// Gender 数据库与接口统一存 male（男）/ female（女）/ 空字符串（未设置）；
	// 接口入参只接受这三种取值，展示层由 packages/shared 的 genderLabel() 映射为男/女。
	Gender            string `json:"gender"`
	HomeCity          string `json:"homeCity"`
	WatermarkTemplate string `json:"watermarkTemplate"`
	WatermarkEnabled  bool   `json:"watermarkEnabled"`
	// CameraBrand 是相机品牌水印的机器值（canon / nikon / sony / fujifilm / leica / dji），
	// 空字符串表示「无品牌」（默认值）：渲染层不叠加任何品牌角标，输出与旧版本完全一致。
	// 品牌标识由前端用自绘 SVG 简标绘制，不使用任何第三方商标图片资源。
	CameraBrand string `json:"cameraBrand"`
	// CameraBrandMark 是品牌位的显示样式（logo / logo-text / text）：logo 只画品牌图标，
	// logo-text 是图标 + 品牌名，text 是纯文字。空字符串视为默认值 logo。
	CameraBrandMark   string    `json:"cameraBrandMark"`
	FollowListsPublic bool      `json:"followListsPublic"`
	FootprintsPublic  bool      `json:"footprintsPublic"`
	CreatedAt         time.Time `json:"createdAt"`
	Counts            *Counts   `json:"counts,omitempty"`
	IsFollowing       bool      `json:"isFollowing,omitempty"`
}

type Counts struct {
	Posts         int `json:"posts"`
	Followers     int `json:"followers"`
	Following     int `json:"following"`
	LikesReceived int `json:"likesReceived"`
	Guides        int `json:"guides"`
	Footprints    int `json:"footprints"`
}

// Footprint 是足迹地图上的一个光点。只保留地图与时间线需要的字段，
// 点开光点后再按 id 拉取完整动态，避免一次返回几百篇动态的全部媒体与正文。
type Footprint struct {
	ID           string         `json:"id"`
	Type         string         `json:"type"`
	Title        string         `json:"title"`
	City         string         `json:"city"`
	LocationName string         `json:"locationName"`
	Lat          float64        `json:"lat"`
	Lng          float64        `json:"lng"`
	Visibility   string         `json:"visibility"`
	CoverURL     string         `json:"coverUrl"`
	MediaKind    string         `json:"mediaKind"`
	LikeCount    int            `json:"likeCount"`
	CommentCount int            `json:"commentCount"`
	Metadata     map[string]any `json:"metadata"`
	CreatedAt    time.Time      `json:"createdAt"`
}

type FootprintStats struct {
	Posts   int        `json:"posts"`
	Cities  int        `json:"cities"`
	Places  int        `json:"places"`
	FirstAt *time.Time `json:"firstAt"`
	LastAt  *time.Time `json:"lastAt"`
}

type POI struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Country      string   `json:"country"`
	Province     string   `json:"province"`
	City         string   `json:"city"`
	District     string   `json:"district"`
	Category     string   `json:"category"`
	Lat          float64  `json:"lat"`
	Lng          float64  `json:"lng"`
	Description  string   `json:"description"`
	CoverURL     string   `json:"coverUrl"`
	Rating       float64  `json:"rating"`
	TicketPrice  string   `json:"ticketPrice"`
	OpeningHours string   `json:"openingHours"`
	BestSeason   string   `json:"bestSeason"`
	Tags         []string `json:"tags"`
	PhotoCount   int      `json:"photoCount,omitempty"`
}

type Media struct {
	ID           string         `json:"id"`
	Kind         string         `json:"kind"`
	URL          string         `json:"url"`
	ThumbURL     string         `json:"thumbUrl"`
	OriginalURL  string         `json:"originalUrl"`
	LiveVideoURL string         `json:"liveVideoUrl,omitempty"`
	Width        int            `json:"width"`
	Height       int            `json:"height"`
	DurationSec  float64        `json:"durationSec"`
	Filter       string         `json:"filter"`
	Exif         map[string]any `json:"exif"`
	SortOrder    int            `json:"sortOrder"`
}

type Post struct {
	ID           string         `json:"id"`
	Type         string         `json:"type"`
	Title        string         `json:"title"`
	Content      string         `json:"content"`
	City         string         `json:"city"`
	LocationName string         `json:"locationName"`
	Lat          *float64       `json:"lat"`
	Lng          *float64       `json:"lng"`
	POI          *POI           `json:"poi"`
	User         *User          `json:"user"`
	Media        []Media        `json:"media"`
	Metadata     map[string]any `json:"metadata"`
	Tags         []string       `json:"tags"`
	Visibility   string         `json:"visibility"`
	LikeCount    int            `json:"likeCount"`
	CommentCount int            `json:"commentCount"`
	SaveCount    int            `json:"saveCount"`
	Liked        bool           `json:"liked"`
	Saved        bool           `json:"saved"`
	CreatedAt    time.Time      `json:"createdAt"`
}

// SnapshotAuthor 是转发动态时随消息保存的作者摘要，避免依赖原动态是否仍然可见。
type SnapshotAuthor struct {
	ID          string `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	AvatarURL   string `json:"avatarUrl"`
	// Gender 与 User.Gender 一致：male（男）/ female（女）/ 空字符串（未设置），
	// 聊天卡片的水印据此展示性别，未设置时水印跳过性别而不报错。
	Gender            string `json:"gender"`
	WatermarkTemplate string `json:"watermarkTemplate"`
	WatermarkEnabled  bool   `json:"watermarkEnabled"`
	// CameraBrand 与 User.CameraBrand 一致：空字符串（无品牌）/ canon / nikon / sony / fujifilm / leica / dji。
	CameraBrand string `json:"cameraBrand"`
	// CameraBrandMark 与 User.CameraBrandMark 一致：品牌位显示样式 logo / logo-text / text。
	CameraBrandMark string `json:"cameraBrandMark"`
}

// PostSnapshot 是聊天框里展示的动态卡片。支持照片、视频、随笔、AI 攻略/路线
// 等所有动态类型，通过 guideId / routeId 指向对应的作品详情页。
// Media / Metadata / CreatedAt 用于让聊天缩略图复用首页完全相同的渲染逻辑。
type PostSnapshot struct {
	ID        string          `json:"id"`
	Type      string          `json:"type"`
	Title     string          `json:"title"`
	Content   string          `json:"content"`
	City      string          `json:"city"`
	CoverURL  string          `json:"coverUrl"`
	MediaKind string          `json:"mediaKind,omitempty"`
	GuideID   string          `json:"guideId,omitempty"`
	RouteID   string          `json:"routeId,omitempty"`
	Author    *SnapshotAuthor `json:"author,omitempty"`
	Media     []Media         `json:"media,omitempty"`
	Metadata  map[string]any  `json:"metadata,omitempty"`
	CreatedAt time.Time       `json:"createdAt"`
}

type Message struct {
	ID             string         `json:"id"`
	ConversationID string         `json:"conversationId"`
	SenderID       string         `json:"senderId"`
	Kind           string         `json:"kind"`
	Body           string         `json:"body"`
	Post           *PostSnapshot  `json:"post,omitempty"`
	Metadata       map[string]any `json:"metadata,omitempty"`
	User           *User          `json:"user,omitempty"`
	CreatedAt      time.Time      `json:"createdAt"`
}

type Conversation struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	Title       string    `json:"title,omitempty"`
	Members     []User    `json:"members"`
	OtherUser   *User     `json:"otherUser,omitempty"`
	LastMessage *Message  `json:"lastMessage,omitempty"`
	Unread      int       `json:"unread"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type Comment struct {
	ID                 string    `json:"id"`
	Content            string    `json:"content"`
	User               *User     `json:"user"`
	ParentID           string    `json:"parentId,omitempty"`
	ReplyToUsername    string    `json:"replyToUsername,omitempty"`
	ReplyToDisplayName string    `json:"replyToDisplayName,omitempty"`
	CreatedAt          time.Time `json:"createdAt"`
}

type GuideItem struct {
	Time        string  `json:"time"`
	Title       string  `json:"title"`
	POIName     string  `json:"poiName"`
	Lat         float64 `json:"lat,omitempty"`
	Lng         float64 `json:"lng,omitempty"`
	Description string  `json:"description"`
	Cost        string  `json:"cost"`
	Tips        string  `json:"tips"`
	Category    string  `json:"category"`
}

type GuideDay struct {
	Day   int         `json:"day"`
	Theme string      `json:"theme"`
	Items []GuideItem `json:"items"`
}

type BudgetItem struct {
	Label  string  `json:"label"`
	Amount float64 `json:"amount"`
	Note   string  `json:"note"`
}

type GuideContent struct {
	Summary         string       `json:"summary"`
	Highlights      []string     `json:"highlights"`
	Days            []GuideDay   `json:"days"`
	BudgetBreakdown []BudgetItem `json:"budgetBreakdown"`
	Packing         []string     `json:"packing"`
	Tips            []string     `json:"tips"`
}

type GuideRequest struct {
	City         string   `json:"city"`
	Days         int      `json:"days"`
	Budget       float64  `json:"budget"`
	Interests    []string `json:"interests"`
	Pace         string   `json:"pace"`
	TravelerType string   `json:"travelerType"`
	ExtraNotes   string   `json:"extraNotes"`
}

type Guide struct {
	ID          string       `json:"id,omitempty"`
	PostID      string       `json:"postId,omitempty"`
	Title       string       `json:"title"`
	City        string       `json:"city"`
	Days        int          `json:"days"`
	Budget      float64      `json:"budget"`
	Interests   []string     `json:"interests"`
	Content     GuideContent `json:"content"`
	GeneratedBy string       `json:"generatedBy"`
	CreatedAt   time.Time    `json:"createdAt,omitempty"`
	User        *User        `json:"user,omitempty"`
	Post        *Post        `json:"post,omitempty"`
}

type Waypoint struct {
	Name    string  `json:"name"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
	POIID   string  `json:"poiId,omitempty"`
	Address string  `json:"address,omitempty"`
}

type RouteSuggestion struct {
	ID          string   `json:"id"`
	Label       string   `json:"label"`
	Description string   `json:"description"`
	Tradeoff    string   `json:"tradeoff,omitempty"`
	Mode        string   `json:"mode,omitempty"`
	Preferences []string `json:"preferences,omitempty"`
}

type RouteSegment struct {
	From            string `json:"from"`
	To              string `json:"to"`
	Mode            string `json:"mode"`
	DistanceMeters  int    `json:"distanceMeters"`
	DurationSeconds int    `json:"durationSeconds"`
	Note            string `json:"note,omitempty"`
}

type RouteAIPlan struct {
	Title         string            `json:"title"`
	Summary       string            `json:"summary"`
	Strategy      string            `json:"strategy"`
	Order         []string          `json:"order"`
	SuggestedMode string            `json:"suggestedMode"`
	Suggestions   []RouteSuggestion `json:"suggestions"`
	Tips          []string          `json:"tips"`
	GeneratedBy   string            `json:"generatedBy,omitempty"`
}

type RouteAIRequest struct {
	City        string     `json:"city"`
	Mode        string     `json:"mode"`
	Waypoints   []Waypoint `json:"waypoints"`
	Preferences []string   `json:"preferences"`
	Budget      float64    `json:"budget"`
	Note        string     `json:"note"`
}

type RoutePlan struct {
	ID              string            `json:"id,omitempty"`
	PostID          string            `json:"postId,omitempty"`
	Title           string            `json:"title"`
	City            string            `json:"city"`
	Mode            string            `json:"mode"`
	AIMode          bool              `json:"aiMode,omitempty"`
	Waypoints       []Waypoint        `json:"waypoints"`
	Polyline        string            `json:"polyline"`
	DistanceMeters  int               `json:"distanceMeters"`
	DurationSeconds int               `json:"durationSeconds"`
	Summary         string            `json:"summary"`
	SuggestedMode   string            `json:"suggestedMode,omitempty"`
	Strategy        string            `json:"strategy,omitempty"`
	Suggestions     []RouteSuggestion `json:"suggestions,omitempty"`
	Segments        []RouteSegment    `json:"segments,omitempty"`
	Tips            []string          `json:"tips,omitempty"`
	GeneratedBy     string            `json:"generatedBy,omitempty"`
	CreatedAt       time.Time         `json:"createdAt,omitempty"`
	User            *User             `json:"user,omitempty"`
}

type CitySummary struct {
	Name      string `json:"name"`
	POICount  int    `json:"poiCount"`
	PostCount int    `json:"postCount"`
	CoverURL  string `json:"coverUrl"`
}

// RegionCountry / RegionProvince / RegionCity 组成景点选择器的地理树，
// 层级固定为 国家 → 省/州 → 城市 → 景点。
type RegionCountry struct {
	Name      string           `json:"name"`
	POICount  int              `json:"poiCount"`
	Provinces []RegionProvince `json:"provinces"`
}

type RegionProvince struct {
	Name     string       `json:"name"`
	POICount int          `json:"poiCount"`
	Cities   []RegionCity `json:"cities"`
}

type RegionCity struct {
	Name     string `json:"name"`
	POICount int    `json:"poiCount"`
}
