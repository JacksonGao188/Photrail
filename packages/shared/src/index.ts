// 影迹 Photrail — 前端 / 后端共享的类型与常量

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
  /**
   * 相机品牌：空串表示「无品牌」。为「无品牌」时渲染层不叠加任何品牌角标，
   * 输出与新增该字段之前完全一致；选了品牌才在照片角落多画一枚自绘简标。
   */
  cameraBrand: CameraBrand;
  /**
   * 品牌位的显示样式：logo 只画品牌 logo 图标，logo-text 是图标 + 品牌名，
   * text 是纯文字。缺省（旧接口回包）按 logo 处理。
   */
  cameraBrandMark?: CameraBrandMark;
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

/**
 * 水印的相机品牌：空字符串表示「无品牌」（默认值，输出与旧版本一致）。
 * 接口与数据库都只认这里列出的取值（严格小写），传 'Canon' / 'canon ' 之类会拿到
 * 400 invalid_camera_brand，不做大小写与空格纠错，避免脏值进库。
 * 品牌标识由渲染层用自绘 SVG 简标实现，不引入任何第三方商标图片资源。
 */
export type CameraBrand =
  | ""
  | "canon"
  | "nikon"
  | "sony"
  | "fujifilm"
  | "leica"
  | "dji"
  | "apple";

/** 顺序即下拉框展示顺序；空串单独作为「无品牌」选项排在最前 */
export const CAMERA_BRAND_OPTIONS: { id: CameraBrand; label: string }[] = [
  { id: "", label: "无品牌" },
  { id: "canon", label: "Canon" },
  { id: "nikon", label: "Nikon" },
  { id: "sony", label: "Sony" },
  { id: "fujifilm", label: "Fujifilm" },
  { id: "leica", label: "Leica" },
  { id: "dji", label: "DJI" },
  { id: "apple", label: "Apple" },
];

/** 品牌白名单校验：只有 CAMERA_BRAND_OPTIONS 里的机器值合法（含「无品牌」空串） */
export function isCameraBrand(value: unknown): value is CameraBrand {
  return typeof value === "string" && CAMERA_BRAND_OPTIONS.some((option) => option.id === value);
}

/** 把品牌机器值转成展示文案（canon → Canon），「无品牌」与未知值返回空串 */
export function cameraBrandLabel(value: string | null | undefined): string {
  return CAMERA_BRAND_OPTIONS.find((option) => option.id === value && option.id !== "")?.label ?? "";
}

/**
 * 推断得到的品牌线索机器值只有落在前端品牌白名单（6 个有自绘 logo 的品牌）内
 * 才可作为 CameraBrand 返回；panasonic / olympus / ricoh 等其它线索一律降级为
 * 空串，由渲染层回落到用户手动品牌或「无品牌」。
 */
function toWhitelistedBrand(key: string): CameraBrand {
  return CAMERA_BRAND_OPTIONS.some((option) => option.id !== "" && option.id === key)
    ? (key as CameraBrand)
    : "";
}

/** 照片 EXIF 机型名 → 品牌线索机器值（string，最终经 toWhitelistedBrand 过滤）；只列各品牌机的典型形态 */
const CAMERA_BRAND_MODEL_PATTERNS: [RegExp, string][] = [
  [/^eos|^powershot|^ixus|^rebel/i, "canon"],
  [/^d\d{3,4}\b|^z\s?\d/i, "nikon"],
  [/^ilce|^\u03b1\d|^a\d{4}|^a7|^a9|^zv-|^dsc-([hw]x|rx)/i, "sony"],
  [/^x-?(t|e|s|h|pro|100|30)|^gfx|^finepix|^x100/i, "fujifilm"],
  [/^dmc|^dc-|^lumix|^s\d{3}$/i, "panasonic"],
  [/^m(\d|[ \u00a0])|^q(\d|[ \u00a0])|^sl\b|^cl\b|^d-lux|^v-lux|^leica/i, "leica"],
  [/^mavic|^air\b|^mini\b|^phantom|^fpv|^avata|^neo\b|^osmo/i, "dji"],
];

/** 照片文件名 → 品牌线索机器值（string，最终经 toWhitelistedBrand 过滤）：只认各品牌相机的出厂默认命名前缀 */
const CAMERA_BRAND_FILENAME_PATTERNS: [RegExp, string][] = [
  [/^img[_-]?\d{4}/i, "canon"],
  [/^dscn\d{3,}|^dsc[_-]\d{3,}/i, "nikon"],
  [/^dsc0?\d{4}/i, "sony"],
  [/^dscf\d{4}/i, "fujifilm"],
  [/^p\d{7,}|^p\d{6}[a-z]\d{4}/i, "panasonic"],
  [/^l\d{6}/i, "leica"],
  [/^dji_?\d{4}|^djic?\d{4}/i, "dji"],
  [/^g?[hs]?x\d{6}\b/i, "sony"],
];

/**
 * 从照片线索（EXIF Make / Model / 文件名）推断内置品牌机器值，
 * 给「照片 EXIF 缺 Make 或无 EXIF」的场景兕底：
 * 1. Make 优先（大小写 / 空白不敏感，含 NIKON CORPORATION 等公司后缀写法）；
 * 2. Make 未命中时用 Model 推断（EOS → canon、ILCE → sony、Mavic → dji 等）；
 * 3. 都没有时用文件名推断（DJI_0301 → dji、DSCF1234 → fujifilm、IMG_1234 → canon 等）。
 * 全部线索都无法识别时返回空串，调用方按「无品牌」降级。
 */
export function inferCameraBrand(input: {
  make?: string | null;
  model?: string | null;
  filename?: string | null;
}): CameraBrand {
  const make = (input.make ?? "").trim();
  if (make) {
    const lower = make.toLowerCase().replace(/\s+/g, " ");
    const direct = CAMERA_BRAND_OPTIONS.find(
      (option) => option.id !== "" && (option.id === lower || lower.startsWith(option.id + " ")),
    );
    if (direct) return direct.id;
    // 公司后缀噪音词：NIKON CORPORATION / OM Digital Solutions / RICOH IMAGING 等
    const stripped = lower.replace(
      /\s+(corporation|kabushikigaisha|imaging|solutions|optical|digital|canada|inc\.?|co\.?,? ltd\.?|ltd\.?|gmbh)$/, 
      "",
    );
    const byPrefix = CAMERA_BRAND_OPTIONS.find(
      (option) => option.id !== "" && (option.id === stripped || stripped.startsWith(option.id + " ")),
    );
    if (byPrefix) return byPrefix.id;
    // 常见别名：Make 写成公司名 / 老商标（不逐个进白名单，只在推断时兜底）
    const aliases: [RegExp, string][] = [
      [/^fuji\b/i, "fujifilm"],
      [/^om digital/i, "olympus"],
      [/^ricoh/i, "ricoh"],
      [/^pentax/i, "pentax"],
      [/^hasselblad/i, "hasselblad"],
      [/^gopro/i, "gopro"],
      [/^apple/i, "apple"],
    ];
    for (const [pattern, brand] of aliases) {
      if (pattern.test(lower)) return toWhitelistedBrand(brand);
    }
  }
  const model = (input.model ?? "").trim();
  if (model) {
    // Model 里常带品牌前缀（"Canon EOS R5" / "SONY ILCE-7M4"）
    const byModelBrand = CAMERA_BRAND_OPTIONS.find(
      (option) => option.id !== "" && model.toLowerCase().startsWith(option.id),
    ) ?? CAMERA_BRAND_OPTIONS.find(
      (option) => option.id !== "" && model.toLowerCase().startsWith(option.label.toLowerCase()),
    );
    if (byModelBrand) return byModelBrand.id;
    for (const [pattern, brand] of CAMERA_BRAND_MODEL_PATTERNS) {
      if (pattern.test(model)) return toWhitelistedBrand(brand);
    }
  }
  const filename = (input.filename ?? "").replace(/\.[^.]+$/, "").trim();
  if (filename) {
    for (const [pattern, brand] of CAMERA_BRAND_FILENAME_PATTERNS) {
      if (pattern.test(filename)) return toWhitelistedBrand(brand);
    }
  }
  return "";
}

/**
 * 品牌位的显示样式（与后端 camera_brand_mark 字段、migration 018 的 CHECK 约束一一对应）：
 * - logo：只画品牌 logo 图标，与品牌名文字区分，最克制的形态（默认）
 * - logo-text：品牌 logo 图标在前、品牌名文字在后
 * - text：只写品牌名文字、不加图标（新增能力之前的旧形态）
 */
export type CameraBrandMark = "logo" | "logo-text" | "text";

/** 品牌位默认样式：logo 图标最像相机原厂水印，也是缺省值 */
export const DEFAULT_CAMERA_BRAND_MARK: CameraBrandMark = "logo";

/** 顺序即设置页展示顺序；三档互斥，不设「空」选项 */
export const CAMERA_BRAND_MARK_OPTIONS: {
  id: CameraBrandMark;
  label: string;
  description: string;
}[] = [
  { id: "logo", label: "仅 logo", description: "只画品牌 logo 图标，最克制" },
  { id: "logo-text", label: "logo + 文字", description: "图标在前，品牌名文字在后" },
  { id: "text", label: "仅文字", description: "只写品牌名文字，不加图标" },
];

/** 品牌位样式白名单校验：只接受 logo / logo-text / text */
export function isCameraBrandMark(value: unknown): value is CameraBrandMark {
  return typeof value === "string" && CAMERA_BRAND_MARK_OPTIONS.some((option) => option.id === value);
}

/** 把样式值归一化到白名单内的默认值（logo），旧回包 / 脏值都回落到 logo */
export function normalizeCameraBrandMark(value: string | null | undefined): CameraBrandMark {
  return isCameraBrandMark(value) ? value : DEFAULT_CAMERA_BRAND_MARK;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  /** 性别：male 男 / female 女 / 空串未设置 */
  gender?: Gender;
  /** 相机品牌水印：空串（或缺失）= 无品牌，渲染层不加品牌角标 */
  cameraBrand?: CameraBrand;
  /** 品牌位显示样式：logo / logo-text / text，缺失按 logo */
  cameraBrandMark?: CameraBrandMark;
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
  /**
   * 照片 EXIF 中识别出的相机品牌（canon / nikon / ...，上传时由服务端 ExtractExif 写入；
   * HEIC 等服务端解析不了的格式由前端 exifr 解析后补充）。水印品牌角标优先用它，
   * 让「带品牌 EXIF 的照片」直接显示对应品牌 logo，不再只依赖用户手动选择。
   */
  cameraBrand?: CameraBrand;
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
 * 水印的设计系别：照片水印模块（REQ-124）的模版按设计语言分成徕卡系与哈苏系两组，
 * 设置页也按它分组预览，一套模版只属于一个系别，不允许混排。
 * - leica（徕卡系）：细体无衬线 / 衬线混排、极紧字距、左下角或右下角留白区，
 *   两行结构（机型 + 光圈 / 快门 / ISO），可选一枚克制的红点；
 * - hasselblad（哈苏系）：居中或右下的极简排版、细分隔线、大写字母宽字距（tracking 拉大）、
 *   参数用斜杠分隔，整体低对比（白 80% / 黑 60%），禁止厚重阴影与描边。
 * none 是「不添加水印」开关项，不属于任何一个系别。
 */
export type WatermarkFamily = "leica" | "hasselblad" | "none";

/**
 * 水印模版的版式：前端 <Watermark> 按它选择一套排版，后端的模版列表接口下发同一个值。
 * 版式与系别一一对应（leica-* 只出现在徕卡系，hasselblad-* 只出现在哈苏系），
 * 各套版式互不重复，逐套切换时视觉差异一眼可辨。
 */
export type WatermarkLayout =
  // ── 徕卡系：留白区 + 机型 / 参数两行 + 极紧字距 ──
  /** 徕卡 · 落款：左下角三行，机型前一枚克制红点，参数用中点分隔的衬线斜体 */
  | "leica-signature"
  /** 徕卡 · 刻线：右下角，衬线机型压住一条发丝刻线，等宽参数紧随其下 */
  | "leica-rule"
  /** 徕卡 · 素白：左下角两行，无红点无线条，字距压到最紧 */
  | "leica-plain"
  /** 徕卡 · 侧签：左侧竖排三列（机型 / 参数 / 版权），底部一枚红点 */
  | "leica-side"
  /** 徕卡 · 夹签：左下角，机型与参数左右分列，被上下两条发丝线夹住 */
  | "leica-bracket"
  /** 徕卡 · 画框：四边内嵌一条发丝细框，机型与参数落在框内左下角 */
  | "leica-frame"
  /** 徕卡 · 对角：机型与一枚红点在左上角，参数与版权在右下角，沿对角线呼应 */
  | "leica-diagonal"
  /** 徕卡 · 等宽：左下角两行等宽字，参数收在方括号里，版权行首一道横线 */
  | "leica-mono"
  /** 徕卡 · 底栏：底部通栏一条发丝线，线上机型左、参数右，版权在线下右对齐 */
  | "leica-footer"
  /** 徕卡 · 角标：右上角，机型与参数上下两行，右侧一根发丝竖线收边 */
  | "leica-mark"
  // ── 哈苏系：居中 / 右下 + 细分隔线 + 大写宽字距 + 斜杠分隔参数 ──
  /** 哈苏 · 中轴：底部居中，机型 / 细分隔线 / 斜杠参数 / 版权 */
  | "hasselblad-center"
  /** 哈苏 · 右下：右下角右对齐三行，不加任何分隔线 */
  | "hasselblad-corner"
  /** 哈苏 · 铭条：左下角，文字左侧一条竖向细分隔线 */
  | "hasselblad-rail"
  /** 哈苏 · 单行：底部居中一行，机型与参数全部用斜杠串起 */
  | "hasselblad-inline"
  /** 哈苏 · 分栏：右下角，机型与参数用一条竖向细线分成两栏 */
  | "hasselblad-pair"
  /** 哈苏 · 双行：底部居中，机型 / 参数 / 一条横贯细线 / 版权，线在参数之后 */
  | "hasselblad-duo"
  /** 哈苏 · 索引：右下角右对齐，每行行首一枚小中点，逐行缩窄 */
  | "hasselblad-index"
  /** 哈苏 · 细框：右下角一圈发丝细框，机型与斜杠参数收在框内 */
  | "hasselblad-box"
  /** 哈苏 · 图注：底部居中，无分隔线，参数与版权斜杠连成一行、字号收小 */
  | "hasselblad-caption"
  /** 哈苏 · 名录：左上角左对齐，机型在上，参数与版权逐行以短横线起头 */
  | "hasselblad-ledger"
  /** 不添加水印 */
  | "none";

export interface WatermarkTemplate {
  id: string;
  name: string;
  description: string;
  /** 设计系别：徕卡系 / 哈苏系 / 关闭（none），设置页按它分组预览 */
  family: WatermarkFamily;
  /** 版式，决定水印组件渲染哪一套排版 */
  layout: WatermarkLayout;
  /** 深色照片上的主文字色（渲染层再按层级压透明度） */
  ink: string;
  /** 浅色照片上的主文字色：与 ink 成对，同一套模版在深底 / 浅底上都能用 */
  inkOnLight: string;
  /** 强调色：红点 / 发丝刻线这类极少量装饰的颜色，设置页的色点也用它 */
  accent: string;
}

/** 默认模版 id：新用户 / 未知 id（历史数据、已下线模版）的兜底值，与后端 defaultWatermarkID 一致 */
export const DEFAULT_WATERMARK_TEMPLATE_ID = "classic";

// 系统支持的水印模板（前端渲染，后端校验 ID；模版列表由 GET /api/watermarks/templates 下发）。
// 设计模版按徕卡系 / 哈苏系两组各自延展，id 只增不删，旧 id 一条都没改：
// classic / film / minimal / badge 是 REQ-124 的原有 id，postcard / ticket / frame / ribbon / hud
// 是后续追加的 id；徕卡系又追加 silhouette / diagonal / mono / footer / mark，
// 哈苏系又追加 square / axis / column / plinth / caption / ledger；id 只增不删。
// 已保存的配置照旧可用，只是渲染出的版式换成了新设计；none 仍是「不添加水印」开关项。
export const WATERMARK_TEMPLATES: WatermarkTemplate[] = [
  // ── 徕卡系：细体无衬线 / 衬线混排、极紧字距、左下或右下留白区 ──
  {
    id: "classic",
    name: "徕卡 · 银盐落款",
    description: "左下角三行落款：机型、光圈 / 快门 / ISO、版权，机型前一枚克制红点",
    family: "leica",
    layout: "leica-signature",
    ink: "#FAF8F4",
    inkOnLight: "#1B1917",
    accent: "#D0201D",
  },
  {
    id: "film",
    name: "徕卡 · 机背刻线",
    description: "右下角：衬线机型压在一条发丝刻线上，等宽参数与版权紧随其下",
    family: "leica",
    layout: "leica-rule",
    ink: "#F1E8D8",
    inkOnLight: "#2A231B",
    accent: "#C9A87C",
  },
  {
    id: "minimal",
    name: "徕卡 · 素白双行",
    description: "左下角两行白字，无红点无线条，机型字号最大、字距压到最紧",
    family: "leica",
    layout: "leica-plain",
    ink: "#FFFFFF",
    inkOnLight: "#101010",
    accent: "#9C9A94",
  },
  {
    id: "badge",
    name: "徕卡 · 竖排侧签",
    description: "左侧竖排三列：机型 / 参数 / 版权并排，底部一枚小红点",
    family: "leica",
    layout: "leica-side",
    ink: "#F6F1E7",
    inkOnLight: "#232019",
    accent: "#C0332B",
  },
  {
    id: "postcard",
    name: "徕卡 · 双线夹签",
    description: "左下角：机型与参数左右分列，被上下两条发丝线夹住",
    family: "leica",
    layout: "leica-bracket",
    ink: "#FBF6EB",
    inkOnLight: "#33291E",
    accent: "#B4A88F",
  },
  {
    id: "silhouette",
    name: "徕卡 · 发丝画框",
    description: "四边内嵌一条发丝细框，机型与参数落在框内左下角，画面自带取景感",
    family: "leica",
    layout: "leica-frame",
    ink: "#F5F2EC",
    inkOnLight: "#1F1D1A",
    accent: "#E0DCD2",
  },
  {
    id: "diagonal",
    name: "徕卡 · 对角双签",
    description: "机型与一枚红点在左上角，参数与版权在右下角，沿对角线呼应",
    family: "leica",
    layout: "leica-diagonal",
    ink: "#F8F4EA",
    inkOnLight: "#1D1A16",
    accent: "#D62B22",
  },
  {
    id: "mono",
    name: "徕卡 · 等宽铭牌",
    description: "左下角两行等宽字：机型大写，参数收在方括号里，版权行首一道短横线",
    family: "leica",
    layout: "leica-mono",
    ink: "#EFEDE8",
    inkOnLight: "#191817",
    accent: "#8E8B85",
  },
  {
    id: "footer",
    name: "徕卡 · 底栏双分",
    description: "底部通栏一条发丝线：线上机型左对齐、参数右对齐，版权在线下右侧",
    family: "leica",
    layout: "leica-footer",
    ink: "#F3EFE6",
    inkOnLight: "#221F1A",
    accent: "#C8BFA8",
  },
  {
    id: "mark",
    name: "徕卡 · 右上角标",
    description: "右上角两行：机型与参数右对齐，一根发丝竖线在右侧收边，版权省略",
    family: "leica",
    layout: "leica-mark",
    ink: "#FBF8F2",
    inkOnLight: "#171513",
    accent: "#D4423A",
  },
  // ── 哈苏系：居中或右下极简、细分隔线、大写宽字距、斜杠分隔参数、低对比 ──
  {
    id: "ticket",
    name: "哈苏 · 中轴铭文",
    description: "底部居中：大写机型、一条细分隔线、斜杠分隔的参数与版权",
    family: "hasselblad",
    layout: "hasselblad-center",
    ink: "#E8E6E1",
    inkOnLight: "#1A1A1A",
    accent: "#C7C1B4",
  },
  {
    id: "frame",
    name: "哈苏 · 右下极简",
    description: "右下角右对齐三行：机型在上，斜杠参数与版权在下，不加分隔线",
    family: "hasselblad",
    layout: "hasselblad-corner",
    ink: "#EDEBE6",
    inkOnLight: "#212121",
    accent: "#D9D5CC",
  },
  {
    id: "ribbon",
    name: "哈苏 · 竖线铭条",
    description: "左下角：文字左侧一条竖向细分隔线，机型 / 参数 / 版权三行依次收窄",
    family: "hasselblad",
    layout: "hasselblad-rail",
    ink: "#E4E1DA",
    inkOnLight: "#272727",
    accent: "#B6AF9F",
  },
  {
    id: "hud",
    name: "哈苏 · 单行斜杠",
    description: "底部居中单行：机型与参数全部用斜杠串起，版权收窄一号",
    family: "hasselblad",
    layout: "hasselblad-inline",
    ink: "#EAE8E3",
    inkOnLight: "#1E1E1E",
    accent: "#CFC8BA",
  },
  {
    id: "square",
    name: "哈苏 · 分栏铭牌",
    description: "右下角：机型与参数用一条竖向细线分成两栏，版权在下方",
    family: "hasselblad",
    layout: "hasselblad-pair",
    ink: "#E7E4DE",
    inkOnLight: "#242424",
    accent: "#A8A192",
  },
  {
    id: "axis",
    name: "哈苏 · 线上双行",
    description: "底部居中：机型、斜杠参数、一条横贯细线、版权，细线落在参数之后",
    family: "hasselblad",
    layout: "hasselblad-duo",
    ink: "#ECEAE4",
    inkOnLight: "#1C1C1C",
    accent: "#C2BCAE",
  },
  {
    id: "column",
    name: "哈苏 · 索引条目",
    description: "右下角右对齐：机型 / 参数 / 版权逐行列出，每行行首一枚小中点",
    family: "hasselblad",
    layout: "hasselblad-index",
    ink: "#E3E0D9",
    inkOnLight: "#292929",
    accent: "#ADA79A",
  },
  {
    id: "plinth",
    name: "哈苏 · 细框铭牌",
    description: "右下角一圈发丝细框：框内机型与斜杠参数上下两行，宽字距低对比",
    family: "hasselblad",
    layout: "hasselblad-box",
    ink: "#E6E3DC",
    inkOnLight: "#1B1B1B",
    accent: "#BCB5A6",
  },
  {
    id: "caption",
    name: "哈苏 · 居中图注",
    description: "底部居中两行：机型在上，参数与版权用斜杠连成一行、字号收小，不加分隔线",
    family: "hasselblad",
    layout: "hasselblad-caption",
    ink: "#EEECE7",
    inkOnLight: "#232323",
    accent: "#D2CCBF",
  },
  {
    id: "ledger",
    name: "哈苏 · 左上名录",
    description: "左上角左对齐：机型在上，参数与版权逐行以一道短横线起头，逐行缩窄",
    family: "hasselblad",
    layout: "hasselblad-ledger",
    ink: "#E1DED7",
    inkOnLight: "#262626",
    accent: "#A49D8E",
  },
  {
    id: "none",
    name: "不添加水印",
    description: "保持照片原始构图",
    family: "none",
    layout: "none",
    ink: "#78716C",
    inkOnLight: "#78716C",
    accent: "#78716C",
  },
];

/** 按系别取模版：设置页按徕卡系 / 哈苏系分组渲染，顺序即 WATERMARK_TEMPLATES 里的顺序 */
export function watermarkTemplatesByFamily(family: Exclude<WatermarkFamily, "none">): WatermarkTemplate[] {
  return WATERMARK_TEMPLATES.filter((template) => template.family === family);
}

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
 * 主题色（明 / 暗两态；「跟随系统」由前端按系统外观解析为其中之一）。
 * 前端据此切换 <html> 类名与 CSS 变量，后端据此校验主题取值，
 * 两端共用同一份定义，避免新增主题时只改一侧。
 */
export type ThemeId = "light" | "dark";

export interface ThemeOption {
  id: ThemeId;
  /** 开关上的短文案 */
  label: string;
  /** English short label */
  labelEn: string;
  /** 完整名称，用于无障碍文案 */
  name: string;
  /** English full name */
  nameEn: string;
  /** <html> 上的类名，样式表据此覆盖 CSS 变量 */
  className: string;
  /** 浏览器地址栏 / 状态栏颜色 */
  color: string;
}

export const THEMES: ThemeOption[] = [
  { id: "light", label: "白日", labelEn: "Day", name: "白日模式", nameEn: "Day mode", className: "theme-light", color: "#fafafa" },
  { id: "dark", label: "暗黑", labelEn: "Dark", name: "暗黑模式", nameEn: "Dark mode", className: "dark", color: "#000000" },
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
  /** English display name */
  nameEn: string;
  /** CSS/canvas filter 字符串 */
  css: string;
  /** 叠加色，用于 canvas 着色层 */
  overlay?: string;
  overlayAlpha?: number;
}

// 仿 Instagram 的滤镜预设（自研实现）
export const PHOTO_FILTERS: PhotoFilter[] = [
  { id: "original", name: "原图", nameEn: "Original", css: "none" },
  { id: "sunset", name: "落日", nameEn: "Sunset", css: "saturate(1.25) contrast(1.08) brightness(1.05) sepia(0.12)", overlay: "#ff7a45", overlayAlpha: 0.08 },
  { id: "film", name: "胶片", nameEn: "Film", css: "contrast(1.12) saturate(0.82) sepia(0.18) brightness(1.02)", overlay: "#d9a066", overlayAlpha: 0.1 },
  { id: "mono", name: "黑白", nameEn: "B&W", css: "grayscale(1) contrast(1.15) brightness(1.02)" },
  { id: "fade", name: "褪色", nameEn: "Fade", css: "saturate(0.72) contrast(0.92) brightness(1.08)" },
  { id: "cool", name: "冷调", nameEn: "Cool", css: "saturate(1.1) contrast(1.05) brightness(1.02) hue-rotate(-8deg)", overlay: "#4a90d9", overlayAlpha: 0.07 },
  { id: "forest", name: "森林", nameEn: "Forest", css: "saturate(1.15) contrast(1.06) hue-rotate(8deg) brightness(0.98)", overlay: "#2f5d3a", overlayAlpha: 0.08 },
  { id: "tealorange", name: "青橙", nameEn: "Teal & Orange", css: "saturate(1.35) contrast(1.12) hue-rotate(-4deg)", overlay: "#0f766e", overlayAlpha: 0.08 },
  { id: "warm", name: "暖阳", nameEn: "Warm", css: "sepia(0.22) saturate(1.2) contrast(1.04) brightness(1.04)" },
  { id: "crisp", name: "清透", nameEn: "Crisp", css: "saturate(1.08) contrast(1.1) brightness(1.06)" },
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

/** English display labels keyed by the canonical (Chinese) interest value sent to the API */
export const INTEREST_OPTIONS_EN: Record<string, string> = {
  "人文古迹": "History & Culture",
  "自然风光": "Nature",
  "城市地标": "City Landmarks",
  "艺术街区": "Art Districts",
  "美食街区": "Food Streets",
  "博物馆": "Museums",
  "海岛": "Islands",
  "宗教": "Religious Sites",
  "摄影": "Photography",
  "亲子": "Family",
};

export const PACE_OPTIONS: { id: Pace; label: string; labelEn: string; hint: string; hintEn: string }[] = [
  { id: "relaxed", label: "松弛", labelEn: "Relaxed", hint: "每天 2 个点，留足发呆时间", hintEn: "2 stops a day, plenty of time to linger" },
  { id: "balanced", label: "均衡", labelEn: "Balanced", hint: "每天 3 个点，经典节奏", hintEn: "3 stops a day, a classic pace" },
  { id: "intense", label: "暴走", labelEn: "Intense", hint: "每天 4 个点，尽可能多打卡", hintEn: "4 stops a day, see as much as possible" },
];

export const TRAVELER_TYPES = [
  { id: "solo", label: "独自旅行", labelEn: "Solo" },
  { id: "couple", label: "情侣出行", labelEn: "Couple" },
  { id: "family", label: "亲子家庭", labelEn: "Family" },
  { id: "friends", label: "朋友结伴", labelEn: "Friends" },
];

export const CITY_OPTIONS = ["北京", "上海", "杭州", "成都", "西安", "厦门"];

/** English display names keyed by the canonical city value */
export const CITY_OPTIONS_EN: Record<string, string> = {
  "北京": "Beijing",
  "上海": "Shanghai",
  "杭州": "Hangzhou",
  "成都": "Chengdu",
  "西安": "Xi'an",
  "厦门": "Xiamen",
};

export const ROUTE_PREFERENCES: { id: RoutePreference; label: string; labelEn: string; hint: string; hintEn: string }[] = [
  { id: "time", label: "省时间", labelEn: "Save time", hint: "优先减少通勤与折返", hintEn: "Minimize transfers and backtracking" },
  { id: "budget", label: "省钱", labelEn: "Save money", hint: "多用步行与公共交通", hintEn: "Prefer walking and public transit" },
  { id: "less-walk", label: "少走路", labelEn: "Less walking", hint: "优先接驳与直达", hintEn: "Prefer short transfers and direct routes" },
  { id: "photo", label: "拍照出片", labelEn: "Photogenic", hint: "把光线好的时段留给机位", hintEn: "Reserve good light for the best viewpoints" },
  { id: "family", label: "亲子友好", labelEn: "Family-friendly", hint: "减少换乘与长距离步行", hintEn: "Fewer transfers and long walks" },
  { id: "relaxed", label: "轻松慢游", labelEn: "Slow travel", hint: "留出休息与吃饭时间", hintEn: "Leave time to rest and eat" },
];

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number, locale?: string): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  const lang =
    locale ??
    (typeof document !== "undefined" && document.documentElement.lang
      ? document.documentElement.lang
      : "zh-CN");
  if (lang.startsWith("en")) {
    if (h <= 0) return `${m} min`;
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
  }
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
  /** 相机品牌水印：空串（或缺失）= 无品牌 */
  cameraBrand?: CameraBrand;
  /** 品牌位显示样式：logo / logo-text / text，缺失按 logo */
  cameraBrandMark?: CameraBrandMark;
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
