/**
 * 界面文案字典：目前支持简体中文（zh-CN）与英语（en）。
 * 公共与设置页文案在 coreZh / coreEn，各业务模块的文案拆分在 ./namespaces/* 并按命名空间合并。
 * 中英两份必须保持同一组 key（由 en 的 Record<MessageKey, string> 在编译期约束）。
 */
import { assistantMessages } from "./namespaces/assistant";
import { createMessages } from "./namespaces/create";
import { feedMessages } from "./namespaces/feed";
import { guideRouteMessages } from "./namespaces/guideRoute";
import { profileMessages } from "./namespaces/profile";
import { shellMessages } from "./namespaces/shell";

export type Locale = "zh-CN" | "en";

export const LOCALES: { id: Locale; label: string }[] = [
  { id: "zh-CN", label: "简体中文" },
  { id: "en", label: "English" },
];

export function isLocale(value: unknown): value is Locale {
  return value === "zh-CN" || value === "en";
}

const coreZh = {
  // 全局 / 外壳
  "brand.wordmark": "影迹",
  "common.onTheRoad": "在路上",
  "gender.unset": "不填写",
  "gender.male": "男",
  "gender.female": "女",
  "nav.home": "首页",
  "nav.explore": "发现",
  "nav.search": "搜索",
  "nav.messages": "消息",
  "nav.aiGuide": "AI 攻略",
  "nav.aiAssistant": "AI 助手",
  "nav.aiRoute": "AI 路线",
  "nav.create": "发布",
  "nav.footprints": "我的足迹",
  "nav.profile": "我的主页",
  "nav.mine": "我的",
  "nav.login": "登录",
  "nav.loginOrRegister": "登录 / 注册",
  "nav.settingsAria": "设置",
  "nav.homeAria": "影迹首页",
  "layout.close": "关闭",
  "layout.aiMenuAria": "AI 功能",
  "layout.closeAiMenu": "关闭 AI 菜单",
  "footer.tagline": "影迹 Photrail · AI 旅行攻略 × 路线规划 × 影像社交",
  "footer.destinations": "目的地",
  "footer.links": "关于 · 帮助 · 隐私 · 条款",
  "theme.label": "主题",
  "theme.light": "白日",
  "theme.dark": "暗黑",
  "theme.system": "跟随系统",

  // 设置页
  "settings.kicker": "个人空间",
  "settings.title": "个人空间设置",
  "settings.description": "选择对外展示时使用的照片水印模版。原图与 EXIF 元数据不会被修改。",
  "settings.save": "保存设置",
  "settings.saved": "资料与水印设置已保存",
  "settings.saveFailed": "保存失败",

  "settings.profile.title": "个人资料",
  "settings.avatar.label": "头像",
  "settings.avatar.hint": "支持 JPG / PNG / HEIC，上传后自动裁剪为正方形。",
  "settings.avatar.upload": "上传头像",
  "settings.avatar.uploading": "上传中…",
  "settings.avatar.remove": "移除头像",
  "settings.avatar.uploaded": "头像已上传，记得点击保存设置",
  "settings.avatar.chooseImage": "请选择图片文件",
  "settings.avatar.tooLarge": "图片不能超过 30MB",
  "settings.avatar.uploadFailed": "头像上传失败",
  "settings.displayName.label": "昵称",
  "settings.homeCity.label": "常驻城市",
  "settings.homeCity.placeholder": "例如：杭州",
  "settings.gender.label": "性别",
  "settings.gender.hint": "性别会展示在你的主页与名片上，选择「不填写」则不公开。",
  "settings.bio.label": "简介",
  "settings.bio.placeholder": "说说你喜欢的旅行方式…",
  "settings.bio.empty": "还没有写简介。",
  "settings.summary.unsetCity": "未设置常驻城市",
  "settings.summary.gender": "性别：{gender}",
  "settings.summary.unsetGender": "未设置性别",

  "settings.watermark.title": "照片水印模版",
  "settings.watermark.count": "{count} 套",
  "settings.watermark.enabled": "对外展示时启用水印",
  "settings.watermark.toneDarkDesc": "深色照片：水印用浅字",
  "settings.watermark.toneLightDesc": "浅色照片：水印用深字",
  "settings.watermark.toneDark": "深色底",
  "settings.watermark.toneLight": "浅色底",
  "settings.watermark.brand.title": "相机品牌角标",
  "settings.watermark.brand.withIcon": "照片角落叠加 {brand} logo 图标",
  "settings.watermark.brand.withIconText": "照片角落叠加 {brand} logo 图标 + 品牌名",
  "settings.watermark.brand.withText": "照片角落叠加 {brand} 品牌名文字",
  "settings.watermark.brand.none": "「无品牌」：照片角落不叠加任何标记",
  "settings.watermark.brand.label": "品牌",
  "settings.watermark.brand.aria": "相机品牌",
  "settings.watermark.brand.noBrand": "无品牌",
  "settings.watermark.brandMark.title": "品牌位只写文字",
  "settings.watermark.brandMark.titleLogo": "品牌位用自绘 logo 图标",
  "settings.watermark.brandMark.aria": "品牌标识样式",
  "settings.watermark.brandMark.logo": "仅 logo",
  "settings.watermark.brandMark.logoText": "logo + 文字",
  "settings.watermark.brandMark.text": "仅文字",
  "settings.watermark.brandMark.logoDesc": "只画品牌 logo 图标，最克制",
  "settings.watermark.brandMark.logoTextDesc": "图标在前，品牌名文字在后",
  "settings.watermark.brandMark.textDesc": "只写品牌名文字，不加图标",
  "settings.watermark.family.leica": "徕卡系",
  "settings.watermark.family.hasselblad": "哈苏系",
  "settings.watermark.family.leicaCaption": "细体无衬线 / 衬线混排 · 极紧字距 · 左下或右下留白 · 机型 + 参数两行",
  "settings.watermark.family.hasselbladCaption": "居中或右下极简 · 细分隔线 · 大写宽字距 · 参数用斜杠分隔 · 低对比",
  "settings.watermark.note": "模版、水印开关、相机品牌与品牌标识样式会立即保存，上面的预览、主页与信息流同步更新；水印只影响平台内的展示效果与导出图片，服务器始终保留未加水印的原图与完整 EXIF。20 套模版按设计语言分为徕卡系 10 套与哈苏系 10 套，若配置里的模版已下线会自动回退到默认模版（徕卡 · 银盐落款）。品牌位默认只画自绘 logo 简标，也可切成「logo + 文字」或「仅文字」；所有图形都是内联 SVG，不引用任何第三方商标图片资源。选「无品牌」时输出与未开启该能力前完全一致。",
  "settings.watermark.saved": "水印设置已保存",
  "settings.watermark.saveFailed": "水印设置保存失败",

  "settings.privacy.title": "隐私",
  "settings.privacy.followLists.title": "公开粉丝与关注列表",
  "settings.privacy.followLists.desc": "开启后，其他旅行者可以在你的主页点开查看粉丝和关注列表；关闭后仅你本人可以查看。",
  "settings.privacy.footprints.title": "公开我的足迹",
  "settings.privacy.footprints.desc": "开启后，其他旅行者可以从你的主页打开「我的足迹」世界地图，查看你点亮过的坐标；仅自己可见的旅记不会出现。",

  "settings.appearance.title": "外观",
  "settings.appearance.theme.title": "主题",
  "settings.appearance.theme.desc": "白日或暗黑固定外观，跟随系统则随设备的深浅色设置自动切换。",
  "settings.appearance.language.title": "语言",
  "settings.appearance.language.desc": "选择界面显示语言。",

  "settings.account.title": "账号",
  "settings.account.logout.desc": "退出后需要重新登录才能发布与互动。",
  "settings.account.logout.button": "退出登录",
  "settings.account.loggedOut": "已退出登录",

  "settings.preview.title": "对外展示预览",
  "settings.preview.subtitleBase": "其他旅行者看到的照片样式",
  "settings.preview.alt": "水印效果预览",
  "settings.preview.viewProfile": "查看我的主页",
  "settings.preview.footnote": "切模版或品牌后立即生效并已保存，预览、主页与导出图片使用的是同一套水印渲染逻辑。",
} as const;

const coreEn: Record<keyof typeof coreZh, string> = {
  "brand.wordmark": "Photrail",
  "common.onTheRoad": "On the road",
  "gender.unset": "Prefer not to say",
  "gender.male": "Male",
  "gender.female": "Female",
  "nav.home": "Home",
  "nav.explore": "Explore",
  "nav.search": "Search",
  "nav.messages": "Messages",
  "nav.aiGuide": "AI Guides",
  "nav.aiAssistant": "AI Assistant",
  "nav.aiRoute": "AI Routes",
  "nav.create": "Create",
  "nav.footprints": "Footprints",
  "nav.profile": "Profile",
  "nav.mine": "Me",
  "nav.login": "Log in",
  "nav.loginOrRegister": "Log in / Sign up",
  "nav.settingsAria": "Settings",
  "nav.homeAria": "Photrail home",
  "layout.close": "Close",
  "layout.aiMenuAria": "AI features",
  "layout.closeAiMenu": "Close AI menu",
  "footer.tagline": "Photrail · AI travel guides × route planning × photo sharing",
  "footer.destinations": "Destinations",
  "footer.links": "About · Help · Privacy · Terms",
  "theme.label": "Theme",
  "theme.light": "Day",
  "theme.dark": "Dark",
  "theme.system": "System",

  "settings.kicker": "Personal space",
  "settings.title": "Settings",
  "settings.description": "Choose the photo watermark template shown on your public posts. Original files and EXIF metadata are never modified.",
  "settings.save": "Save settings",
  "settings.saved": "Profile and watermark settings saved",
  "settings.saveFailed": "Save failed",

  "settings.profile.title": "Profile",
  "settings.avatar.label": "Avatar",
  "settings.avatar.hint": "JPG, PNG, or HEIC. Uploads are automatically cropped to a square.",
  "settings.avatar.upload": "Upload avatar",
  "settings.avatar.uploading": "Uploading…",
  "settings.avatar.remove": "Remove avatar",
  "settings.avatar.uploaded": "Avatar uploaded. Remember to save your settings.",
  "settings.avatar.chooseImage": "Please choose an image file",
  "settings.avatar.tooLarge": "Image must be 30 MB or smaller",
  "settings.avatar.uploadFailed": "Avatar upload failed",
  "settings.displayName.label": "Display name",
  "settings.homeCity.label": "Home city",
  "settings.homeCity.placeholder": "e.g. Hangzhou",
  "settings.gender.label": "Gender",
  "settings.gender.hint": "Gender appears on your profile and cards. Choose “Prefer not to say” to keep it private.",
  "settings.bio.label": "Bio",
  "settings.bio.placeholder": "Tell others how you like to travel…",
  "settings.bio.empty": "No bio yet.",
  "settings.summary.unsetCity": "No home city set",
  "settings.summary.gender": "Gender: {gender}",
  "settings.summary.unsetGender": "No gender set",

  "settings.watermark.title": "Photo watermark templates",
  "settings.watermark.count": "{count} templates",
  "settings.watermark.enabled": "Show watermark on public posts",
  "settings.watermark.toneDarkDesc": "Dark photo: light watermark text",
  "settings.watermark.toneLightDesc": "Light photo: dark watermark text",
  "settings.watermark.toneDark": "Dark tone",
  "settings.watermark.toneLight": "Light tone",
  "settings.watermark.brand.title": "Camera brand mark",
  "settings.watermark.brand.withIcon": "Adds the {brand} logo icon to the photo corner",
  "settings.watermark.brand.withIconText": "Adds the {brand} logo icon and brand name to the photo corner",
  "settings.watermark.brand.withText": "Adds the {brand} brand name text to the photo corner",
  "settings.watermark.brand.none": "No brand: nothing is added to the photo corner",
  "settings.watermark.brand.label": "Brand",
  "settings.watermark.brand.aria": "Camera brand",
  "settings.watermark.brand.noBrand": "No brand",
  "settings.watermark.brandMark.title": "Brand mark uses text only",
  "settings.watermark.brandMark.titleLogo": "Brand mark uses the built-in logo icon",
  "settings.watermark.brandMark.aria": "Brand mark style",
  "settings.watermark.brandMark.logo": "Logo only",
  "settings.watermark.brandMark.logoText": "Logo + text",
  "settings.watermark.brandMark.text": "Text only",
  "settings.watermark.brandMark.logoDesc": "Logo icon only, most restrained",
  "settings.watermark.brandMark.logoTextDesc": "Icon first, brand name after",
  "settings.watermark.brandMark.textDesc": "Brand name text only, no icon",
  "settings.watermark.family.leica": "Leica family",
  "settings.watermark.family.hasselblad": "Hasselblad family",
  "settings.watermark.family.leicaCaption": "Light sans / serif mix · very tight tracking · lower-left or lower-right whitespace · model + specs on two lines",
  "settings.watermark.family.hasselbladCaption": "Centered or lower-right minimal · hairline dividers · wide-tracked uppercase · slash-separated specs · low contrast",
  "settings.watermark.note": "Templates, the watermark toggle, camera brand, and brand mark style save immediately and update the preview, profile, and feed. Watermarks only affect in-app display and exported images; the server always keeps the unwatermarked original and full EXIF. The 20 templates are split by design language into 10 Leica-family and 10 Hasselblad-family options, and a removed template falls back to the default (Leica · Silver Signature). The brand mark uses the built-in logo icon by default, and can be switched to “Logo + text” or “Text only”. All marks are inline SVG with no third-party trademark images. Choosing “No brand” produces the same output as before this feature existed.",
  "settings.watermark.saved": "Watermark settings saved",
  "settings.watermark.saveFailed": "Failed to save watermark settings",

  "settings.privacy.title": "Privacy",
  "settings.privacy.followLists.title": "Show followers and following publicly",
  "settings.privacy.followLists.desc": "When on, other travelers can view your followers and following lists from your profile. When off, only you can see them.",
  "settings.privacy.footprints.title": "Show my footprints publicly",
  "settings.privacy.footprints.desc": "When on, other travelers can open your Footprints world map from your profile and see the places you've lit up. Private posts are never included.",

  "settings.appearance.title": "Appearance",
  "settings.appearance.theme.title": "Theme",
  "settings.appearance.theme.desc": "Pick Day or Dark, or follow your device's light/dark setting.",
  "settings.appearance.language.title": "Language",
  "settings.appearance.language.desc": "Choose the display language for the interface.",

  "settings.account.title": "Account",
  "settings.account.logout.desc": "You'll need to sign in again to post or interact.",
  "settings.account.logout.button": "Sign out",
  "settings.account.loggedOut": "Signed out",

  "settings.preview.title": "Public preview",
  "settings.preview.subtitleBase": "How others see your photo",
  "settings.preview.alt": "Watermark preview",
  "settings.preview.viewProfile": "View my profile",
  "settings.preview.footnote": "Template and brand changes take effect and save immediately. Previews, profiles, and exported images share the same watermark renderer.",
};

const zh = {
  ...coreZh,
  ...feedMessages.zh,
  ...guideRouteMessages.zh,
  ...createMessages.zh,
  ...profileMessages.zh,
  ...assistantMessages.zh,
  ...shellMessages.zh,
} as const;

export type MessageKey = keyof typeof zh;

const en: Record<MessageKey, string> = {
  ...coreEn,
  ...feedMessages.en,
  ...guideRouteMessages.en,
  ...createMessages.en,
  ...profileMessages.en,
  ...assistantMessages.en,
  ...shellMessages.en,
};

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = {
  "zh-CN": zh,
  en,
};

/** 水印模版的英文名称与说明（按模版 id 映射，中文沿用 shared / 后端下发的内容） */
export const WATERMARK_TEMPLATES_EN: Record<string, { name: string; description: string }> = {
  classic: {
    name: "Leica · Silver Signature",
    description: "Bottom-left three lines: model, aperture / shutter / ISO, copyright, with a restrained red dot before the model",
  },
  film: {
    name: "Leica · Backplate Rule",
    description: "Bottom-right: serif model over a hairline rule, monospace specs and copyright right below",
  },
  minimal: {
    name: "Leica · Plain Two-Line",
    description: "Bottom-left two white lines, no dot or rule, largest model text with the tightest tracking",
  },
  badge: {
    name: "Leica · Vertical Side Tag",
    description: "Three vertical columns on the left: model / specs / copyright, with a small red dot at the bottom",
  },
  postcard: {
    name: "Leica · Double-Line Bracket",
    description: "Bottom-left: model and specs split left and right, bracketed by two hairlines",
  },
  silhouette: {
    name: "Leica · Hairline Frame",
    description: "Inset hairline frame on all four sides, model and specs in the bottom-left inside the frame",
  },
  diagonal: {
    name: "Leica · Diagonal Pair",
    description: "Model and red dot top-left, specs and copyright bottom-right, echoing across the diagonal",
  },
  mono: {
    name: "Leica · Monospace Plaque",
    description: "Bottom-left two monospace lines: uppercase model, specs in square brackets, copyright prefixed by a short dash",
  },
  footer: {
    name: "Leica · Split Footer",
    description: "Full-width hairline at the bottom: model left, specs right above it, copyright below on the right",
  },
  mark: {
    name: "Leica · Top-Right Mark",
    description: "Top-right two right-aligned lines: model and specs, a vertical hairline on the right edge, copyright omitted",
  },
  ticket: {
    name: "Hasselblad · Axis Inscription",
    description: "Bottom-centered: uppercase model, a thin divider, slash-separated specs and copyright",
  },
  frame: {
    name: "Hasselblad · Bottom-Right Minimal",
    description: "Bottom-right three right-aligned lines: model on top, slash-separated specs and copyright below, no dividers",
  },
  ribbon: {
    name: "Hasselblad · Vertical Rail",
    description: "Bottom-left: a thin vertical divider left of the text; model / specs / copyright narrow line by line",
  },
  hud: {
    name: "Hasselblad · Single-Line Slash",
    description: "Bottom-centered single line: model and specs chained with slashes, copyright one size smaller",
  },
  square: {
    name: "Hasselblad · Split Plaque",
    description: "Bottom-right: model and specs in two columns divided by a thin vertical line, copyright below",
  },
  axis: {
    name: "Hasselblad · Duo Above Line",
    description: "Bottom-centered: model, slash-separated specs, a full-width hairline, and copyright below the line",
  },
  column: {
    name: "Hasselblad · Index Entry",
    description: "Bottom-right right-aligned: model / specs / copyright line by line, each led by a small middle dot",
  },
  plinth: {
    name: "Hasselblad · Thin-Box Plaque",
    description: "Bottom-right hairline box with model and slash-separated specs on two lines inside, wide tracking and low contrast",
  },
  caption: {
    name: "Hasselblad · Centered Caption",
    description: "Bottom-centered two lines: model on top, specs and copyright slash-chained on one smaller line, no dividers",
  },
  ledger: {
    name: "Hasselblad · Top-Left Ledger",
    description: "Top-left left-aligned: model on top, specs and copyright each line led by a short dash and narrowing downward",
  },
  none: {
    name: "No watermark",
    description: "Keeps the photo's original composition",
  },
};
