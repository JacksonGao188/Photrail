# 影迹 Photrail

[![CI](https://github.com/JacksonGao188/map-and-photo/actions/workflows/ci.yml/badge.svg)](https://github.com/JacksonGao188/map-and-photo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

简体中文 | [English](README.md) | [项目主页](https://jacksongao188.github.io/Photrail/)

> 把走过的路，变成地图上的光。

一个以 **AI 旅行攻略 + 路线规划 + 影像社交** 为核心的 Web 平台：用 AI 生成可执行的行程，在地图上串起景点，把照片、视频与图文变成可分享的旅行手记。

Monorepo 结构，前端 React，后端 Go，数据落在 PostgreSQL + Redis，地图默认接入高德地图（无 Key 时自动降级为离线示意地图）。

---

## 界面截图

<img src="docs/screenshots/home-feed.webp" alt="影迹首页：故事圈、动态流与推荐" width="100%" />

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/explore.webp" alt="发现页按城市浏览旅记与景点" /><br /><b>发现</b> — 按城市浏览旅记与景点</td>
    <td width="50%"><img src="docs/screenshots/ai-guide.webp" alt="AI 攻略详情页：逐日行程、预算与地图" /><br /><b>AI 攻略</b> — 逐日行程、预算拆分与地图总览</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/route-plan.webp" alt="路线规划详情页：编号站点、距离与耗时" /><br /><b>AI 路线规划</b> — 编号站点、距离、耗时与交通方式</td>
    <td width="50%"><img src="docs/screenshots/footprints.webp" alt="我的足迹：在世界地图上点亮去过的每个地方" /><br /><b>我的足迹</b> — 每篇带定位的旅记都会点亮世界地图上的一个坐标</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/photo-post.webp" alt="照片旅记详情页：水印与 EXIF 拍摄元数据" /><br /><b>照片旅记</b> — 滤镜、水印与解析出的相机 EXIF 元数据</td>
    <td width="50%"><img src="docs/screenshots/watermark-settings.webp" alt="设置页实时预览水印模版" /><br /><b>水印设置</b> — 20 套徕卡 / 哈苏风格模版，实时预览，并支持简体中文 / English 界面切换</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/create-post.webp" alt="发布页：图文旅记与封面模版" /><br /><b>发布旅记</b> — 照片、视频或图文手记，可选封面模版</td>
  </tr>
</table>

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
- 20 套可选照片水印模版，按设计语言分成徕卡系 10 套（银盐落款 / 机背刻线 / 素白双行 / 竖排侧签 / 双线夹签 / 发丝画框 / 对角双签 / 等宽铭牌 / 底栏双分 / 右上角标）与哈苏系 10 套（中轴铭文 / 右下极简 / 竖线铭条 / 单行斜杠 / 分栏铭牌 / 线上双行 / 索引条目 / 细框铭牌 / 居中图注 / 左上名录），另有「不添加水印」
- 模版定义（id / 名称 / 说明 / 系别 `family` / 版式 `layout` / 深色底字色 `ink` / 浅色底字色 `inkOnLight` / 强调色 `accent`）由 `packages/shared` 的 `WATERMARK_TEMPLATES` 统一维护，后端 `GET /api/watermarks/templates` 下发同一份列表
- 模版 id 只增不删：旧配置（`classic` / `film` / `minimal` / `badge` / `postcard` / `ticket` / `frame` / `ribbon` / `hud` / `none`）全部保持兼容（仅重做视觉，id 不变），配置里的未知 id 读取时回退到默认模版 `classic`
- 水印署名展示用户性别：`@username · 男` / `@username · 女`（`genderLabel()` 映射）；未设置性别时省略性别而不渲染占位
- 设置页实时预览并切换模版，切换与开关立即调用 `PUT /api/watermarks/config` 持久化
- 水印只影响展示层，服务端始终保留未加水印的原图与 EXIF
- 可单独开关水印

### 地图与发现
- 探索页按城市浏览景点，景点详情聚合相关旅记与地图
- 高德 JS API 渲染标记与路线；无 Key 或加载失败时回退到编号点位示意图，页面不中断
- 深色模式下高德地图自动切换为暗色底图，离线示意图同步换色

### 界面与主题
- Instagram Web 风格：左侧导航、故事圈、单列帖子流、三列方形影像网格与细边框卡片
- 白底黑字「白日」主题 + 粉色（`#D02F66`）强调色，并提供「暗黑」主题，不使用主题渐变
- 设置页提供「白日 / 暗黑 / 跟随系统」三档切换，选择写入 `localStorage`（`photrail.theme`；兼容旧品牌时期的 `trailog.theme` 并自动迁移）
- 主题定义（ID / 类名 / 状态栏颜色）由 `packages/shared` 的 `THEMES` 统一维护，后端 `GET /api/themes` 下发同一份列表
- 读取 `localStorage` 时校验取值，非法值回退到系统主题；未手动选择时跟随系统 `prefers-color-scheme`
- 首屏在绘制前应用主题（含 `theme-color`），避免闪烁
- 全站界面国际化：设置页「外观」提供简体中文 / English 切换，选择写入 `localStorage`（`photrail.locale`），覆盖全部页面、弹窗、Toast 与导航；演示与用户内容保持原文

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

前置：Docker Desktop、Node 22+、pnpm（corepack 可自动安装）。Go 未安装时脚本会自动下载官方工具链到 `~/.local/go`，不需要 sudo。

```bash
# 一次完成：Go 工具链 → pnpm → .env → PostgreSQL/Redis → 依赖 → 构建
./scripts/bootstrap.sh

# 启动 API (:8080) 与前端 (:5173)
pnpm dev
```

打开 <http://localhost:5173>。

演示账号：

```
邮箱：traveler@photrail.app
密码：demo1234
```

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 同时启动 Go API 与 Vite（Ctrl+C 一起退出） |
| `pnpm dev:web` / `pnpm dev:api` | 单独启动 |
| `pnpm build` | 构建前端与 Go 二进制（`bin/photrail-api`） |
| `pnpm typecheck` | 前端类型检查 |
| `pnpm infra:up` / `infra:down` | 启停 Docker 基础设施 |
| `pnpm infra:reset` | 清空数据卷并重建 |
| `pnpm db:seed` | 以幂等方式写入演示数据 |
| `pnpm db:backup` | 备份 PostgreSQL 到 `backups/`（默认保留 14 份） |
| `pnpm db:restore` | 从备份恢复，必须加 `--force`（会删除并重建数据库） |
| `pnpm logs` | 查看基础设施日志 |

### 数据持久化与备份

PostgreSQL / Redis 使用 Docker 命名卷（`photrail_pgdata`、`photrail_redisdata`），
`pnpm infra:down`、重启容器、升级镜像都不会清空数据。会删数据的只有：

- `pnpm infra:reset`（即 `infra-down.sh --volumes`，脚本带明确警告）
- Docker Desktop 卸载 / 排障时选择 "Reset to factory defaults" 或 "Delete data"

备份文件写在宿主机仓库的 `backups/` 目录，位于 Docker 数据卷之外，所以即使
Docker Desktop 被重置也能恢复：

```bash
pnpm db:backup                     # 生成 backups/photrail-<时间>.sql.gz
./scripts/db-restore.sh --force    # 用最新备份覆盖恢复
```

需要定时备份时，可以把 `./scripts/db-backup.sh` 加进 cron / launchd。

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
| `DATABASE_URL` | `postgres://photrail:photrail_dev@localhost:5433/photrail?sslmode=disable` | PostgreSQL |
| `REDIS_URL` | `redis://localhost:6380/0` | 缓存与限流；不可用时自动降级为 no-op |
| `JWT_SECRET` | 本地演示值 | 生产必须替换 |
| `STORAGE_DRIVER` | `local` | `local` 磁盘或 `s3` MinIO |
| `PUBLIC_API_URL` | `http://localhost:8080` | 生成媒体绝对地址 |
| `AI_API_KEY` | 空 | 填写后启用在线模型生成攻略 |
| `AI_MODEL` | `claude-opus-5-5` | 模型 ID（DeepSeek 填 `deepseek-flash`） |
| `AI_BASE_URL` | 空（Claude 官方） | 兼容 Anthropic Messages 协议的接口地址，如 `https://api.deepseek.com/anthropic` |
| `AI_ASSISTANT_WORKERS` | `32` | 单个实例消费 AI 助手任务的 worker 数；多 pod 部署时总量为实例数 × 该值 |
| `AI_ASSISTANT_USER_CONCURRENCY` | `10` | 单个用户同时排队或执行的对话任务上限 |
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
| GET | `/watermarks/templates` | 水印模版列表（id / 名称 / 说明 / family / layout / ink / inkOnLight / accent） | |
| GET/PUT | `/watermarks/config` | 当前用户的水印配置（模版、开关、gender）读取 / 保存 | ✓ |
| POST | `/ai/guide` | 生成攻略 | ✓ |
| GET/POST | `/guides` · `/guides/:id` | 攻略列表 / 保存 / 详情 | 保存需登录 |
| POST | `/ai/route` | 规划路线 | ✓ |
| GET/POST | `/routes` · `/routes/:id` | 路线列表 / 保存 / 详情 | 保存需登录 |
| GET/POST | `/ai/assistant/conversations` | 会话列表（置顶优先） / 新建会话 | ✓ |
| PATCH/DELETE | `/ai/assistant/conversations/:id` | 重命名、置顶 / 删除会话 | ✓ |
| POST/DELETE | `/ai/assistant/conversations/:id/share` | 开启 / 停止只读分享 | ✓ |
| GET | `/ai/assistant/share/:token` | 只读分享页内容 | |

上传接口为 `multipart/form-data`：`file`（展示文件）、`original`（可选原图，用于解析 EXIF）、`kind=image|video`、`filter`、`durationSec`。

### 用户性别字段 `gender` 契约

- **取值**：`male`（男）/ `female`（女）/ `""`（未设置）。数据库 `users.gender text NOT NULL DEFAULT ''`，并由 `migrations/016_user_gender.sql` 的 `users_gender_check` 约束兜底（只允许这三个值）。接口与库中始终只存机器值，中文文案只出现在展示层。
- **接收**：`POST /auth/register`（可选）、`PATCH /users/me`（可选，传 `""` 表示清除）。
- **返回**：`GET /auth/me`、`GET /users/:username`、`PATCH /users/me`、`GET /users/:username/followers|following`、`GET /users/:username/footprints`、`GET /messages/users`（找人聊天），以及动态 / 评论 / 攻略 / 会话成员里的 `user` 摘要，都带 `gender` 字段；私信里的动态卡片快照（`PostSnapshot.author`）同样带 `gender`，供聊天卡片的水印展示性别。
- **校验**：只接受 `male` / `female` / `""`。其它取值（含 `MALE`、` male`、`female `、`男`）一律返回 400，错误体为 `{"error":{"code":"invalid_gender","message":"性别只能选择男或女"}}`，服务端不做大小写或空格纠正，避免脏值写库。
- **展示映射**：`packages/shared` 的 `genderLabel()`（`male → 男`、`female → 女`、空串 → 无）是唯一映射来源，前端个人主页、名片、设置页、照片水印均据此渲染。
- **兼容性**：非破坏性变更。`gender` 是新增的可选字段，旧前端不传该字段时资料更新不会改动既有值；空串继续表示「未设置」，因此设置页「不填写」选项仍可正常清空。仅当将来要求「空值也必须 400」时，才需同步修改前端并作为破坏性变更发布。

---

## 实现要点

### 滤镜与 EXIF
上传时前端用 Canvas 把所选滤镜烘焙进展示图，同时把**原始文件**作为 `original` 一并上传。服务端分别存储两份：成片走展示，原图只用于 EXIF 解析并保留。因此「滤镜可见」与「元数据完整」不互斥。解析失败不会阻断上传，只是 `exif` 为空。

### 水印
水印在渲染层根据 `user.watermarkTemplate` 实时叠加，不改动媒体文件。模版的版式由共享包 `WATERMARK_TEMPLATES[].layout` 决定，前端 `<Watermark>` 按它渲染二十套差异明显的排版。
20 套模版按设计语言分成两组（`family` 字段），设置页也按这两组分组预览：

- **徕卡系（`family=leica`，10 套）**：细体无衬线 / 衬线混排、极紧字距（`0.02em` 起）、左下角或右下角留白区，两行结构「机型 + 光圈 / 快门 / ISO」，可选一枚克制的小红点做标识（每套只出现一次）；
- **哈苏系（`family=hasselblad`，10 套）**：居中或右下的极简排版、细分隔线（1px 发丝线）、大写字母宽字距（`0.2em` 以上）、参数用斜杠分隔，整体低对比（白 80% / 黑 60%）。

两系都不含厚重阴影与描边，只靠留白、透明度与发丝线；三级字号层级统一为「机型 > 参数 > 版权」；每套模版都有独立配色，且 `ink`（深色底）/ `inkOnLight`（浅色底）成对下发，设置页可在「深色底 / 浅色底」之间切换预览。

| layout | 模版（id） | 系别 | 观感 |
| --- | --- | --- | --- |
| `leica-signature` | 徕卡 · 银盐落款（`classic`） | leica | 左下角三行：机型前一枚红点，参数是衬线斜体，版权最淡 |
| `leica-rule` | 徕卡 · 机背刻线（`film`） | leica | 右下角：衬线机型压住一条发丝刻线，等宽参数紧随其下 |
| `leica-plain` | 徕卡 · 素白双行（`minimal`） | leica | 左下角两行白字，无红点无线条，字距压到最紧 |
| `leica-side` | 徕卡 · 竖排侧签（`badge`） | leica | 左侧竖排三列（机型 / 参数 / 版权），底部一枚小红点 |
| `leica-bracket` | 徕卡 · 双线夹签（`postcard`） | leica | 左下角：机型与参数左右分列，被上下两条发丝线夹住 |
| `leica-frame` | 徕卡 · 发丝画框（`silhouette`） | leica | 四边内嵌一条发丝细框，机型与参数落在框内左下角 |
| `leica-diagonal` | 徕卡 · 对角双签（`diagonal`） | leica | 机型与红点在左上角，参数与版权在右下角，沿对角线呼应 |
| `leica-mono` | 徕卡 · 等宽铭牌（`mono`） | leica | 左下角两行等宽字，参数收在方括号里，版权行首一道短横线 |
| `leica-footer` | 徕卡 · 底栏双分（`footer`） | leica | 底部通栏一条发丝线：线上机型左、参数右，版权在线下右侧 |
| `leica-mark` | 徕卡 · 右上角标（`mark`） | leica | 右上角两行右对齐，右侧一根发丝竖线收边，省略版权 |
| `hasselblad-center` | 哈苏 · 中轴铭文（`ticket`） | hasselblad | 底部居中：大写机型、细分隔线、斜杠参数与版权 |
| `hasselblad-corner` | 哈苏 · 右下极简（`frame`） | hasselblad | 右下角右对齐三行，不加任何分隔线 |
| `hasselblad-rail` | 哈苏 · 竖线铭条（`ribbon`） | hasselblad | 左下角：文字左侧一条竖向细分隔线 |
| `hasselblad-inline` | 哈苏 · 单行斜杠（`hud`） | hasselblad | 底部居中单行：机型与参数全部用斜杠串起 |
| `hasselblad-pair` | 哈苏 · 分栏铭牌（`square`） | hasselblad | 右下角：机型与参数用竖向细线分成两栏 |
| `hasselblad-duo` | 哈苏 · 线上双行（`axis`） | hasselblad | 底部居中：机型、斜杠参数、一条横贯细线、版权 |
| `hasselblad-index` | 哈苏 · 索引条目（`column`） | hasselblad | 右下角右对齐三行，每行行首一枚小中点 |
| `hasselblad-box` | 哈苏 · 细框铭牌（`plinth`） | hasselblad | 右下角一圈发丝细框，框内机型与斜杠参数两行 |
| `hasselblad-caption` | 哈苏 · 居中图注（`caption`） | hasselblad | 底部居中两行：机型在上，参数与版权斜杠连成一行 |
| `hasselblad-ledger` | 哈苏 · 左上名录（`ledger`） | hasselblad | 左上角左对齐，参数与版权逐行以短横线起头 |
| `none` | 不添加水印（`none`） | none | 保持照片原始构图 |

可读性：不再用晕影或描边拓轮廓，而是按照片明暗取色 —— 深色照片用模版的 `ink`（浅色文字），浅色照片用 `inkOnLight`（深色文字），同一套模版在两种照片上都可用；渲染层再用透明度分出机型 / 参数 / 版权三级（徕卡系略高、哈苏系压到白 80% / 黑 60%）。模版 id 只增不删：`classic` / `film` / `minimal` / `badge` / `none` 与 `postcard` / `ticket` / `frame` / `ribbon` / `hud` 及后来追加的 `square` / `silhouette` / `diagonal` / `mono` / `footer` / `mark` / `axis` / `column` / `plinth` / `caption` / `ledger` 全部沿用旧值，视觉重做但配置结构不变。

设置页提供各模版的真实照片预览，切换模版或开关水印会立即 `PUT /api/watermarks/config` 落库，对外展示同步生效；关闭开关后不再叠加。署名会带上作者性别：`@username · 男` / `@username · 女`（`genderLabel()` 映射），性别未设置（空串）时只显示 `@username`，不渲染占位。模版 id 只增不删，重做视觉不影响已保存的旧配置；读到列表外的未知 id 时前端 `findWatermarkTemplate()` 与后端 `normalizeWatermark()` 都回退到 `classic`（现为徕卡 · 银盐落款）。

### 缓存与限流
攻略按请求参数哈希缓存 30 分钟；AI 生成按用户每小时限流。Redis 不可用时缓存与限流自动降级，不影响主流程。

### AI 助手任务队列
- 每个会话严格串行：同一会话内一次只执行一条问答；不同会话可以并行，单用户默认最多 10 条同时排队或执行（`AI_ASSISTANT_USER_CONCURRENCY`）
- 任务只存在 Redis 中，模型与工具执行完成后再把「用户提问 + 助手回复」一次性写入 PostgreSQL，随后删除 Redis 数据；历史消息只存在 PG，重启不丢
- 完成事件通过 Redis Pub/Sub 广播到所有实例，再由各实例推给本机 WebSocket；前端用 WS 推送替代轮询，断线重连后会补查一次进行中的任务
- 多 pod 部署：执行租约（2 分钟 TTL，worker 每 30 秒续租）保证同一条任务只会被一个实例执行；实例崩溃后租约自然过期，其他实例的恢复循环会把它重新入队，不会重复调用工具

### AI 助手会话管理
- 会话列表按「置顶 → 最近更新」排序，前端再按今天 / 最近 7 天 / 更早分组；重命名只改标题，不会改变会话在列表中的时间位置
- 置顶与分享信息保存在 `ai_conversations`（`pinned_at`、`share_token`），随会话删除一并消失
- 分享是只读的：开启后生成随机 token，任何持有链接的人都能查看完整对话；再次复制返回同一链接，停止分享后立即失效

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

本项目基于 [MIT 许可证](LICENSE) 开源。

欢迎参与贡献，详见 [CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)、[行为准则](CODE_OF_CONDUCT.md) 与 [安全策略](SECURITY.md)。

演示图片来自公开图床，生产使用请替换为自有素材。
