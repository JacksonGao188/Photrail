# 行迹 Trailog

> 把走过的路，变成地图上的光。

一个以 **AI 旅行攻略 + 路线规划 + 影像社交** 为核心的 Web 平台：用 AI 生成可执行的行程，在地图上串起景点，把照片、视频与图文变成可分享的旅行手记。

Monorepo 结构，前端 React，后端 Go，数据落在 PostgreSQL + Redis，地图默认接入高德地图（无 Key 时自动降级为离线示意地图）。

---

## 功能

### AI 攻略
- 输入城市、天数、预算、兴趣、节奏、同行类型与补充要求，生成逐日行程
- 输出包含主题、时间轴、交通建议、花费、贴士、预算拆分与行李清单
- 一键保存为公开攻略，同时生成一条可互动的攻略动态
- 配置 `AI_API_KEY` 时调用在线模型（Claude / DeepSeek 等兼容服务）；未配置时使用内置离线中文攻略引擎，功能完整可演示
- 相同请求参数走 Redis 缓存，30 分钟内秒回

### AI 路线规划
- 按城市挑选 2–12 个景点，可手动排序，也可以交给 AI 调整顺序
- 8 种交通方式：步行 / 骑自行车 / 摩托车 / 打车 / 自驾 / 公交 / 坐船 / 坐飞机，各有独立图标与测算模型；也可以选择「让 AI 决策」，由 AI 按站点间距和偏好自动选定主要交通方式
- AI 结合用户勾选的偏好（省钱、省时间、少走路、拍照出片、亲子、慢游）、预算与备注，重新排序并给出 3–4 个有取舍的备选方案；「AI 决策」会按距离选择步行、骑行、公交、打车或自驾；模型不可用时自动回退到规则引擎
- 配置 `AMAP_WEB_KEY` 时调用高德 Web 服务（驾车、步行、骑行真实路径）；公交、坐船、飞机等无道路方式使用本地距离模型兜底
- 路线按段展示距离、耗时与交通方式；地图上点击任意编号坐标可查看详情、复制地址，或一键跳转高德导航、扫码发送到手机高德
- 可保存为路线手账并生成动态，AI 策略、建议、分段与贴士一并持久化

### 影像社交
- 照片、视频、图文三种发布形态；多图最多 9 张
- Instagram 风格滤镜：10 种预设，上传前实时预览，导出时用 Canvas 烘焙进成片
- **原图与 EXIF 同时留存**：滤镜成片用于展示，原始文件单独保存，服务端解析相机、镜头、光圈、快门、ISO、焦距、拍摄时间与 GPS
- 视频发布带封面与时长
- 点赞、收藏、评论、关注、个人主页、搜索、城市与景点聚合

### 个人空间与水印
- 5 套系统水印模版：旅行手记 / 极简署名 / 胶片边框 / 城市徽章 / 不添加水印
- 在设置页实时预览并一键切换，对外展示时按用户选择渲染
- 水印只影响展示层，服务端始终保留未加水印的原图与 EXIF
- 可单独开关水印

### 地图与发现
- 探索页按城市浏览景点，景点详情聚合相关旅记与地图
- 高德 JS API 渲染标记与路线；无 Key 或加载失败时回退到编号点位示意图，页面不中断
- 深色模式下高德地图自动切换为暗色底图，离线示意图同步换色

### 界面与主题
- Instagram Web 风格：左侧导航、故事圈、单列帖子流、三列方形影像网格与细边框卡片
- 白底黑字浅色主题 + 粉色（`#D02F66`）强调色，不使用主题渐变
- 侧栏月亮/太阳按钮一键切换暗夜模式，选择写入 `localStorage`（`trailog.theme`）
- 未手动选择时跟随系统 `prefers-color-scheme`；首屏在绘制前应用主题，避免闪烁

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 18 · Vite 6 · TypeScript（strict）· React Router 6 · TanStack Query 5 · Tailwind CSS 4 · lucide-react |
| 地图 | 高德地图 JS API（`@amap/amap-jsapi-loader`） |
| 后端 | Go 1.24+ · Gin · pgx/v5 · go-redis/v9 · JWT · bcrypt · goexif |
| AI | Anthropic 官方 Go SDK；支持 Claude 与兼容 Anthropic Messages 协议的服务（当前可接 DeepSeek），内置离线引擎兜底 |
| 存储 | PostgreSQL 16 · Redis 7 · 本地磁盘（默认）/ MinIO S3（可选） |
| 工程 | pnpm workspaces · 内嵌 SQL 迁移 · Docker Compose |

### 目录结构

```
.
├── apps
│   ├── web                 # React 前端
│   │   ├── public
│   │   └── src
│   │       ├── components  # Layout / PhotoEditor / MapView / PostCard / Watermark ...
│   │       ├── pages       # 首页 / 探索 / 发布 / AI 攻略 / 路线 / 详情 / 个人空间 / 设置
│   │       ├── lib         # API client、工具函数
│   │       └── auth        # 登录态 Context
│   └── api                 # Go API
│       ├── cmd/server
│       └── internal
│           ├── ai          # Claude 调用 + 离线攻略引擎
│           ├── config      # 环境变量与 .env 加载
│           ├── media       # EXIF 解析、本地 / S3 存储
│           ├── model       # 领域模型
│           ├── planner     # 高德 / 本地路线规划
│           ├── server      # Gin 路由与 handler
│           └── store       # PostgreSQL 数据访问与迁移
├── packages/shared         # 前后端共享 TypeScript 契约（类型、滤镜、水印、城市）
├── scripts                 # bootstrap / dev / infra / seed / Go 工具链
├── docker-compose.yml
└── .env.example
```

---

## 快速开始

前置：Docker Desktop、Node 20+、pnpm（corepack 可自动安装）。Go 未安装时脚本会自动下载官方工具链到 `~/.local/go`，不需要 sudo。

```bash
# 一次完成：Go 工具链 → pnpm → .env → PostgreSQL/Redis → 依赖 → 构建
./scripts/bootstrap.sh

# 启动 API (:8080) 与前端 (:5173)
pnpm dev
```

打开 <http://localhost:5173>。

演示账号：

```
邮箱：traveler@trailog.app
密码：demo1234
```

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 同时启动 Go API 与 Vite（Ctrl+C 一起退出） |
| `pnpm dev:web` / `pnpm dev:api` | 单独启动 |
| `pnpm build` | 构建前端与 Go 二进制（`bin/trailog-api`） |
| `pnpm typecheck` | 前端类型检查 |
| `pnpm infra:up` / `infra:down` | 启停 Docker 基础设施 |
| `pnpm infra:reset` | 清空数据卷并重建 |
| `pnpm db:seed` | 以幂等方式写入演示数据 |
| `pnpm logs` | 查看基础设施日志 |

### 端口

| 服务 | 端口 | 说明 |
| --- | --- | --- |
| Web | 5173 | Vite 开发服务器，`/api`、`/uploads` 代理到 8080 |
| API | 8080 | `http://localhost:8080/api/health` |
| PostgreSQL | 5433 | 映射自容器 5432，避免与本机数据库冲突 |
| Redis | 6380 | 映射自容器 6379 |
| MinIO（可选） | 9000 / 9001 | `docker compose --profile s3 up -d` |

---

## 配置

所有配置集中在根目录 `.env`（由 `.env.example` 复制而来），Go 与 Vite 都会读取。

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://trailog:trailog_dev@localhost:5433/trailog?sslmode=disable` | PostgreSQL |
| `REDIS_URL` | `redis://localhost:6380/0` | 缓存与限流；不可用时自动降级为 no-op |
| `JWT_SECRET` | 本地演示值 | 生产必须替换 |
| `STORAGE_DRIVER` | `local` | `local` 磁盘或 `s3` MinIO |
| `PUBLIC_API_URL` | `http://localhost:8080` | 生成媒体绝对地址 |
| `AI_API_KEY` | 空 | 填写后启用在线模型生成攻略 |
| `AI_MODEL` | `claude-opus-5-5` | 模型 ID（DeepSeek 填 `deepseek-flash`） |
| `AI_BASE_URL` | 空（Claude 官方） | 兼容 Anthropic Messages 协议的接口地址，如 `https://api.deepseek.com/anthropic` |
| `VITE_API_URL` | `http://localhost:8080/api` | 前端接口地址 |
| `VITE_AMAP_KEY` / `VITE_AMAP_SECURITY_CODE` | 空 | 高德 JS API Key 与安全密钥 |
| `AMAP_WEB_KEY` | 空 | 服务端路线规划 Key |
| `SEED_DEMO` | `true` | 启动时写入演示数据 |

### 三个可选 Key 的降级行为

| Key | 缺失时 |
| --- | --- |
| `AI_API_KEY` | 使用内置离线中文攻略引擎，同样产出结构化逐日行程 |
| `VITE_AMAP_KEY` | 地图组件渲染离线编号示意地图，点位与路线仍可见 |
| `AMAP_WEB_KEY` | 路线规划使用 haversine 距离 + 最近邻 + 2-opt 优化 |

因此**不配置任何 Key 也能完整跑通全部功能**。

> DeepSeek 的模型列表接口返回的 ID 为 `deepseek-flash`，显示名为 DeepSeek-V4.1-Flash；直接填入 `AI_MODEL` 即可，无需改代码。旧变量名 `ANTHROPIC_*` 仍兼容，但 `AI_*` 优先。

---

## API 概览

所有接口以 `/api` 开头；除标注外均无需登录。鉴权使用 `Authorization: Bearer <JWT>`。

| 方法 | 路径 | 说明 | 鉴权 |
| --- | --- | --- | --- |
| GET | `/health` | 健康检查（DB / Redis / 存储 / AI 模式） | |
| POST | `/auth/register` · `/auth/login` | 注册 / 登录 | |
| GET | `/auth/me` | 当前用户 | ✓ |
| GET | `/users/:username` | 用户主页与统计 | |
| PATCH | `/users/me` | 更新资料、水印模版与开关 | ✓ |
| POST | `/users/:username/follow` | 关注 / 取关 | ✓ |
| GET | `/me/stats` | 我的统计与去过的城市 | ✓ |
| GET | `/cities` · `/pois` · `/pois/:id` · `/search` | 城市、景点与搜索 | |
| GET/POST | `/posts` | 动态列表 / 发布 | 发布需登录 |
| GET/DELETE | `/posts/:id` | 详情 / 删除 | 删除需登录且为作者 |
| POST | `/posts/:id/like` · `/save` | 点赞 / 收藏（幂等切换） | ✓ |
| GET/POST | `/posts/:id/comments` | 评论列表 / 发表 | 发表需登录 |
| POST | `/uploads` | 上传图片或视频，返回 URL 与 EXIF | ✓ |
| POST | `/ai/guide` | 生成攻略 | ✓ |
| GET/POST | `/guides` · `/guides/:id` | 攻略列表 / 保存 / 详情 | 保存需登录 |
| POST | `/ai/route` | 规划路线 | ✓ |
| GET/POST | `/routes` · `/routes/:id` | 路线列表 / 保存 / 详情 | 保存需登录 |

上传接口为 `multipart/form-data`：`file`（展示文件）、`original`（可选原图，用于解析 EXIF）、`kind=image|video`、`filter`、`durationSec`。

---

## 实现要点

### 滤镜与 EXIF
上传时前端用 Canvas 把所选滤镜烘焙进展示图，同时把**原始文件**作为 `original` 一并上传。服务端分别存储两份：成片走展示，原图只用于 EXIF 解析并保留。因此「滤镜可见」与「元数据完整」不互斥。解析失败不会阻断上传，只是 `exif` 为空。

### 水印
水印在渲染层根据 `user.watermarkTemplate` 实时叠加，不改动媒体文件。设置页提供 5 种模版的真实照片预览；关闭开关后对外展示不再叠加。

### 缓存与限流
攻略按请求参数哈希缓存 30 分钟；AI 生成按用户每小时限流。Redis 不可用时缓存与限流自动降级，不影响主流程。

### 安全
- 密码 bcrypt 哈希，JWT HS256，默认 7 天有效期
- 上传按内容嗅探类型，图片 / 视频分别限制大小
- 发布、评论、关注均校验登录态；删除动态校验作者
- 媒体地址只接受 http/https

---

## 故障排查

**`docker` 命令找不到**
脚本会自动探测 Docker Desktop 的 CLI 路径。若仍失败，请确认 Docker Desktop 已启动，或手动把 `docker` 加入 `PATH`。

**Go 依赖下载超时**
`scripts/go-env.sh` 默认使用 `https://goproxy.cn,https://proxy.golang.org,direct` 代理链。如需自定义，在 shell 中显式设置 `GOPROXY`。

**端口被占用**
PostgreSQL / Redis 已改用 5433 / 6380。若 8080 或 5173 被占用，修改 `.env` 的 `PORT` 与 `apps/web/vite.config.ts` 的端口 / 代理目标。

**图片能上传但 EXIF 为空**
部分社交软件导出的图片会剥离 EXIF；前端需要同时上传 `original` 原图。可运行 `go test ./internal/media/` 验证解析器。

**想改用 MinIO**
```bash
docker compose --profile s3 up -d
# .env 中设置 STORAGE_DRIVER=s3
```

---

## 许可

仅用于学习与演示。演示图片来自公开图床，生产使用请替换为自有素材。
