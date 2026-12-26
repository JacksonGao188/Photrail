import homeFeedZh from "../../../docs/screenshots/home-feed.webp";
import homeFeedEn from "../../../docs/screenshots/home-feed-en.webp";
import routePlanZh from "../../../docs/screenshots/route-plan.webp";
import routePlanEn from "../../../docs/screenshots/route-plan-en.webp";
import aiGuideZh from "../../../docs/screenshots/ai-guide.webp";
import aiGuideEn from "../../../docs/screenshots/ai-guide-en.webp";
import photoPostZh from "../../../docs/screenshots/photo-post.webp";
import photoPostEn from "../../../docs/screenshots/photo-post-en.webp";
import watermarkSettingsZh from "../../../docs/screenshots/watermark-settings.webp";
import watermarkSettingsEn from "../../../docs/screenshots/watermark-settings-en.webp";
import footprintsZh from "../../../docs/screenshots/footprints.webp";
import footprintsEn from "../../../docs/screenshots/footprints-en.webp";

export type Locale = "zh-CN" | "en";

export type IconName =
  | "sparkles"
  | "route"
  | "image"
  | "stamp"
  | "sliders"
  | "wifiOff"
  | "sun"
  | "moon"
  | "globe"
  | "arrowUpRight"
  | "arrowDown"
  | "copy"
  | "check"
  | "github";

export const REPO_URL = "https://github.com/JacksonGao188/Photrail";

/** GitHub Pages 站点根路径与线上地址（与 vite.config.ts 的 base 保持一致） */
export const SITE_BASE = "/Photrail/";
export const SITE_URL = "https://jacksongao188.github.io/Photrail";

/** 各语言对应的静态页面路径：中文在根路径，英文在 /en/ */
export function localePath(locale: Locale): string {
  return locale === "en" ? `${SITE_BASE}en/` : SITE_BASE;
}

export function localeUrl(locale: Locale): string {
  return locale === "en" ? `${SITE_URL}/en/` : `${SITE_URL}/`;
}

export interface ShowcaseItem {
  id: string;
  tab: string;
  kicker: string;
  title: string;
  description: string;
  bullets: string[];
  image: string;
  imageAlt: string;
  caption: string;
}

export interface SiteContent {
  meta: { title: string; description: string };
  brand: { name: string; sub: string; aria: string };
  nav: {
    label: string;
    showcase: string;
    features: string;
    quickstart: string;
    faq: string;
    github: string;
  };
  localeSwitch: { label: string; zh: string; en: string };
  themeToggle: { label: string };
  hero: {
    eyebrow: string;
    titleLead: string;
    titleAccent: string;
    titleTail: string;
    body: string;
    primaryCta: string;
    secondaryCta: string;
    meta: string[];
    image: string;
    imageAlt: string;
    caption: string;
    address: string;
    floatImage: string;
  };
  statsLabel: string;
  stats: { value: string; unit: string; label: string }[];
  showcase: {
    eyebrow: string;
    title: string;
    intro: string;
    tabListLabel: string;
    items: ShowcaseItem[];
  };
  features: {
    eyebrow: string;
    title: string;
    intro: string;
    items: { icon: IconName; title: string; body: string }[];
  };
  quickstart: {
    eyebrow: string;
    title: string;
    body: string;
    steps: string[];
    terminalLabel: string;
    copy: string;
    copied: string;
    copyAria: string;
    code: { comment?: string; text: string }[];
    copyText: string;
    demoLabel: string;
    demoEmailLabel: string;
    demoPasswordLabel: string;
    demoEmail: string;
    demoPassword: string;
    docsLink: string;
  };
  stack: {
    eyebrow: string;
    title: string;
    intro: string;
    rows: { label: string; value: string }[];
  };
  faq: {
    eyebrow: string;
    title: string;
    intro: string;
    items: { question: string; answer: string }[];
  };
  footer: {
    ctaTitle: string;
    ctaBody: string;
    githubCta: string;
    readmeCta: string;
    links: { label: string; href: string }[];
    license: string;
    copyright: string;
  };
}

const COPY_TEXT = "./scripts/bootstrap.sh\npnpm dev";

const CONTENT_ZH: SiteContent = {
  meta: {
    title: "影迹 Photrail · 把走过的路，变成地图上的光",
    description:
      "影迹 Photrail 是一个以 AI 旅行攻略、路线规划与影像社交为核心的开源 Web 平台：用 AI 生成可执行的行程，在地图上串起景点，把照片、视频与图文变成可分享的旅行手记。",
  },
  brand: { name: "影迹", sub: "PHOTRAIL", aria: "影迹 Photrail 首页" },
  nav: {
    label: "主导航",
    showcase: "界面预览",
    features: "特性",
    quickstart: "快速开始",
    faq: "常见问题",
    github: "GitHub",
  },
  localeSwitch: { label: "界面语言", zh: "中文", en: "EN" },
  themeToggle: { label: "切换白日 / 暗黑主题" },
  hero: {
    eyebrow: "AI 旅行攻略 · 路线规划 · 影像社交",
    titleLead: "把走过的路，",
    titleAccent: "变成地图上的光",
    titleTail: "。",
    body: "影迹 Photrail 是一个以 AI 攻略、路线规划与影像社交为核心的 Web 平台：用 AI 生成可执行的行程，在地图上串起景点，把照片、视频与图文变成可分享的旅行手记。",
    primaryCta: "快速开始",
    secondaryCta: "在 GitHub 查看",
    meta: ["MIT 开源协议", "React + Go", "无需密钥即可体验"],
    image: homeFeedZh,
    imageAlt: "影迹首页：故事圈、动态流与推荐",
    caption: "首页 — 故事圈、动态流与推荐",
    address: "localhost:5173",
    floatImage: routePlanZh,
  },
  statsLabel: "关键数字",
  stats: [
    { value: "20", unit: "套", label: "徕卡 / 哈苏风格水印模版" },
    { value: "10", unit: "款", label: "上传前实时预览的滤镜预设" },
    { value: "8", unit: "种", label: "从步行到飞行的路线交通方式" },
    { value: "0", unit: "个", label: "必填密钥，核心功能自动降级可演示" },
  ],
  showcase: {
    eyebrow: "界面预览",
    title: "从一份攻略，到一张会发光的足迹地图",
    intro: "所有核心能力都围绕一次完整的旅程：计划、出发、记录、回看。",
    tabListLabel: "功能预览切换",
    items: [
      {
        id: "guide",
        tab: "AI 攻略",
        kicker: "AI 攻略",
        title: "告诉 AI 几天、多少预算，它替你排好整条路线",
        description:
          "输入城市、天数、预算、兴趣、节奏、同行类型与补充要求，生成一份可以直接照着走的逐日行程。",
        bullets: [
          "逐日时间轴：主题、景点、交通建议、花费与贴士",
          "预算拆分与行李清单，旅途花费一目了然",
          "一键保存为公开攻略，同时生成可互动的攻略动态",
          "未配置 AI Key 时回落内置离线引擎；相同请求 30 分钟缓存",
        ],
        image: aiGuideZh,
        imageAlt: "AI 攻略详情页：逐日行程、预算拆分与地图",
        caption: "AI 攻略 · 杭州 3 日行程与预算",
      },
      {
        id: "route",
        tab: "AI 路线",
        kicker: "AI 路线规划",
        title: "在地图上串起景点，让 AI 决定先走后走",
        description:
          "挑选 2–12 个景点，手动排序或让 AI 重新调整，并给出 3–4 个有取舍的备选方案。",
        bullets: [
          "8 种交通方式与「让 AI 决策」，按距离自动选择出行方式",
          "配置高德 Web Key 获取真实路径，无 Key 时采用本地距离模型",
          "编号站点可点击查看详情、复制地址、跳转高德导航或扫码发到手机",
          "保存为路线手账并生成动态，AI 策略与分段随时回看",
        ],
        image: routePlanZh,
        imageAlt: "AI 路线规划详情页：编号站点、距离、耗时与地图",
        caption: "AI 路线 · 3 个站点，12.1 km，约 24 分钟",
      },
      {
        id: "photo",
        tab: "影像旅记",
        kicker: "影像社交",
        title: "照片可以调色，元数据不该丢失",
        description:
          "照片、视频、图文三种发布形态，多图最多 9 张；10 款滤镜上传前实时预览，并以 Canvas 烘焙进成片。",
        bullets: [
          "原图与 EXIF 同时留存：相机、镜头、光圈、快门、ISO、焦距、时间与 GPS",
          "Instagram 风格预设滤镜，成片可读而原始文件始终保留",
          "点赞、收藏、评论、关注、搜索，以及城市与景点聚合",
          "在发现页按城市浏览旅记与景点，地点详情聚合相关影像",
        ],
        image: photoPostZh,
        imageAlt: "照片旅记详情页：滤镜、水印与解析出的相机 EXIF 元数据",
        caption: "影像旅记 · 滤镜、水印与相机 EXIF",
      },
      {
        id: "watermark",
        tab: "水印模版",
        kicker: "个人空间与水印",
        title: "20 套徕卡 / 哈苏风格水印，实时预览",
        description:
          "文字颜色随照片明暗自动切换，三级字号层次只靠留白、透明度与发丝线建立对比。",
        bullets: [
          "徕卡系 10 套 + 哈苏系 10 套，另有「不添加水印」",
          "设置页实时预览，切换与开关立即保存并作用于公开页面",
          "署名展示性别：@username · 男 / 女，未设置时自动省略",
          "水印只影响展示层，服务端始终保留未加水印的原图与 EXIF",
        ],
        image: watermarkSettingsZh,
        imageAlt: "水印设置页：20 套水印模版实时预览与相机品牌角标",
        caption: "水印设置 · 实时预览与相机品牌角标",
      },
      {
        id: "footprints",
        tab: "足迹地图",
        kicker: "旅行足迹",
        title: "每篇带定位的旅记，都会点亮世界地图上的一个坐标",
        description: "把去过的国家、城市与地点汇成只属于你的旅行足迹，随时回到当时的那一刻。",
        bullets: [
          "点亮坐标、走过国家与城市、定位旅记与足迹跨度一目了然",
          "按国家或城市筛选，搜索任意地点定位",
          "一键生成海报或分享链接",
          "深色模式下地图自动切换暗色底图",
        ],
        image: footprintsZh,
        imageAlt: "我的旅行足迹：世界地图上点亮去过的每个地方",
        caption: "我的足迹 · 把去过的世界点亮",
      },
    ],
  },
  features: {
    eyebrow: "更多细节",
    title: "为真实旅程准备的细枝末节",
    intro: "从水印到离线降级，每个选择都为了让功能不依赖某一个外部服务也能走通。",
    items: [
      {
        icon: "sparkles",
        title: "AI 助手",
        body: "多轮对话式旅行助手：会话可重命名、置顶与生成只读分享链接，回复通过 WebSocket 实时推送。",
      },
      {
        icon: "stamp",
        title: "20 套水印模版",
        body: "按徕卡系 / 哈苏系分组，深浅背景字色成对给出；模版 id 只增不删，旧配置无缝兼容。",
      },
      {
        icon: "sliders",
        title: "10 款滤镜",
        body: "Instagram 风格预设，上传前实时预览，用 Canvas 烘焙进展示图，原始文件另行保留。",
      },
      {
        icon: "wifiOff",
        title: "无 Key 也能完整演示",
        body: "缺少 AI Key、地图 Key 或高德 Web Key 时，自动切换到离线攻略引擎、编号示意地图与本地路线模型。",
      },
      {
        icon: "sun",
        title: "白日 / 暗黑主题",
        body: "白底黑字配粉色强调色，不使用主题渐变；主题在首屏渲染前生效，也可跟随系统。",
      },
      {
        icon: "globe",
        title: "简体中文 / English",
        body: "全站界面、弹窗与提示双语切换，偏好保存在本地；演示与用户内容保持原文。",
      },
    ],
  },
  quickstart: {
    eyebrow: "快速开始",
    title: "几分钟内，在本地跑起来。",
    body: "需要 Docker Desktop 与 Node 22+。如果本机没有 Go，脚本会把官方工具链下载到用户目录，无需 sudo。",
    steps: [
      "一键引导：Go 工具链 → pnpm → .env → PostgreSQL / Redis → 依赖 → 构建",
      "启动服务：pnpm dev 同时运行 API（:8080）与前端（:5173）",
      "打开 http://localhost:5173，用演示账号登录即可体验全部功能",
    ],
    terminalLabel: "终端",
    copy: "复制命令",
    copied: "已复制",
    copyAria: "复制快速开始命令",
    code: [
      { comment: "# 工具链 → 依赖 → 数据库 → 构建", text: "./scripts/bootstrap.sh" },
      { comment: "# 同时启动 API (:8080) 与前端 (:5173)", text: "pnpm dev" },
    ],
    copyText: COPY_TEXT,
    demoLabel: "演示账号",
    demoEmailLabel: "邮箱",
    demoPasswordLabel: "密码",
    demoEmail: "traveler@photrail.app",
    demoPassword: "demo1234",
    docsLink: "查看完整 README",
  },
  stack: {
    eyebrow: "技术栈",
    title: "前后端一体，开箱即用",
    intro:
      "一个 Monorepo 收拢 React 前端、Go 后端、共享类型与基础设施脚本，Docker Compose 一键拉起。",
    rows: [
      {
        label: "前端",
        value: "React 18 · Vite 6 · TypeScript · TanStack Query · Tailwind CSS 4",
      },
      { label: "地图", value: "高德 JS API；无 Key 时降级为离线编号示意地图" },
      { label: "后端", value: "Go 1.24+ · Gin · pgx/v5 · go-redis/v9 · JWT · bcrypt" },
      {
        label: "AI",
        value:
          "Anthropic 官方 Go SDK，兼容 Anthropic Messages 协议（可接入 DeepSeek），带离线引擎兜底",
      },
      {
        label: "存储",
        value: "PostgreSQL 16 · Redis 7 · 本地磁盘（默认）/ MinIO S3（可选）",
      },
      { label: "工程", value: "pnpm workspaces · 内嵌 SQL 迁移 · Docker Compose" },
    ],
  },
  faq: {
    eyebrow: "常见问题",
    title: "你可能想知道的几件事",
    intro: "关于开源协议、离线降级、照片元数据与自托管的直接回答。",
    items: [
      {
        question: "影迹 Photrail 是什么？",
        answer:
          "影迹 Photrail 是一个以 AI 旅行攻略、路线规划与影像社交为核心的开源 Web 平台。输入城市、天数与预算即可生成逐日行程，在地图上串起 2–12 个景点并测算交通方式，还可以发布照片、视频与图文旅记，同时保留原始文件与 EXIF 元数据。",
      },
      {
        question: "使用影迹需要配置 AI 或地图密钥吗？",
        answer:
          "不需要。未配置 AI Key、高德地图 JS Key 或高德 Web 服务 Key 时，影迹会自动切换到内置离线攻略引擎、编号示意地图与本地距离模型，所有核心功能都能端到端演示；配置密钥后即可接入 Claude、DeepSeek 等兼容 Anthropic Messages 协议的模型，以及高德的真实路径规划。",
      },
      {
        question: "滤镜和水印会破坏原始照片与 EXIF 吗？",
        answer:
          "不会。滤镜成片只用于展示，服务端会把原始文件单独保存并解析相机、镜头、光圈、快门、ISO、焦距、拍摄时间与 GPS；20 套徕卡 / 哈苏风格水印只叠加在展示层，不会修改媒体文件。",
      },
      {
        question: "影迹如何本地运行或自托管？",
        answer:
          "项目是 pnpm Monorepo，需要 Docker Desktop、Node 22+ 与 pnpm。运行 ./scripts/bootstrap.sh 完成 Go 工具链、依赖、PostgreSQL / Redis 与构建，再执行 pnpm dev 同时启动 Go API（:8080）与前端（:5173）；演示账号为 traveler@photrail.app，密码 demo1234。",
      },
      {
        question: "影迹支持哪些语言和主题？",
        answer:
          "界面完整支持简体中文与 English 切换，本宣传页同样提供中文与英文两个独立页面。主题提供白日与暗黑两种模式，支持跟随系统，并在首屏渲染前生效以避免闪烁。",
      },
      {
        question: "影迹使用什么技术栈？",
        answer:
          "前端为 React 18、Vite 6、TypeScript、TanStack Query 与 Tailwind CSS 4；后端为 Go 1.24+、Gin、PostgreSQL 16 与 Redis 7；AI 使用 Anthropic 官方 Go SDK 并带离线引擎兜底；地图默认接入高德 JS API，存储支持本地磁盘或 MinIO S3。",
      },
    ],
  },
  footer: {
    ctaTitle: "准备好点亮你的下一段旅程了吗？",
    ctaBody: "影迹是 MIT 协议的开源项目，欢迎 Star、提 Issue 或参与贡献。",
    githubCta: "在 GitHub 查看",
    readmeCta: "阅读 README",
    links: [
      { label: "GitHub", href: REPO_URL },
      { label: "Issues", href: `${REPO_URL}/issues` },
      { label: "README", href: `${REPO_URL}/blob/master/README.zh-CN.md` },
      { label: "License", href: `${REPO_URL}/blob/master/LICENSE` },
    ],
    license: "MIT License",
    copyright: "© 2026 Photrail",
  },
};

const CONTENT_EN: SiteContent = {
  meta: {
    title: "Photrail · Turn the roads you've walked into light on the map",
    description:
      "Photrail is an open-source web platform for AI travel guides, route planning and photo sharing: generate day-by-day itineraries, connect sights on a map, and turn photos, videos and written posts into shareable travel journals.",
  },
  brand: { name: "Photrail", sub: "影迹", aria: "Photrail home" },
  nav: {
    label: "Primary",
    showcase: "Showcase",
    features: "Features",
    quickstart: "Quick start",
    faq: "FAQ",
    github: "GitHub",
  },
  localeSwitch: { label: "Language", zh: "中文", en: "EN" },
  themeToggle: { label: "Toggle light / dark theme" },
  hero: {
    eyebrow: "AI travel guides · Route planning · Photo sharing",
    titleLead: "Turn the roads you've walked ",
    titleAccent: "into light",
    titleTail: " on the map.",
    body: "Photrail is a self-hosted web platform built around AI travel guides, route planning and photo sharing: generate itineraries you can actually follow, connect sights on a map, and turn photos, videos and written posts into shareable travel journals.",
    primaryCta: "Quick start",
    secondaryCta: "View on GitHub",
    meta: ["MIT License", "React + Go", "Zero keys required"],
    image: homeFeedEn,
    imageAlt: "Photrail home feed with story circles, posts and recommendations",
    caption: "Home feed — stories, feed and recommendations",
    address: "localhost:5173",
    floatImage: routePlanEn,
  },
  statsLabel: "Key numbers",
  stats: [
    { value: "20", unit: "", label: "Watermark templates in Leica & Hasselblad styles" },
    { value: "10", unit: "", label: "Filter presets with live preview before upload" },
    { value: "8", unit: "", label: "Transport modes, from walking to flight" },
    { value: "0", unit: "", label: "Keys required — every feature degrades gracefully" },
  ],
  showcase: {
    eyebrow: "Showcase",
    title: "From a first itinerary to a map that glows with where you've been",
    intro:
      "Every core capability follows one arc: plan the trip, get there, record it, and look back.",
    tabListLabel: "Feature showcase tabs",
    items: [
      {
        id: "guide",
        tab: "AI guides",
        kicker: "AI travel guides",
        title: "Tell AI how many days and how much budget — it plans the whole route",
        description:
          "Enter a city, days, budget, interests, pace, companions and extra notes to get a day-by-day itinerary you can actually follow.",
        bullets: [
          "Day-by-day timeline with themes, stops, transport tips, costs and notes",
          "Budget breakdown and packing list at a glance",
          "Save as a public guide in one click and publish an interactive guide post",
          "Falls back to a built-in offline engine without an AI key; identical requests are cached for 30 minutes",
        ],
        image: aiGuideEn,
        imageAlt: "AI travel guide detail page with day-by-day itinerary, budget and map",
        caption: "AI guide · 3 days in Hangzhou with budget breakdown",
      },
      {
        id: "route",
        tab: "AI routes",
        kicker: "AI route planning",
        title: "Connect sights on the map and let AI choose the order",
        description:
          "Pick 2–12 attractions, reorder them by hand or let AI adjust the sequence, with 3–4 trade-off alternatives.",
        bullets: [
          "8 transport modes plus “Let AI decide” to choose by distance",
          "Real routes via AMap Web Services; a local distance model when no key is set",
          "Tap any numbered stop for details, copy the address, jump to AMap navigation or scan a QR code",
          "Save as a route journal and post; AI strategy and segments stay persisted",
        ],
        image: routePlanEn,
        imageAlt: "Route detail page with numbered waypoints, distance, duration and map",
        caption: "AI routes · 3 stops, 12.1 km, about 24 minutes",
      },
      {
        id: "photo",
        tab: "Photo journals",
        kicker: "Photo sharing",
        title: "Color-grade your photos without losing the metadata",
        description:
          "Three post types — photo, video and photo-text — with up to 9 images. Ten filters preview live before upload and are baked in with Canvas.",
        bullets: [
          "Original file and EXIF kept together: camera, lens, aperture, shutter, ISO, focal length, time and GPS",
          "Instagram-style filter presets; the finished image is shown while the original stays untouched",
          "Likes, saves, comments, follows, search, plus city and attraction aggregation",
          "Browse posts and sights by city on the Explore page",
        ],
        image: photoPostEn,
        imageAlt: "Photo post detail page with watermark and parsed camera EXIF metadata",
        caption: "Photo journal · filters, watermark and parsed EXIF",
      },
      {
        id: "watermark",
        tab: "Watermarks",
        kicker: "Profile & watermarks",
        title: "20 Leica- and Hasselblad-style watermarks with live preview",
        description:
          "Ink switches automatically with photo brightness; hierarchy comes only from whitespace, opacity and hairlines.",
        bullets: [
          "10 Leica-style and 10 Hasselblad-style templates, plus “No watermark”",
          "Preview live in Settings; template and toggle persist immediately",
          "Signatures include gender — @username · 男 / 女 — and omit it when unset",
          "Watermarks are presentation-only; the server always keeps the clean original and EXIF",
        ],
        image: watermarkSettingsEn,
        imageAlt: "English settings page with live watermark template preview",
        caption: "Watermark settings · live preview and camera brand mark",
      },
      {
        id: "footprints",
        tab: "Footprints",
        kicker: "Travel footprints",
        title: "Every geotagged post lights up a point on your world map",
        description:
          "Collect the countries, cities and places you've been into a travel footprint that is entirely yours.",
        bullets: [
          "Lit coordinates, countries, cities, geotagged posts and travel span at a glance",
          "Filter by country or city, or search any place to jump there",
          "Generate a poster or share link in one click",
          "Dark basemap switches automatically in dark mode",
        ],
        image: footprintsEn,
        imageAlt: "Footprints map lighting up every place the traveler has visited",
        caption: "Footprints · light up the world you've walked",
      },
    ],
  },
  features: {
    eyebrow: "Details",
    title: "The small things that make a real trip work",
    intro:
      "From watermarks to offline fallbacks, every choice keeps the product usable even without an external service.",
    items: [
      {
        icon: "sparkles",
        title: "AI assistant",
        body: "A conversational travel assistant: rename, pin and share read-only conversation links, with replies pushed live over WebSocket.",
      },
      {
        icon: "stamp",
        title: "20 watermark templates",
        body: "Grouped into Leica-style and Hasselblad-style families with matched ink colors for dark and light photos. Template ids are append-only, so existing configs never break.",
      },
      {
        icon: "sliders",
        title: "10 filters",
        body: "Instagram-style presets previewed live before upload and baked into the display image with Canvas; the original file is stored separately.",
      },
      {
        icon: "wifiOff",
        title: "Runs without keys",
        body: "Without an AI key, map key or AMap Web key, Photrail falls back to an offline guide engine, a numbered schematic map and a local route model.",
      },
      {
        icon: "sun",
        title: "Day & dark themes",
        body: "Black type on white paper with a pink accent and no theme gradients. The theme applies before first paint and can follow the system.",
      },
      {
        icon: "globe",
        title: "Chinese / English UI",
        body: "Switch the entire interface — pages, dialogs and toasts — between Simplified Chinese and English; the choice is stored locally.",
      },
    ],
  },
  quickstart: {
    eyebrow: "Quick start",
    title: "Up and running locally in minutes.",
    body: "All you need is Docker Desktop and Node 22+. No Go installed? The script downloads the official toolchain into your home directory — no sudo required.",
    steps: [
      "One command: Go toolchain → pnpm → .env → PostgreSQL / Redis → dependencies → build",
      "Start both services: pnpm dev runs the Go API (:8080) and Vite frontend (:5173)",
      "Open http://localhost:5173 and sign in with the demo account to try every feature",
    ],
    terminalLabel: "terminal",
    copy: "Copy commands",
    copied: "Copied",
    copyAria: "Copy quick start commands",
    code: [
      { comment: "# Toolchain → dependencies → database → build", text: "./scripts/bootstrap.sh" },
      { comment: "# Start API (:8080) and web (:5173) together", text: "pnpm dev" },
    ],
    copyText: COPY_TEXT,
    demoLabel: "Demo account",
    demoEmailLabel: "Email",
    demoPasswordLabel: "Password",
    demoEmail: "traveler@photrail.app",
    demoPassword: "demo1234",
    docsLink: "Read the full README",
  },
  stack: {
    eyebrow: "Tech stack",
    title: "A full stack in one monorepo",
    intro:
      "React frontend, Go backend, shared TypeScript contracts and infrastructure scripts live in one repository, brought up by Docker Compose.",
    rows: [
      {
        label: "Frontend",
        value: "React 18 · Vite 6 · TypeScript · TanStack Query · Tailwind CSS 4",
      },
      { label: "Maps", value: "AMap JS API, falling back to an offline numbered schematic map" },
      { label: "Backend", value: "Go 1.24+ · Gin · pgx/v5 · go-redis/v9 · JWT · bcrypt" },
      {
        label: "AI",
        value:
          "Official Anthropic Go SDK; works with Anthropic Messages–compatible services such as DeepSeek, plus an offline engine fallback",
      },
      {
        label: "Storage",
        value: "PostgreSQL 16 · Redis 7 · local disk (default) or MinIO S3 (optional)",
      },
      { label: "Tooling", value: "pnpm workspaces · embedded SQL migrations · Docker Compose" },
    ],
  },
  faq: {
    eyebrow: "FAQ",
    title: "Questions, answered plainly",
    intro: "Direct answers on licensing, offline fallbacks, photo metadata and self-hosting.",
    items: [
      {
        question: "What is Photrail?",
        answer:
          "Photrail (影迹) is an open-source web platform built around AI travel guides, route planning and photo sharing. Enter a city, days and a budget to generate a day-by-day itinerary, connect 2–12 sights on a map with transport estimates, and publish photo, video and photo-text journals that keep the original files and EXIF metadata intact.",
      },
      {
        question: "Do I need API keys to try Photrail?",
        answer:
          "No. Without an AI key, AMap JS key or AMap Web Services key, Photrail falls back to a built-in offline guide engine, a numbered schematic map and a local distance model, so every core feature works end to end. Add keys to connect Claude or any Anthropic Messages–compatible model such as DeepSeek, and real route planning from AMap.",
      },
      {
        question: "Do filters and watermarks remove the original photo or EXIF?",
        answer:
          "No. The filtered image is used for display while the original file is stored separately and parsed for camera, lens, aperture, shutter, ISO, focal length, capture time and GPS. The 20 Leica- and Hasselblad-style watermarks are overlaid only in the presentation layer and never modify media files.",
      },
      {
        question: "How do I run or self-host Photrail?",
        answer:
          "It is a pnpm monorepo requiring Docker Desktop, Node 22+ and pnpm. Run ./scripts/bootstrap.sh to set up the Go toolchain, dependencies, PostgreSQL / Redis and builds, then pnpm dev to start the Go API (:8080) and frontend (:5173) together. The demo account is traveler@photrail.app with password demo1234.",
      },
      {
        question: "Which languages and themes does Photrail support?",
        answer:
          "The interface switches between Simplified Chinese and English, and this site is available as two separate language pages. Day and dark themes are available, can follow the system preference, and apply before first paint to avoid flashing.",
      },
      {
        question: "What stack is Photrail built on?",
        answer:
          "The frontend uses React 18, Vite 6, TypeScript, TanStack Query and Tailwind CSS 4; the backend uses Go 1.24+, Gin, PostgreSQL 16 and Redis 7; AI runs through the official Anthropic Go SDK with an offline engine fallback; maps use the AMap JS API, and storage supports local disk or MinIO S3.",
      },
    ],
  },
  footer: {
    ctaTitle: "Ready to light up your next journey?",
    ctaBody:
      "Photrail is open source under the MIT License. Stars, issues and contributions are always welcome.",
    githubCta: "View on GitHub",
    readmeCta: "Read the README",
    links: [
      { label: "GitHub", href: REPO_URL },
      { label: "Issues", href: `${REPO_URL}/issues` },
      { label: "README", href: `${REPO_URL}/blob/master/README.md` },
      { label: "License", href: `${REPO_URL}/blob/master/LICENSE` },
    ],
    license: "MIT License",
    copyright: "© 2026 Photrail",
  },
};

export const CONTENT: Record<Locale, SiteContent> = {
  "zh-CN": CONTENT_ZH,
  en: CONTENT_EN,
};

export function readmeUrl(locale: Locale): string {
  return locale === "en" ? `${REPO_URL}/blob/master/README.md` : `${REPO_URL}/blob/master/README.zh-CN.md`;
}
