// 行迹 Trailog — 前端 / 后端共享的类型与常量

export type PostType = "photo" | "video" | "text" | "guide";
export type Visibility = "public" | "private";
export type TravelMode =
  // auto 表示由 AI 根据地点间距自动选择具体交通方式
  | "auto"
  | "walking"
  | "cycling"
  | "motorcycle"
  | "taxi"
  | "car"
  | "bus"
  | "boat"
  | "flight"
  // 旧数据兼容：driving ≈ 自驾，transit ≈ 公交/地铁
  | "driving"
  | "transit";

export type RoutePreference =
  | "budget"
  | "time"
  | "less-walk"
  | "photo"
  | "family"
  | "relaxed";
export type Pace = "relaxed" | "balanced" | "intense";

export interface WatermarkConfig {
  template: string;
  enabled: boolean;
}

/**
 * 单个用户的水印配置，对应 GET/PUT /api/watermarks/config。
 * gender 来自用户资料（male → 男 / female → 女，空串未设置），水印据此渲染性别；
 * 接口只下发机器值，中文文案由展示层的 genderLabel() 映射。
 */
export interface UserWatermarkConfig extends WatermarkConfig {
  gender: Gender;
}

/**
 * 性别：male 男 / female 女 / 空字符串表示未设置。
 * 接口与数据库都只认这三个值（严格小写），不做大小写 / 空格纠错，
 * 传 'MALE'、' male'、'男' 之类的值会拿到 400 invalid_gender。
 */
export type Gender = "male" | "female" | "";

// 顺序即展示顺序；空串单独作为「不公开 / 未设置」选项处理
export const GENDER_OPTIONS: { id: Gender; label: string }[] = [
  { id: "male", label: "男" },
  { id: "female", label: "女" },
];

/** 性别取值不可信（请求体 / 接口返回），只接受已知取值；不做归一化，避免和服务端校验不一致 */
export function isGender(value: unknown): value is Gender {
  return value === "male" || value === "female" || value === "";
}

/** 把性别转成中文文案（male → 男，female → 女），未设置时返回空串 */
export function genderLabel(value: string | null | undefined): string {
  return GENDER_OPTIONS.find((option) => option.id === value)?.label ?? "";
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  /** 性别：male 男 / female 女 / 空串未设置 */
  gender?: Gender;
  homeCity: string;
  watermarkTemplate: string;
  watermarkEnabled: boolean;
  followListsPublic?: boolean;
  /** 是否允许其他旅行者查看自己的足迹地图 */
  footprintsPublic?: boolean;
  createdAt: string;
  counts?: UserCounts;
  isFollowing?: boolean;
}

export interface Me extends PublicUser {
  email: string;
}

export interface UserCounts {
  posts: number;
  followers: number;
  following: number;
  likesReceived: number;
  guides: number;
  /** 带定位的公开旅记数量，也就是足迹地图上的打卡数 */
  footprints: number;
}

/** 足迹地图上的一个光点；点开后再按 id 拉取完整旅记。 */
export interface FootprintPoint {
  id: string;
  type: PostType;
  title: string;
  city: string;
  locationName: string;
  lat: number;
  lng: number;
  visibility: Visibility;
  coverUrl: string;
  mediaKind: "image" | "video" | "";
  likeCount: number;
  commentCount: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface FootprintStats {
  posts: number;
  cities: number;
  places: number;
  firstAt: string | null;
  lastAt: string | null;
}

export interface FootprintsResponse {
  user: PublicUser;
  isOwner: boolean;
  footprintsPublic: boolean;
  stats: FootprintStats;
  items: FootprintPoint[];
}

export interface POI {
  id: string;
  name: string;
  country: string;
  province: string;
  city: string;
  district: string;
  category: string;
  lat: number;
  lng: number;
  description: string;
  coverUrl: string;
  rating: number;
  ticketPrice: string;
  openingHours: string;
  bestSeason: string;
  tags: string[];
  photoCount?: number;
}

export interface ExifMeta {
  camera?: string;
  lens?: string;
  dateTaken?: string;
  iso?: string;
  aperture?: string;
  shutter?: string;
  focalLength?: string;
  software?: string;
  gpsLat?: number;
  gpsLng?: number;
  width?: number;
  height?: number;
}

export interface Media {
  id: string;
  kind: "image" | "video";
  url: string;
  /** 列表卡片使用的缩略图（长边 1280）；旧数据可能为空，回退到 url */
  thumbUrl?: string;
  originalUrl: string;
  /** 实况照片的动态片段（MOV）；有值时前端显示 LIVE 并支持播放 */
  liveVideoUrl?: string;
  width: number;
  height: number;
  durationSec: number;
  filter: string;
  exif: ExifMeta;
  sortOrder: number;
}

export interface Post {
  id: string;
  type: PostType;
  title: string;
  content: string;
  city: string;
  locationName: string;
  lat: number | null;
  lng: number | null;
  poi: POI | null;
  user: PublicUser;
  media: Media[];
  metadata: Record<string, unknown>;
  tags: string[];
  visibility: Visibility;
  likeCount: number;
  commentCount: number;
  saveCount: number;
  liked: boolean;
  saved: boolean;
  createdAt: string;
}

export interface Comment {
  id: string;
  content: string;
  user: PublicUser;
  /** 回复某条评论时记录父评论 ID，列表中仍按时间平铺展示 */
  parentId?: string;
  replyToUsername?: string;
  replyToDisplayName?: string;
  createdAt: string;
}

export interface GuideItem {
  time: string;
  title: string;
  poiName: string;
  lat?: number;
  lng?: number;
  description: string;
  cost: string;
  tips: string;
  category: string;
}

export interface GuideDay {
  day: number;
  theme: string;
  items: GuideItem[];
}

export interface BudgetItem {
  label: string;
  amount: number;
  note: string;
}

export interface GuideContent {
  summary: string;
  highlights: string[];
  days: GuideDay[];
  budgetBreakdown: BudgetItem[];
  packing: string[];
  tips: string[];
}

export interface GuideRequest {
  city: string;
  days: number;
  budget: number;
  interests: string[];
  pace: Pace;
  travelerType: string;
  extraNotes?: string;
}

export interface Guide {
  id?: string;
  /** 保存攻略时同步生成的动态 ID，便于在个人主页管理作品 */
  postId?: string;
  title: string;
  city: string;
  days: number;
  budget: number;
  interests: string[];
  content: GuideContent;
  generatedBy: "claude" | "deepseek" | "builtin";
  createdAt?: string;
  user?: PublicUser;
  post?: Post;
}

export interface Waypoint {
  name: string;
  lat: number;
  lng: number;
  poiId?: string;
  address?: string;
}

export interface RouteRequest {
  city?: string;
  title?: string;
  waypoints: Waypoint[];
  mode: TravelMode;
  optimize: boolean;
  preferences?: RoutePreference[];
  budget?: number;
  note?: string;
}

export interface RouteSuggestion {
  id: string;
  label: string;
  description: string;
  tradeoff?: string;
  mode?: TravelMode;
  preferences?: RoutePreference[];
}

export interface RouteSegment {
  from: string;
  to: string;
  mode: TravelMode;
  distanceMeters: number;
  durationSeconds: number;
  note?: string;
}

export interface RoutePlan {
  id?: string;
  /** 保存路线时同步生成的动态 ID，用于点赞、评论与转发 */
  postId?: string;
  title: string;
  city: string;
  mode: TravelMode;
  /** 是否由 AI 根据距离与偏好自动决定了主要交通方式 */
  aiMode?: boolean;
  waypoints: Waypoint[];
  polyline: string;
  distanceMeters: number;
  durationSeconds: number;
  summary: string;
  suggestedMode?: TravelMode;
  strategy?: string;
  suggestions?: RouteSuggestion[];
  segments?: RouteSegment[];
  tips?: string[];
  generatedBy?: string;
  createdAt?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface CitySummary {
  name: string;
  poiCount: number;
  postCount: number;
  coverUrl: string;
}

/** 景点选择器的地理树：国家 → 省/州 → 城市。 */
export interface RegionCity {
  name: string;
  poiCount: number;
}

export interface RegionProvince {
  name: string;
  poiCount: number;
  cities: RegionCity[];
}

export interface RegionCountry {
  name: string;
  poiCount: number;
  provinces: RegionProvince[];
}

/**
 * 水印模版的版式风格：前端 <Watermark> 按它选择一套排版，
 * 后端的模版列表接口下发同一个值，前后端因此不会各说各话。
 */
export type WatermarkLayout =
  /** 经典白边：白色卡纸边框 + 底边说明文字 */
  | "matte"
  /** 相机参数风：底部信息条，标注相机、镜头与拍摄参数 */
  | "camera"
  /** 极简文字叠印：画面角落直接叠字，无底衬 */
  | "type"
  /** 性别徽章风：圆形徽章展示性别（男 / 女）与署名 */
  | "gender-badge"
  /** 明信片邮戳：底部米色纸条 + 圆形邮戳，地名与日期像写信人落款 */
  | "postcard"
  /** 车票票根：底部票据条 + 虚线撕口，像登机牌票根 */
  | "ticket"
  /** 四角描边：只画四角 L 形细线 + 一行小字 */
  | "corner-frame"
  /** 斜角丝带：右上角斜拉的丝带，写着性别与署名 */
  | "ribbon"
  /** 取景器 HUD：四角刻度 + 等宽字体参数 */
  | "hud"
  /** 不添加水印 */
  | "none";

export interface WatermarkTemplate {
  id: string;
  name: string;
  description: string;
  /** 版式风格，决定水印组件渲染哪一套排版 */
  layout: WatermarkLayout;
  /** 强调色：边框、邮戳、丝带等装饰元素的主色 */
  accent: string;
  /** 模版默认主文字 / 线条色，渲染层按它上色 */
  ink: string;
}

/** 默认模版 id：新用户 / 未知 id（历史数据、已下线模版）的兜底值，与后端 defaultWatermarkID 一致 */
export const DEFAULT_WATERMARK_TEMPLATE_ID = "classic";

// 系统支持的水印模板（前端渲染，后端校验 ID；模版列表由 GET /api/watermarks/templates 下发）。
// 前 5 条是 REQ-124 的原有模版，id / 参数保持不变，已保存的旧配置照旧可用；
// 新增的 5 套模版追加在「不添加水印」之前，版式各不相同。
export const WATERMARK_TEMPLATES: WatermarkTemplate[] = [
  {
    id: "classic",
    name: "经典白边",
    description: "白色卡纸边框 + 底边说明文字，像一张刚冲印出来的相片",
    layout: "matte",
    accent: "#F4E9D8",
    ink: "#1F1C18",
  },
  {
    id: "film",
    name: "相机参数风",
    description: "底部黑色信息条，标注相机、镜头、ISO 与快门",
    layout: "camera",
    accent: "#E8C547",
    ink: "#E8C547",
  },
  {
    id: "minimal",
    name: "极简文字叠印",
    description: "右下角直接叠一行署名，不加任何底衬",
    layout: "type",
    accent: "#FFFFFF",
    ink: "#FFFFFF",
  },
  {
    id: "badge",
    name: "性别徽章风",
    description: "左上角圆形徽章，把性别（男 / 女）与署名做成个人印记",
    layout: "gender-badge",
    accent: "#E4572E",
    ink: "#FFFFFF",
  },
  {
    id: "postcard",
    name: "明信片邮戳",
    description: "底部米色纸条配一枚圆形邮戳，把城市与日期写成寄给自己的明信片",
    layout: "postcard",
    accent: "#C86B4A",
    ink: "#3F3128",
  },
  {
    id: "ticket",
    name: "车票票根",
    description: "底部票据条 + 虚线撕口，像一张随身带走的登机牌票根",
    layout: "ticket",
    accent: "#2F6F5E",
    ink: "#F2EFE6",
  },
  {
    id: "frame",
    name: "四角描边",
    description: "只画四角 L 形细线与一行小字，画面干净得像取景框",
    layout: "corner-frame",
    accent: "#F5F1E8",
    ink: "#FFFFFF",
  },
  {
    id: "ribbon",
    name: "斜角丝带",
    description: "右上角斜拉一条丝带，把性别（男 / 女）与署名绣在带上",
    layout: "ribbon",
    accent: "#7C5CBF",
    ink: "#FFFFFF",
  },
  {
    id: "hud",
    name: "取景器 HUD",
    description: "四角取景刻度 + 等宽字体参数，像相机取景器里的信息层",
    layout: "hud",
    accent: "#4DE1C1",
    ink: "#4DE1C1",
  },
  {
    id: "none",
    name: "不添加水印",
    description: "保持照片原始构图",
    layout: "none",
    accent: "#78716C",
    ink: "#78716C",
  },
];

/** 只读查询：未知 id（历史数据 / 脏值 / 已下线模版）回退到默认模版，渲染层不会拿到 undefined */
export function findWatermarkTemplate(id: string | null | undefined): WatermarkTemplate {
  return (
    WATERMARK_TEMPLATES.find((template) => template.id === id) ??
    WATERMARK_TEMPLATES.find((template) => template.id === DEFAULT_WATERMARK_TEMPLATE_ID) ??
    WATERMARK_TEMPLATES[0]
  );
}

/** 模版 ID 白名单校验，与后端 validWatermark 用同一份 id 列表 */
export function isWatermarkTemplateId(id: unknown): id is string {
  return typeof id === "string" && WATERMARK_TEMPLATES.some((template) => template.id === id);
}

/**
 * 主题色（五态）：浅色 → 暗夜 → 粉色 → 蓝色 → 黄色。
 * 前端据此切换 <html> 类名与 CSS 变量，后端据此校验主题取值，
 * 两端共用同一份定义，避免新增主题时只改一侧。
 */
export type ThemeId = "light" | "dark" | "pink" | "blue" | "yellow";

export interface ThemeOption {
  id: ThemeId;
  /** 开关上的短文案 */
  label: string;
  /** 完整名称，用于无障碍文案 */
  name: string;
  /** <html> 上的类名，样式表据此覆盖 CSS 变量 */
  className: string;
  /** 浏览器地址栏 / 状态栏颜色 */
  color: string;
}

// 顺序即切换顺序：浅色 → 暗夜 → 粉色 → 蓝色 → 黄色 → 浅色
export const THEMES: ThemeOption[] = [
  { id: "light", label: "浅色", name: "浅色模式", className: "theme-light", color: "#fafafa" },
  { id: "dark", label: "暗夜", name: "暗夜模式", className: "dark", color: "#000000" },
  { id: "pink", label: "粉色", name: "粉色模式", className: "theme-pink", color: "#fdf2f6" },
  { id: "blue", label: "蓝色", name: "蓝色模式", className: "theme-blue", color: "#f2f7fd" },
  { id: "yellow", label: "黄色", name: "黄色模式", className: "theme-yellow", color: "#fdf8e8" },
];

export const THEME_IDS: ThemeId[] = THEMES.map((theme) => theme.id);

/** 主题取值不可信（localStorage / 请求体），只接受已知主题 */
export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (THEME_IDS as string[]).includes(value);
}

export type PhotoFilterId =
  | "original"
  | "sunset"
  | "film"
  | "mono"
  | "fade"
  | "cool"
  | "forest"
  | "tealorange"
  | "warm"
  | "crisp";

export interface PhotoFilter {
  id: PhotoFilterId;
  name: string;
  /** CSS/canvas filter 字符串 */
  css: string;
  /** 叠加色，用于 canvas 着色层 */
  overlay?: string;
  overlayAlpha?: number;
}

// 仿 Instagram 的滤镜预设（自研实现）
export const PHOTO_FILTERS: PhotoFilter[] = [
  { id: "original", name: "原图", css: "none" },
  { id: "sunset", name: "落日", css: "saturate(1.25) contrast(1.08) brightness(1.05) sepia(0.12)", overlay: "#ff7a45", overlayAlpha: 0.08 },
  { id: "film", name: "胶片", css: "contrast(1.12) saturate(0.82) sepia(0.18) brightness(1.02)", overlay: "#d9a066", overlayAlpha: 0.1 },
  { id: "mono", name: "黑白", css: "grayscale(1) contrast(1.15) brightness(1.02)" },
  { id: "fade", name: "褪色", css: "saturate(0.72) contrast(0.92) brightness(1.08)" },
  { id: "cool", name: "冷调", css: "saturate(1.1) contrast(1.05) brightness(1.02) hue-rotate(-8deg)", overlay: "#4a90d9", overlayAlpha: 0.07 },
  { id: "forest", name: "森林", css: "saturate(1.15) contrast(1.06) hue-rotate(8deg) brightness(0.98)", overlay: "#2f5d3a", overlayAlpha: 0.08 },
  { id: "tealorange", name: "青橙", css: "saturate(1.35) contrast(1.12) hue-rotate(-4deg)", overlay: "#0f766e", overlayAlpha: 0.08 },
  { id: "warm", name: "暖阳", css: "sepia(0.22) saturate(1.2) contrast(1.04) brightness(1.04)" },
  { id: "crisp", name: "清透", css: "saturate(1.08) contrast(1.1) brightness(1.06)" },
];

export const INTEREST_OPTIONS = [
  "人文古迹",
  "自然风光",
  "城市地标",
  "艺术街区",
  "美食街区",
  "博物馆",
  "海岛",
  "宗教",
  "摄影",
  "亲子",
];

export const PACE_OPTIONS: { id: Pace; label: string; hint: string }[] = [
  { id: "relaxed", label: "松弛", hint: "每天 2 个点，留足发呆时间" },
  { id: "balanced", label: "均衡", hint: "每天 3 个点，经典节奏" },
  { id: "intense", label: "暴走", hint: "每天 4 个点，尽可能多打卡" },
];

export const TRAVELER_TYPES = [
  { id: "solo", label: "独自旅行" },
  { id: "couple", label: "情侣出行" },
  { id: "family", label: "亲子家庭" },
  { id: "friends", label: "朋友结伴" },
];

export const CITY_OPTIONS = ["北京", "上海", "杭州", "成都", "西安", "厦门"];

export const ROUTE_PREFERENCES: { id: RoutePreference; label: string; hint: string }[] = [
  { id: "time", label: "省时间", hint: "优先减少通勤与折返" },
  { id: "budget", label: "省钱", hint: "多用步行与公共交通" },
  { id: "less-walk", label: "少走路", hint: "优先接驳与直达" },
  { id: "photo", label: "拍照出片", hint: "把光线好的时段留给机位" },
  { id: "family", label: "亲子友好", hint: "减少换乘与长距离步行" },
  { id: "relaxed", label: "轻松慢游", hint: "留出休息与吃饭时间" },
];

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h <= 0) return `${m} 分钟`;
  return `${h} 小时 ${m} 分`;
}

/* ------------------------------ 私信 ------------------------------ */

export type MessageKind = "text" | "post" | "image" | "sticker" | "system";

export interface ChatPostAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  /** 性别：male 男 / female 女 / 空串未设置；聊天卡片的水印据此展示性别 */
  gender?: Gender;
  watermarkTemplate?: string;
  watermarkEnabled?: boolean;
}

/** 转发到聊天框的动态摘要；支持照片、视频、随笔与 AI 攻略/路线。 */
export interface ChatPostSnapshot {
  id: string;
  type: PostType;
  title: string;
  content: string;
  city: string;
  coverUrl: string;
  mediaKind?: "image" | "video";
  /** 攻略作品的详情页 ID */
  guideId?: string;
  /** 路线作品的详情页 ID */
  routeId?: string;
  author?: ChatPostAuthor;
  /** 与首页一致的媒体列表；旧消息可能只保存了 coverUrl */
  media?: Media[];
  /** 原始动态 metadata：封面模版、路线点、攻略天数 / 预算等 */
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

/** 引用回复时保存的被引用消息摘要，避免原消息删除后引用失效。 */
export interface ChatReplyRef {
  messageId: string;
  senderId: string;
  senderName: string;
  kind: MessageKind;
  body?: string;
  postTitle?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  kind: MessageKind;
  body: string;
  post?: ChatPostSnapshot;
  /** kind === "image" 时包含 { url, width, height }；kind === "sticker" 时包含 { stickerId }；
   *  引用回复时包含 { replyTo: ChatReplyRef } */
  metadata?: Record<string, unknown>;
  user?: PublicUser;
  createdAt: string;
}

export interface Conversation {
  id: string;
  kind: "direct" | "group";
  title?: string;
  members: PublicUser[];
  /** 单聊里的对方 */
  otherUser?: PublicUser;
  lastMessage?: ChatMessage;
  unread: number;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ AI 助手 ------------------------------ */

/** 一次工具调用摘要，用于展示 AI 做了什么。 */
export interface AIAssistantToolCall {
  name: string;
  input?: unknown;
  output?: string;
  error?: string;
}

export interface AIAssistantMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  metadata?: {
    provider?: "claude" | "deepseek" | "builtin" | string;
    toolCalls?: AIAssistantToolCall[];
    /** 任务失败时写入的错误说明，用于前端区分成功/失败通知 */
    error?: string;
  };
  createdAt: string;
}

export interface AIAssistantConversation {
  id: string;
  title: string;
  preview?: string;
  /** 置顶的会话排在列表最前 */
  pinned: boolean;
  /** 已开启只读分享 */
  shared: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 分享页返回的内容：只有标题与消息，不包含任何账号信息。 */
export interface AIAssistantSharedConversation {
  conversation: {
    title: string;
    createdAt: string;
    updatedAt: string;
  };
  items: AIAssistantMessage[];
}

/** 队列中的一次 AI 问答任务；完成后 Redis 数据删除，问答写入消息表。 */
export interface AIAssistantTask {
  id: string;
  conversationId: string;
  message: string;
  status: "queued" | "running";
  createdAt: string;
  updatedAt: string;
}

export type AIAssistantProvider = "deepseek" | "anthropic" | "compatible";

/** 平台不提供 API Key；这里只返回配置状态与掩码，永远不返回明文 Key。 */
export interface AIAssistantSettings {
  configured: boolean;
  provider: AIAssistantProvider | "";
  baseUrl: string;
  model: string;
  keyHint: string;
  updatedAt?: string;
}
