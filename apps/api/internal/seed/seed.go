package seed

import (
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/google/uuid"

	"trailog/internal/ai"
	"trailog/internal/auth"
	"trailog/internal/config"
	"trailog/internal/geo"
	"trailog/internal/media"
	"trailog/internal/model"
	"trailog/internal/store"
)

type demoUser struct {
	Email     string
	Username  string
	Name      string
	Bio       string
	City      string
	Watermark string
}

var demoUsers = []demoUser{
	{"traveler@trailog.app", "traveler", "林知夏", "用相机收集城市的黄昏。杭州 / 厦门常驻。", "杭州", "classic"},
	{"chenyu@trailog.app", "chenyu", "陈屿", "古建筑与胶片。走过 62 座城，最喜欢北京的秋天。", "北京", "film"},
	{"suye@trailog.app", "suye", "苏野", "茶馆、街角与慢火车。成都生活样本。", "成都", "badge"},
}

type mediaSeed struct {
	Slug     string
	Filter   string
	Camera   string
	Aperture string
	ISO      string
	Shutter  string
	Focal    string
}

type postSeed struct {
	Username   string
	POIName    string
	Type       string
	Title      string
	Content    string
	Tags       []string
	TravelDate string
	Companion  string
	Media      []mediaSeed
}

var postSeeds = []postSeed{
	{
		Username: "traveler", POIName: "西湖", Type: "photo",
		Title:      "在西湖边，等一场橘色的日落",
		Content:    "下午四点从曲院风荷慢慢走到苏堤，湖面开始起风。太阳落在保俶塔一侧时，整片水面像被谁打翻了一罐橘子汽水。\n\n我最喜欢的机位不在断桥，而是苏堤中段那排长椅——人少，柳枝刚好垂到画面左上角。带一支 35mm 就够了，别急着按快门，等游船划过光带的那一秒。\n\n傍晚的风有点凉，记得带件薄外套。回程从北山街走，路灯亮起来的梧桐很好看。",
		Tags:       []string{"杭州", "西湖", "日落", "Citywalk"},
		TravelDate: "2026-10-18", Companion: "独自",
		Media: []mediaSeed{
			{"xihu-1", "sunset", "Fujifilm X100VI", "f/2.8", "160", "1/500", "35"},
			{"xihu-2", "film", "Fujifilm X100VI", "f/4", "200", "1/250", "35"},
			{"xihu-3", "crisp", "Fujifilm X100VI", "f/5.6", "320", "1/320", "23"},
		},
	},
	{
		Username: "chenyu", POIName: "故宫博物院", Type: "photo",
		Title:      "600 年的红墙，今天只属于我",
		Content:    "早上八点半从午门进，顺着中轴线走到太和殿时，广场上还没有旅行团。红墙把晨光切成一格一格，站在墙边能听见自己的呼吸。\n\n拍红墙最好别正对着拍。侧身，让墙的透视线延伸到画面深处，人只占画面左下角。阴天其实更好，颜色更沉。\n\n逛完中轴线别急着走，东六宫的夹道几乎没人，海棠开的时候像一条粉色的河。",
		Tags:       []string{"北京", "故宫", "红墙", "古建"},
		TravelDate: "2026-09-27", Companion: "朋友",
		Media: []mediaSeed{
			{"gugong-1", "film", "Sony A7C II", "f/2.0", "100", "1/800", "50"},
			{"gugong-2", "fade", "Sony A7C II", "f/2.8", "200", "1/500", "35"},
		},
	},
	{
		Username: "suye", POIName: "人民公园", Type: "photo",
		Title:      "成都的下午，是从一碗茶开始的",
		Content:    "鹤鸣茶社的竹椅一坐下就不想起来。十块钱一碗的盖碗茶，续水的小哥拎着长嘴铜壶在桌子间穿行，阳光从梧桐缝里漏下来。\n\n这里没有“景点感”，只有本地人打牌、掏耳朵、摆龙门阵。想拍人像的话，先笑着打个招呼，大多数叔叔阿姨都很乐意。\n\n喝完茶去旁边的人民公园转一圈，相亲角周日下午最热闹，像一场大型人类观察。",
		Tags:       []string{"成都", "茶馆", "慢生活", "人文"},
		TravelDate: "2026-10-05", Companion: "独自",
		Media: []mediaSeed{
			{"renmin-1", "warm", "Ricoh GR IIIx", "f/2.8", "200", "1/160", "40"},
			{"renmin-2", "original", "Ricoh GR IIIx", "f/4", "400", "1/125", "40"},
		},
	},
	{
		Username: "traveler", POIName: "环岛路", Type: "photo",
		Title:      "沿着海骑了 17 公里，风把烦恼吹没了",
		Content:    "从曾厝垵租了一辆共享单车，沿着环岛路一直骑到椰风寨。左边是海，右边是凤凰木，上坡的时候骂骂咧咧，下坡的时候又觉得一切都值。\n\n下午五点半到音乐广场附近，太阳开始往海平面掉。把车停在木栈道边，坐着看完了整场日落，没有人说话。\n\n建议：带一瓶水、涂好防晒，逆时针骑风更顺。",
		Tags:       []string{"厦门", "骑行", "海边", "日落"},
		TravelDate: "2026-08-16", Companion: "朋友",
		Media: []mediaSeed{
			{"huandao-1", "cool", "iPhone 16 Pro", "f/1.8", "50", "1/2000", "24"},
			{"huandao-2", "sunset", "iPhone 16 Pro", "f/1.8", "50", "1/1600", "24"},
			{"huandao-3", "tealorange", "iPhone 16 Pro", "f/1.8", "64", "1/1200", "48"},
		},
	},
	{
		Username: "chenyu", POIName: "西安城墙", Type: "text",
		Title:      "关于西安城墙骑行，我想说三件小事",
		Content:    "1. 别在正午上墙。城墙上几乎没有遮挡，下午四点以后光线才变得温柔，还能顺便等日落。\n\n2. 租车点在永宁门附近最方便，单人车 45 元/2 小时。一圈 13.7 公里，慢慢骑加拍照刚好两小时。\n\n3. 从朱雀门那段往下看，能看到城墙内外的老城与新城叠在一起，是我心里西安最好的取景框。\n\n最后一句：城墙砖缝里长出来的草，比任何滤镜都好看。",
		Tags:       []string{"西安", "城墙", "骑行", "攻略"},
		TravelDate: "2026-04-12", Companion: "独自",
	},
	{
		Username: "suye", POIName: "武康路", Type: "photo",
		Title:      "梧桐区的周末，适合没有目的地地走",
		Content:    "从武康大楼开始，沿着武康路往北走。老洋房的阳台、晾在窗外的衬衫、转角的咖啡香，构成了上海最松弛的一段路。\n\n不推荐按攻略打卡每一家店，反而建议随便拐进一条支路。我们在湖南路遇到一家只有四个座位的小咖啡馆，老板放了整下午的爵士。\n\n拍照的话，阴天的漫射光最适合拍建筑细节，别开美颜，让墙面的斑驳留下来。",
		Tags:       []string{"上海", "武康路", "Citywalk", "街拍"},
		TravelDate: "2026-09-20", Companion: "情侣",
		Media: []mediaSeed{
			{"wukang-1", "film", "Leica Q3", "f/1.7", "100", "1/250", "28"},
			{"wukang-2", "mono", "Leica Q3", "f/2.8", "200", "1/320", "28"},
		},
	},
	{
		Username: "traveler", POIName: "鼓浪屿", Type: "photo",
		Title:      "鼓浪屿的坡道，拐角处总有琴声",
		Content:    "岛上没有车，行李是拖着走的，反而让时间慢下来。从三丘田码头出来，避开龙头路的人流，往笔山路的方向走。\n\n老别墅的窗框是薄荷绿和奶油黄，三角梅从墙头翻下来。下午四点的光斜斜地打在回廊上，像一张旧明信片。\n\n如果只住一晚，建议选有院子的老宅民宿。晚上九点以后游客散去，能听见海和钢琴。",
		Tags:       []string{"厦门", "鼓浪屿", "海岛", "老别墅"},
		TravelDate: "2026-08-18", Companion: "独自",
		Media: []mediaSeed{
			{"gulangyu-1", "fade", "Fujifilm X-T5", "f/2.0", "200", "1/400", "33"},
			{"gulangyu-2", "film", "Fujifilm X-T5", "f/4", "320", "1/250", "33"},
		},
	},
}

func Run(ctx context.Context, st *store.Store, cfg config.Config, storage media.Storage) error {
	if !cfg.SeedDemo {
		return nil
	}

	if err := seedPOIs(ctx, st); err != nil {
		return fmt.Errorf("seed pois: %w", err)
	}

	users, err := seedUsers(ctx, st)
	if err != nil {
		return fmt.Errorf("seed users: %w", err)
	}

	var postsCount int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM posts`).Scan(&postsCount); err != nil {
		return err
	}
	if postsCount == 0 {
		if err := seedPosts(ctx, st, users); err != nil {
			return fmt.Errorf("seed posts: %w", err)
		}
	}

	if err := seedSocial(ctx, st, users); err != nil {
		return fmt.Errorf("seed social: %w", err)
	}
	if err := seedGuide(ctx, st, users); err != nil {
		return fmt.Errorf("seed guide: %w", err)
	}
	if err := seedRoute(ctx, st, users); err != nil {
		return fmt.Errorf("seed route: %w", err)
	}

	// 外链图片镜像放到后台，避免网络慢时拖住服务启动。
	go mirrorRemoteMedia(ctx, st, storage)

	log.Printf("[seed] 演示数据就绪（账号 traveler@trailog.app / demo1234）")
	return nil
}

// mirrorRemoteMedia 把演示数据里的 picsum.photos 外链下载到本地/对象存储。
// 国内访问 picsum 经常很慢，演示内容会一直转圈；镜像一次后可长期使用，
// 同时顺手生成缩略图。受总超时限制，失败的部分下次启动会继续尝试。
func mirrorRemoteMedia(ctx context.Context, st *store.Store, storage media.Storage) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	var urls []string
	rows, err := st.Pool.Query(ctx, `
		SELECT DISTINCT url FROM post_media WHERE url LIKE 'https://picsum.photos/%'`)
	if err == nil {
		for rows.Next() {
			var u string
			if rows.Scan(&u) == nil {
				urls = append(urls, u)
			}
		}
		rows.Close()
	}

	mirrored := 0
	for _, oldURL := range urls {
		if ctx.Err() != nil {
			break
		}
		newURL, thumbURL, ok := mirrorOne(ctx, oldURL, storage)
		if !ok {
			continue
		}
		if _, err := st.Pool.Exec(ctx, `
			UPDATE post_media SET url=$1, thumb_url=$2 WHERE url=$3`,
			newURL, thumbURL, oldURL); err == nil {
			mirrored++
		}
	}

	var covers []struct{ id, url string }
	rows, err = st.Pool.Query(ctx, `
		SELECT id, cover_url FROM pois WHERE cover_url LIKE 'https://picsum.photos/%'`)
	if err == nil {
		for rows.Next() {
			var id, u string
			if rows.Scan(&id, &u) == nil {
				covers = append(covers, struct{ id, url string }{id, u})
			}
		}
		rows.Close()
	}
	for _, c := range covers {
		if ctx.Err() != nil {
			break
		}
		newURL, _, ok := mirrorOne(ctx, c.url, storage)
		if !ok {
			continue
		}
		if _, err := st.Pool.Exec(ctx, `UPDATE pois SET cover_url=$1 WHERE id=$2`, newURL, c.id); err == nil {
			mirrored++
		}
	}

	if mirrored > 0 {
		log.Printf("[seed] 已将 %d 张外链演示图片镜像到本地存储", mirrored)
	}
}

func mirrorOne(ctx context.Context, srcURL string, storage media.Storage) (string, string, bool) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, srcURL, nil)
	if err != nil {
		return "", "", false
	}
	client := &http.Client{Timeout: 6 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", "", false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", "", false
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 12<<20))
	if err != nil || len(data) == 0 {
		return "", "", false
	}

	key := fmt.Sprintf("seed/%s.jpg", uuid.NewString())
	publicURL, err := storage.Put(ctx, key, data, "image/jpeg")
	if err != nil {
		return "", "", false
	}
	thumbURL := ""
	if thumb, _, _, err := media.Thumbnail(data, media.ThumbMaxEdge, 82); err == nil {
		if u, err := storage.Put(ctx, media.ThumbKey(key), thumb, "image/jpeg"); err == nil {
			thumbURL = u
		}
	}
	return publicURL, thumbURL, true
}

func seedPOIs(ctx context.Context, st *store.Store) error {
	var count int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM pois`).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	for _, p := range poiSeeds {
		cover := fmt.Sprintf("https://picsum.photos/seed/trailog-%s/1200/1500", p.Slug)
		_, err := st.Pool.Exec(ctx, `
			INSERT INTO pois (id, name, city, district, category, lat, lng, description, cover_url,
			                  rating, ticket_price, opening_hours, best_season, tags)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
			uuid.NewString(), p.Name, p.City, p.District, p.Category, p.Lat, p.Lng, p.Description, cover,
			p.Rating, p.TicketPrice, p.OpeningHours, p.BestSeason, p.Tags)
		if err != nil {
			return err
		}
	}
	log.Printf("[seed] 已写入 %d 个景点", len(poiSeeds))
	return nil
}

func seedUsers(ctx context.Context, st *store.Store) (map[string]*model.User, error) {
	result := map[string]*model.User{}
	for _, du := range demoUsers {
		existing, err := st.GetUserByEmail(ctx, du.Email)
		if err != nil {
			return nil, err
		}
		if existing != nil {
			result[du.Username] = existing
			continue
		}
		hash, err := auth.HashPassword("demo1234")
		if err != nil {
			return nil, err
		}
		u := &model.User{
			ID:                uuid.NewString(),
			Email:             du.Email,
			Username:          du.Username,
			PasswordHash:      hash,
			DisplayName:       du.Name,
			Bio:               du.Bio,
			HomeCity:          du.City,
			WatermarkTemplate: du.Watermark,
			WatermarkEnabled:  true,
		}
		if err := st.CreateUser(ctx, u); err != nil {
			return nil, err
		}
		result[du.Username] = u
		log.Printf("[seed] 创建演示用户 %s (%s)", u.Username, du.Email)
	}
	return result, nil
}

func seedPosts(ctx context.Context, st *store.Store, users map[string]*model.User) error {
	type poiRef struct {
		ID   string
		City string
		Lat  float64
		Lng  float64
	}
	poiMap := map[string]poiRef{}
	rows, err := st.Pool.Query(ctx, `SELECT id, name, city, lat, lng FROM pois`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id, name, city string
		var lat, lng float64
		if err := rows.Scan(&id, &name, &city, &lat, &lng); err != nil {
			rows.Close()
			return err
		}
		poiMap[name] = poiRef{ID: id, City: city, Lat: lat, Lng: lng}
	}
	rows.Close()

	for _, ps := range postSeeds {
		user := users[ps.Username]
		if user == nil {
			continue
		}
		poi := poiMap[ps.POIName]
		media := make([]model.Media, 0, len(ps.Media))
		for _, ms := range ps.Media {
			media = append(media, model.Media{
				Kind:  "image",
				URL:   fmt.Sprintf("https://picsum.photos/seed/trailog-%s/1200/1500", ms.Slug),
				Width: 1200, Height: 1500,
				Filter: ms.Filter,
				Exif: map[string]any{
					"camera":      ms.Camera,
					"aperture":    ms.Aperture,
					"iso":         ms.ISO,
					"shutter":     ms.Shutter,
					"focalLength": ms.Focal,
					"dateTaken":   ps.TravelDate + " 17:20:00",
					"width":       1200,
					"height":      1500,
				},
			})
		}
		lat, lng := poi.Lat, poi.Lng
		post, err := st.CreatePost(ctx, store.CreatePostInput{
			UserID:       user.ID,
			Type:         ps.Type,
			Title:        ps.Title,
			Content:      ps.Content,
			City:         poi.City,
			LocationName: ps.POIName,
			Lat:          &lat,
			Lng:          &lng,
			POIID:        poi.ID,
			Metadata: map[string]any{
				"travelDate": ps.TravelDate,
				"companion":  ps.Companion,
				"poiName":    ps.POIName,
			},
			Tags:       ps.Tags,
			Visibility: "public",
			Media:      media,
		})
		if err != nil {
			return err
		}
		log.Printf("[seed] 动态「%s」", post.Title)
	}
	return nil
}

func seedSocial(ctx context.Context, st *store.Store, users map[string]*model.User) error {
	var likesCount int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM likes`).Scan(&likesCount); err != nil {
		return err
	}
	if likesCount == 0 {
		var postIDs []string
		rows, err := st.Pool.Query(ctx, `SELECT id FROM posts ORDER BY created_at ASC`)
		if err != nil {
			return err
		}
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
			postIDs = append(postIDs, id)
		}
		rows.Close()

		for i, pid := range postIDs {
			for name, u := range users {
				// 每位用户随机点赞大部分动态，制造真实的互动密度
				if (i+len(name))%4 == 0 {
					continue
				}
				_, _ = st.Pool.Exec(ctx, `INSERT INTO likes(user_id, post_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, u.ID, pid)
			}
		}
		if len(postIDs) > 0 {
			first := postIDs[0]
			if u := users["chenyu"]; u != nil {
				_, _ = st.Pool.Exec(ctx, `INSERT INTO comments(id, post_id, user_id, content) VALUES($1,$2,$3,$4)`,
					uuid.NewString(), first, u.ID, "这个机位太绝了，请问是几点拍的？")
			}
			if u := users["suye"]; u != nil {
				_, _ = st.Pool.Exec(ctx, `INSERT INTO comments(id, post_id, user_id, content) VALUES($1,$2,$3,$4)`,
					uuid.NewString(), first, u.ID, "苏堤的秋天真的值得，收藏了下次照着走。")
			}
		}
	}

	var followsCount int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM follows`).Scan(&followsCount); err != nil {
		return err
	}
	if followsCount == 0 {
		if traveler := users["traveler"]; traveler != nil {
			for _, name := range []string{"chenyu", "suye"} {
				if u := users[name]; u != nil {
					_, _ = st.Pool.Exec(ctx, `INSERT INTO follows(follower_id, followee_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, traveler.ID, u.ID)
				}
			}
		}
		if chenyu := users["chenyu"]; chenyu != nil {
			if u := users["suye"]; u != nil {
				_, _ = st.Pool.Exec(ctx, `INSERT INTO follows(follower_id, followee_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, chenyu.ID, u.ID)
			}
		}
	}

	_, err := st.Pool.Exec(ctx, `
		UPDATE posts SET
			like_count = (SELECT count(*) FROM likes WHERE likes.post_id = posts.id),
			comment_count = (SELECT count(*) FROM comments WHERE comments.post_id = posts.id),
			save_count = (SELECT count(*) FROM saves WHERE saves.post_id = posts.id)`)
	return err
}

func seedGuide(ctx context.Context, st *store.Store, users map[string]*model.User) error {
	var count int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM guides`).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	traveler := users["traveler"]
	if traveler == nil {
		return nil
	}
	pois, err := st.POIsByCity(ctx, "杭州", 20)
	if err != nil || len(pois) == 0 {
		return err
	}
	req := model.GuideRequest{
		City: "杭州", Days: 3, Budget: 2800,
		Interests: []string{"自然风光", "人文古迹"}, Pace: "balanced", TravelerType: "solo",
	}
	guide := ai.BuildBuiltinGuide(req, pois)
	guide.Title = "杭州 3 日 · 湖山、茶园与一场落日"
	if _, _, err := st.CreateGuideWithPost(ctx, traveler.ID, guide, "public"); err != nil {
		return err
	}
	log.Printf("[seed] 示例 AI 攻略已生成")
	return nil
}

func seedRoute(ctx context.Context, st *store.Store, users map[string]*model.User) error {
	var count int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM route_plans`).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	traveler := users["traveler"]
	if traveler == nil {
		return nil
	}
	rows, err := st.Pool.Query(ctx, `SELECT id, name, lat, lng FROM pois WHERE city='杭州' AND name = ANY($1)`,
		[]string{"西湖", "灵隐寺", "西溪湿地"})
	if err != nil {
		return err
	}
	order := map[string]model.Waypoint{}
	for rows.Next() {
		var id, name string
		var lat, lng float64
		if err := rows.Scan(&id, &name, &lat, &lng); err != nil {
			rows.Close()
			return err
		}
		order[name] = model.Waypoint{Name: name, Lat: lat, Lng: lng, POIID: id}
	}
	rows.Close()
	points := []model.Waypoint{}
	for _, name := range []string{"西湖", "灵隐寺", "西溪湿地"} {
		if wp, ok := order[name]; ok {
			points = append(points, wp)
		}
	}
	if len(points) < 2 {
		return nil
	}
	distance := 0.0
	polyParts := []string{}
	for i, p := range points {
		polyParts = append(polyParts, fmt.Sprintf("%.6f,%.6f", p.Lng, p.Lat))
		if i > 0 {
			distance += geo.Haversine(points[i-1].Lat, points[i-1].Lng, p.Lat, p.Lng)
		}
	}
	plan := model.RoutePlan{
		Title:           "杭州一日 · 湖山之间",
		City:            "杭州",
		Mode:            "driving",
		Waypoints:       points,
		Polyline:        joinStrings(polyParts, ";"),
		DistanceMeters:  int(distance * 1.35),
		DurationSeconds: int(distance * 1.35 / 1000 / 30 * 3600),
		Summary:         "从西湖出发，经灵隐寺的香火，最后在西溪的芦苇荡里收尾。",
	}
	if _, _, err := st.CreateRouteWithPost(ctx, traveler.ID, plan, "public"); err != nil {
		return err
	}
	log.Printf("[seed] 示例路线已生成")
	return nil
}

func joinStrings(parts []string, sep string) string {
	out := ""
	for i, p := range parts {
		if i > 0 {
			out += sep
		}
		out += p
	}
	return out
}
