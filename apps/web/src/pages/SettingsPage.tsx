import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Lock, LogOut, Palette, Save, ShieldCheck, Upload, Wand2 } from "lucide-react";
import type { CameraBrand, CameraBrandMark, Gender, Me, WatermarkTemplate } from "@photrail/shared";
import {
  CAMERA_BRAND_MARK_OPTIONS,
  CAMERA_BRAND_OPTIONS,
  GENDER_OPTIONS,
  WATERMARK_TEMPLATES,
  cameraBrandLabel,
  findWatermarkTemplate,
  genderLabel,
  isCameraBrand,
  normalizeCameraBrandMark,
} from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { SmartImage } from "@/components/SmartImage";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import { Watermark, type WatermarkTone } from "@/components/Watermark";
import { useToast } from "@/components/Toast";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic";
import { cn, formatDate, squareAvatar } from "@/lib/utils";
import * as api from "@/api";

const SAMPLE = "https://picsum.photos/seed/photrail-watermark-sample/900/1120";

/** 预览底片的明暗档：照片偏暗用浅字，偏亮用深字，两档都能在设置页切到 */
const TONE_OPTIONS: { id: WatermarkTone; label: string }[] = [
  { id: "dark", label: "深色底" },
  { id: "light", label: "浅色底" },
];

/** 模版在设计语言上属于哪个系别，以共享包的 WATERMARK_TEMPLATES 为准（后端只下发 id 与文案） */
function familyOf(template: WatermarkTemplate): string {
  return findWatermarkTemplate(template.id).family;
}

export function SettingsPage() {
  const { user, loading, setUser, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [gender, setGender] = useState<Gender>("");
  const [homeCity, setHomeCity] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [template, setTemplate] = useState("classic");
  const [enabled, setEnabled] = useState(true);
  /** 预览底片的明暗：决定水印用 ink（深色底）还是 inkOnLight（浅色底） */
  const [previewTone, setPreviewTone] = useState<WatermarkTone>("dark");
  /**
   * 相机品牌角标：空串 = 无品牌（默认值）。
   * 选「无品牌」时渲染层不叠加任何品牌标记，输出与新增该能力之前完全一致。
   */
  const [cameraBrand, setCameraBrand] = useState<CameraBrand>("");
  /**
   * 品牌位的显示样式：logo（只画 logo 图标，默认）/ logo-text（图标 + 品牌名）/ text（纯文字）。
   * 未选品牌时这个设置不生效，但保留在 state 里，下次选品牌直接沿用。
   */
  const [cameraBrandMark, setCameraBrandMark] = useState<CameraBrandMark>("logo");
  const [followListsPublic, setFollowListsPublic] = useState(false);
  const [footprintsPublic, setFootprintsPublic] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  // 水印配置接口只用来做一次初始对齐（含 gender），之后以页面内的即时编辑为准，
  // 避免后台重新拉取把用户还没保存的性别改动覆盖掉。
  const configSynced = useRef(false);

  // 可选模版由后端 /api/watermarks/templates 下发，共享包定义作为首屏兜底
  const templatesQuery = useQuery({
    queryKey: ["watermark-templates"],
    queryFn: api.fetchWatermarkTemplates,
    initialData: { templates: WATERMARK_TEMPLATES },
    staleTime: Infinity,
  });
  const templates = templatesQuery.data?.templates?.length
    ? templatesQuery.data.templates
    : WATERMARK_TEMPLATES;

  // 模版按设计系别分组：徕卡系 10 套 + 哈苏系 10 套，另把「不添加水印」单独放一行，
  // 分组顺序固定，切换时能直接对比同一系别内各套版式的差异。
  const leicaTemplates = templates.filter((t) => familyOf(t) === "leica");
  const hasselbladTemplates = templates.filter((t) => familyOf(t) === "hasselblad");
  const offTemplates = templates.filter((t) => familyOf(t) === "none");

  // 当前登录用户的水印配置（模版 / 开关 / gender）
  const watermarkConfigQuery = useQuery({
    queryKey: ["watermark-config"],
    queryFn: api.fetchWatermarkConfig,
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  // 切换模版 / 开关 / 相机品牌立即写入后端，预览与持久化同一次交互完成
  const persistWatermark = useMutation({
    mutationFn: (patch: {
      template?: string;
      enabled?: boolean;
      cameraBrand?: CameraBrand;
      cameraBrandMark?: CameraBrandMark;
    }) => api.saveWatermarkConfig(patch),
    onSuccess: ({ config }) => {
      if (user) {
        setUser({
          ...user,
          watermarkTemplate: config.template,
          watermarkEnabled: config.enabled,
          gender: config.gender,
          cameraBrand: config.cameraBrand,
          cameraBrandMark: normalizeCameraBrandMark(config.cameraBrandMark),
        });
        // 水印出现在主页、信息流与详情页，清缓存避免返回时仍是旧模版
        void queryClient.invalidateQueries({ queryKey: ["profile", user.username] });
        void queryClient.invalidateQueries({ queryKey: ["user-posts", user.username] });
        void queryClient.invalidateQueries({ queryKey: ["posts"] });
      }
      toast("水印设置已保存");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "水印设置保存失败", "error"),
  });

  useEffect(() => {
    if (!user || initialized) return;
    setDisplayName(user.displayName);
    setBio(user.bio);
    setGender(user.gender ?? "");
    setHomeCity(user.homeCity);
    setAvatarUrl(user.avatarUrl);
    // 历史配置可能存着已下线的模版 id，归一化到默认模版，选择器不会出现「没选中任何项」的空状态
    setTemplate(findWatermarkTemplate(user.watermarkTemplate).id);
    setEnabled(user.watermarkEnabled);
    // 历史数据可能没有该字段（或存着已下线的品牌），统一归一化到「无品牌」
    setCameraBrand(isCameraBrand(user.cameraBrand) ? user.cameraBrand : "");
    // 品牌位样式同理：缺失 / 脏值统一回落到默认的 logo
    setCameraBrandMark(normalizeCameraBrandMark(user.cameraBrandMark));
    setFollowListsPublic(Boolean(user.followListsPublic));
    setFootprintsPublic(Boolean(user.footprintsPublic));
    setInitialized(true);
  }, [user, initialized]);

  useEffect(() => {
    const config = watermarkConfigQuery.data?.config;
    if (!config || configSynced.current) return;
    configSynced.current = true;
    setTemplate(findWatermarkTemplate(config.template).id);
    setEnabled(config.enabled);
    setCameraBrand((prev) => prev || (isCameraBrand(config.cameraBrand) ? config.cameraBrand : ""));
    setCameraBrandMark((prev) => normalizeCameraBrandMark(config.cameraBrandMark ?? prev));
    setGender((prev) => prev || config.gender);
  }, [watermarkConfigQuery.data]);

  const save = useMutation({
    mutationFn: () =>
      api.updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        gender,
        homeCity: homeCity.trim(),
        avatarUrl: avatarUrl.trim(),
        watermarkTemplate: template,
        watermarkEnabled: enabled,
        followListsPublic,
        footprintsPublic,
      }),
    onSuccess: (res) => {
      setUser(res.user as Me);
      // 头像 / 水印会出现在主页和信息流，清掉缓存避免返回时仍显示旧资料
      void queryClient.invalidateQueries({ queryKey: ["profile", res.user.username] });
      void queryClient.invalidateQueries({ queryKey: ["user-posts", res.user.username] });
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
      void queryClient.invalidateQueries({ queryKey: ["guides"] });
      void queryClient.invalidateQueries({ queryKey: ["routes"] });
      void queryClient.invalidateQueries({ queryKey: ["footprints", res.user.username] });
      toast("资料与水印设置已保存");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "保存失败", "error"),
  });

  async function handleAvatarFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") && !isHeicFile(file)) {
      toast("请选择图片文件", "error");
      return;
    }
    if (file.size > 30 << 20) {
      toast("图片不能超过 30MB", "error");
      return;
    }

    setAvatarUploading(true);
    setAvatarProgress(0);
    try {
      const source = isHeicFile(file) ? await convertHeicToJpeg(file) : file;
      const cropped = await squareAvatar(source);
      const media = await api.uploadMedia(cropped, {
        kind: "image",
        onProgress: setAvatarProgress,
      });
      setAvatarUrl(media.url);
      toast("头像已上传，记得点击保存设置");
    } catch (err) {
      toast(err instanceof Error ? err.message : "头像上传失败", "error");
    } finally {
      setAvatarUploading(false);
      setAvatarProgress(0);
    }
  }

  function handleLogout() {
    logout();
    toast("已退出登录");
    navigate("/", { replace: true });
  }

  // 单个模版卡：上半是带水印的样片（按当前底片明暗渲染），下半是名称 / 说明 / 强调色。
  // 「不添加水印」不渲染水印层，只展示原始样片。
  // username 由调用方传入（这里在 user 判空之前定义，闭包里拿不到类型收窄）。
  const renderTemplateTile = (t: WatermarkTemplate, username: string) => {
    const off = familyOf(t) === "none";
    return (
      <button
        key={t.id}
        type="button"
        onClick={() => {
          // 先更新本地 state（预览即时生效），再写入后端完成持久化
          setTemplate(t.id);
          persistWatermark.mutate({ template: t.id });
        }}
        className={cn(
          "group relative overflow-hidden rounded-lg border text-left transition",
          template === t.id ? "border-ink ring-2 ring-ink/10" : "border-line hover:border-ink/30",
        )}
      >
        <div className={cn("relative aspect-[4/3] overflow-hidden", previewTone === "light" && "bg-[#EFE9DE]")}>
          <SmartImage src={SAMPLE} alt={t.name} seed={`wm-${t.id}`} className="h-full w-full" />
          {!off && (
            <Watermark
              template={t.id}
              enabled
              username={username}
              displayName={displayName}
              gender={gender}
              cameraBrand={cameraBrand}
              cameraBrandMark={cameraBrandMark}
              city={homeCity || "在路上"}
              date={formatDate(new Date().toISOString())}
              tone={previewTone}
              compact
            />
          )}
          {template === t.id && enabled && (
            <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-paper shadow">
              <Check size={13} />
            </span>
          )}
        </div>
        <div className="flex items-start justify-between gap-2 bg-paper px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-medium">{t.name}</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-stone">{t.description}</p>
          </div>
          <span className="mt-1 h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: t.accent }} />
        </div>
      </button>
    );
  };

  if (loading) {
    return <div className="mx-auto max-w-3xl px-5 py-10"><div className="skeleton h-96 rounded-lg" /></div>;
  }
  if (!user) return <Navigate to="/auth?next=/settings" replace />;

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">个人空间</p>
          <h1 className="display mt-2 text-[26px] font-medium tracking-tight">个人空间设置</h1>
          <p className="mt-2 text-xs leading-relaxed text-stone">
            选择对外展示时使用的照片水印模版。原图与 EXIF 元数据不会被修改。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save.mutate()}
          disabled={save.isPending || avatarUploading}
          className="btn-primary"
        >
          {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          保存设置
        </button>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
        <div className="space-y-6">
          {/* 资料 */}
          <section className="surface p-5 sm:p-6">
            <h2 className="text-sm font-medium">个人资料</h2>

            <div className="mt-5 flex items-center gap-4">
              <span className="relative inline-flex">
                <Avatar name={displayName || user.username} src={avatarUrl} size="lg" />
                {avatarUploading && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/45 text-[10px] font-medium text-paper">
                    {avatarProgress > 0 ? `${avatarProgress}%` : <Loader2 size={15} className="animate-spin" />}
                  </span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="label">头像</p>
                <p className="text-[11px] leading-relaxed text-stone">
                  支持 JPG / PNG / HEIC，上传后自动裁剪为正方形。
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={avatarUploading}
                    className="btn-outline btn-sm"
                  >
                    {avatarUploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                    {avatarUploading ? "上传中…" : "上传头像"}
                  </button>
                  {avatarUrl && !avatarUploading && (
                    <button type="button" onClick={() => setAvatarUrl("")} className="btn-ghost btn-sm">
                      移除头像
                    </button>
                  )}
                </div>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  className="hidden"
                  onChange={(e) => {
                    void handleAvatarFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="displayName">昵称</label>
                <input
                  id="displayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={24}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="homeCity">常驻城市</label>
                <input
                  id="homeCity"
                  value={homeCity}
                  onChange={(e) => setHomeCity(e.target.value)}
                  placeholder="例如：杭州"
                  className="field"
                />
              </div>
            </div>

            <div className="mt-4">
              <p className="label" id="gender-field-label">性别</p>
              <div
                role="radiogroup"
                aria-labelledby="gender-field-label"
                className="mt-1 flex flex-wrap items-center gap-2"
              >
                {[{ id: "" as Gender, label: "不填写" }, ...GENDER_OPTIONS].map((option) => {
                  const checked = gender === option.id;
                  return (
                    <button
                      key={option.id || "none"}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => setGender(option.id)}
                      className={cn(
                        "rounded-md border px-3.5 py-1.5 text-[12px] transition",
                        checked
                          ? "border-ink bg-ink text-paper"
                          : "border-line text-ink-soft hover:border-ink/30",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-stone">
                性别会展示在你的主页与名片上，选择「不填写」则不公开。
              </p>
            </div>

            <div className="mt-4">
              <label className="label" htmlFor="bio">简介</label>
              <textarea
                id="bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={200}
                rows={3}
                placeholder="说说你喜欢的旅行方式…"
                className="field resize-none"
              />
              <p className="mt-1 text-right text-[10px] text-stone">{bio.length} / 200</p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-stone">
              <span>@{user.username}</span>
              <span>{user.email}</span>
              <span>{user.homeCity || "未设置常驻城市"}</span>
              <span>{genderLabel(gender) ? `性别：${genderLabel(gender)}` : "未设置性别"}</span>
            </div>
          </section>

          {/* 水印 */}
          <section className="surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-medium">
                <Wand2 size={15} className="text-ink-soft" /> 照片水印模版
                <span className="rounded-full border border-line px-1.5 py-px text-[10px] font-normal text-stone">
                  {templates.length} 套
                </span>
                {persistWatermark.isPending && <Loader2 size={12} className="animate-spin text-stone" />}
              </h2>
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-stone">
                对外展示时启用水印
                <span className="relative">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => {
                      setEnabled(e.target.checked);
                      // 开关水印立即生效并持久化，不依赖「保存设置」按钮
                      persistWatermark.mutate({ enabled: e.target.checked });
                    }}
                    className="peer sr-only"
                  />
                  <span className="block h-6 w-10 rounded-full bg-line transition peer-checked:bg-ink" />
                  <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
                </span>
              </label>
            </div>

            {/* 底片明暗：同一套模版在深 / 浅底上分别取 ink / inkOnLight，两档都可切到 */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream/60 px-3 py-2">
              <p className="text-[10px] leading-relaxed text-stone">
                {previewTone === "dark" ? "深色照片：水印用浅字" : "浅色照片：水印用深字"}
              </p>
              <div className="flex items-center gap-0.5 rounded-full border border-line bg-paper p-0.5">
                {TONE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setPreviewTone(option.id)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[10px] transition",
                      previewTone === option.id ? "bg-ink text-paper" : "text-stone hover:text-ink",
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 相机品牌角标：选「无品牌」时照片角落不加任何标记，输出与旧版本一致 */}
            <div className="mt-2 rounded-xl bg-cream/60 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] leading-relaxed text-stone">相机品牌角标</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-stone/80">
                    {cameraBrandLabel(cameraBrand)
                      ? `照片角落叠加 ${cameraBrandLabel(cameraBrand)} ${
                          cameraBrandMark === "logo"
                            ? "logo 图标"
                            : cameraBrandMark === "logo-text"
                              ? "logo 图标 + 品牌名"
                              : "品牌名文字"
                        }`
                      : "「无品牌」：照片角落不叠加任何标记"}
                  </p>
                </div>
                <label className="flex shrink-0 items-center gap-2">
                  <span className="text-[10px] text-stone">品牌</span>
                  <select
                    value={cameraBrand}
                    aria-label="相机品牌"
                    onChange={(e) => {
                      // 下拉值不可信：先过一遍白名单，非法值一律归一到「无品牌」
                      const next: CameraBrand = isCameraBrand(e.target.value) ? e.target.value : "";
                      // 先改本地 state（预览即时生效），再写入后端完成持久化
                      setCameraBrand(next);
                      persistWatermark.mutate({ cameraBrand: next });
                    }}
                    className="rounded-full border border-line bg-paper px-2.5 py-1 text-[10px] text-ink outline-none transition hover:border-ink/30 focus:border-ink/40"
                  >
                    {CAMERA_BRAND_OPTIONS.map((option) => (
                      <option key={option.id || "none"} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* 品牌位样式：三档互斥，未选品牌时置灰（选了品牌才真正生效） */}
              <div
                className={cn(
                  "mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2",
                  !cameraBrand && "opacity-50",
                )}
              >
                <p className="text-[10px] leading-relaxed text-stone">
                  {cameraBrandMark === "text" ? "品牌位只写文字" : "品牌位用自绘 logo 图标"}
                </p>
                <div
                  role="group"
                  aria-label="品牌标识样式"
                  className="flex items-center gap-0.5 rounded-full border border-line bg-paper p-0.5"
                >
                  {CAMERA_BRAND_MARK_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={cameraBrandMark === option.id}
                      title={option.description}
                      onClick={() => {
                        // 先改本地 state（预览即时生效），再写入后端完成持久化
                        setCameraBrandMark(option.id);
                        persistWatermark.mutate({ cameraBrandMark: option.id });
                      }}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[10px] transition",
                        cameraBrandMark === option.id ? "bg-ink text-paper" : "text-stone hover:text-ink",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={cn("mt-4 space-y-5", !enabled && "opacity-50")}>
              {[
                {
                  id: "leica",
                  title: "徕卡系",
                  caption: "细体无衬线 / 衬线混排 · 极紧字距 · 左下或右下留白 · 机型 + 参数两行",
                  items: leicaTemplates,
                },
                {
                  id: "hasselblad",
                  title: "哈苏系",
                  caption: "居中或右下极简 · 细分隔线 · 大写宽字距 · 参数用斜杠分隔 · 低对比",
                  items: hasselbladTemplates,
                },
              ].map((group) => (
                <div key={group.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                    <h3 className="flex items-center gap-1.5 text-xs font-medium">
                      {group.title}
                      <span className="rounded-full border border-line px-1.5 py-px text-[10px] font-normal text-stone">
                        {group.items.length} 套
                      </span>
                    </h3>
                    <p className="text-[10px] text-stone">{group.caption}</p>
                  </div>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {group.items.map((t) => renderTemplateTile(t, user.username))}
                  </div>
                </div>
              ))}

              {offTemplates.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {offTemplates.map((t) => renderTemplateTile(t, user.username))}
                </div>
              )}
            </div>

            <p className="mt-4 flex items-start gap-1.5 rounded-xl bg-cream/70 px-3 py-2.5 text-[10px] leading-relaxed text-stone">
              <ShieldCheck size={13} className="mt-0.5 shrink-0 text-ink-soft" />
              模版、水印开关、相机品牌与品牌标识样式会立即保存，上面的预览、主页与信息流同步更新；水印只影响平台内的展示效果与导出图片，
              服务器始终保留未加水印的原图与完整 EXIF。20 套模版按设计语言分为徕卡系 10 套与哈苏系 10 套，
              若配置里的模版已下线会自动回退到默认模版（徕卡 · 银盐落款）。品牌位默认只画自绘 logo 简标，
              也可切成「logo + 文字」或「仅文字」；所有图形都是内联 SVG，不引用任何第三方商标图片资源。
              选「无品牌」时输出与未开启该能力前完全一致。
            </p>
          </section>

          {/* 隐私 */}
          <section className="surface p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <Lock size={15} className="text-ink-soft" /> 隐私
            </h2>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-soft">公开粉丝与关注列表</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
                  开启后，其他旅行者可以在你的主页点开查看粉丝和关注列表；关闭后仅你本人可以查看。
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-stone">
                <span className="relative">
                  <input
                    type="checkbox"
                    checked={followListsPublic}
                    onChange={(e) => setFollowListsPublic(e.target.checked)}
                    aria-label="公开粉丝与关注列表"
                    className="peer sr-only"
                  />
                  <span className="block h-6 w-10 rounded-full bg-line transition peer-checked:bg-ink" />
                  <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
                </span>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-soft">公开我的足迹</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
                  开启后，其他旅行者可以从你的主页打开「我的足迹」世界地图，查看你点亮过的坐标；仅自己可见的旅记不会出现。
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-stone">
                <span className="relative">
                  <input
                    type="checkbox"
                    checked={footprintsPublic}
                    onChange={(e) => setFootprintsPublic(e.target.checked)}
                    aria-label="公开我的足迹"
                    className="peer sr-only"
                  />
                  <span className="block h-6 w-10 rounded-full bg-line transition peer-checked:bg-ink" />
                  <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
                </span>
              </label>
            </div>
          </section>

          {/* 外观 */}
          <section className="surface p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <Palette size={15} className="text-ink-soft" /> 外观
            </h2>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-soft">主题</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
                  白日或暗黑固定外观，跟随系统则随设备的深浅色设置自动切换。
                </p>
              </div>
              <ThemeSwitch />
            </div>
          </section>

          {/* 账号 */}
          <section className="surface p-5 sm:p-6">
            <h2 className="text-sm font-medium">账号</h2>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-ink-soft">退出后需要重新登录才能发布与互动。</p>
                <p className="mt-0.5 text-[11px] text-stone">@{user.username} · {user.email}</p>
              </div>
              <button type="button" onClick={handleLogout} className="btn-outline btn-sm">
                <LogOut size={14} />
                退出登录
              </button>
            </div>
          </section>
        </div>

        {/* 实时预览 */}
        <aside className="lg:sticky lg:top-6">
          <div className="surface overflow-hidden">
            <div className="border-b border-line/70 px-4 py-3">
              <p className="text-xs font-medium">对外展示预览</p>
              <p className="mt-0.5 text-[10px] text-stone">
                其他旅行者看到的照片样式 · {familyOf(templates.find((t) => t.id === template) ?? templates[0]) === "hasselblad" ? "哈苏系" : "徕卡系"} · {findWatermarkTemplate(template).name}
              </p>
            </div>
            <div className={cn("relative aspect-[4/5] overflow-hidden", previewTone === "light" ? "bg-[#EFE9DE]" : "bg-mist")}>
              <SmartImage src={SAMPLE} alt="水印效果预览" seed="settings-preview" className="h-full w-full" eager />
              <Watermark
                template={template}
                enabled={enabled}
                username={user.username}
                displayName={displayName || user.displayName}
                gender={gender}
                cameraBrand={cameraBrand}
                cameraBrandMark={cameraBrandMark}
                city={homeCity || "在路上"}
                date={formatDate(new Date().toISOString())}
                tone={previewTone}
                exif={{ camera: "LEICA Q3", lens: "SUMMILUX 28mm", iso: "200", aperture: "f/2.8", shutter: "1/500s" }}
              />
            </div>
            <div className="p-4">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="display text-lg font-medium">{displayName || user.displayName}</span>
                {genderLabel(gender) && (
                  <span className="rounded-full border border-line px-1.5 py-px text-[10px] font-normal text-ink-soft">
                    {genderLabel(gender)}
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-stone">
                @{user.username} · {homeCity || "在路上"}
                {genderLabel(gender) ? ` · ${genderLabel(gender)}` : ""}
              </p>
              <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-stone/80">{bio || "还没有写简介。"}</p>
              <button type="button" onClick={() => navigate(`/u/${user.username}`)} className="btn-outline btn-sm mt-4 w-full">
                查看我的主页
              </button>
            </div>
          </div>
          <p className="mt-3 text-center text-[10px] text-stone">
            切模版或品牌后立即生效并已保存，预览、主页与导出图片使用的是同一套水印渲染逻辑。
          </p>
        </aside>
      </div>
    </div>
  );
}
