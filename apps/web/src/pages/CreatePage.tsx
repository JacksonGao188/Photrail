import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Film, Globe2, Loader2, Lock, MapPin, PenLine, Sparkles, Tag } from "lucide-react";
import { CITY_SLUGS } from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { CoverTemplatePicker } from "@/components/CoverTemplate";
import { PhotoEditor } from "@/components/PhotoEditor";
import { TextArtwork } from "@/components/PostVisual";
import type { EditorItem } from "@/components/PhotoEditor";
import { useToast } from "@/components/Toast";
import {
  convertHeicToJpeg,
  extractHeicExif,
  fileStem,
  isHeicFile,
  isLivePhotoVideo,
  looksLikeLivePhoto,
} from "@/lib/heic";
import { bakeFilter, cn, downscaleImage, fileToFile, filterCss, formatDate, readVideoDuration } from "@/lib/utils";
import * as api from "@/api";

type Mode = "photo" | "video" | "text";

const MODES: { id: Mode; label: string; icon: typeof Camera; hint: string }[] = [
  { id: "photo", label: "图文", icon: Camera, hint: "照片 + 文字" },
  { id: "video", label: "视频", icon: Film, hint: "动态影像" },
  { id: "text", label: "随记", icon: PenLine, hint: "只有文字" },
];

export function CreatePage() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const initialCity = params.get("city") || "";
  const initialPoi = params.get("poiId") || "";

  const [mode, setMode] = useState<Mode>("photo");
  const [items, setItems] = useState<EditorItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [country, setCountry] = useState("");
  const [province, setProvince] = useState("");
  const [city, setCity] = useState(initialCity || "杭州");
  const [locationName, setLocationName] = useState("");
  const [poiId, setPoiId] = useState(initialPoi);
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [photoCover, setPhotoCover] = useState("none");
  const [textCover, setTextCover] = useState("headline");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const pois = useQuery({
    queryKey: ["pois", country, province, city, "create"],
    queryFn: () => api.fetchPOIs({ country, province, city, limit: 30 }),
    enabled: Boolean(city) && mode !== "text",
  });

  // 从景点详情页跳转过来时，直接按 id 取回该景点，不依赖当前城市的前 30 条列表，
  // 否则城市未同步时景点查不到，地址信息就带不过来。
  const initialPoiQuery = useQuery({
    queryKey: ["poi", initialPoi],
    queryFn: () => api.fetchPOI(initialPoi),
    enabled: Boolean(initialPoi) && mode !== "text",
  });

  // 国家 → 省/州 → 城市 三级树由后端按景点数聚合，发布页据此做级联选择。
  const regions = useQuery({
    queryKey: ["regions"],
    queryFn: api.fetchRegions,
    enabled: mode !== "text",
  });

  const selectedCountry = useMemo(
    () => regions.data?.items.find((r) => r.name === country) ?? null,
    [regions.data, country],
  );
  const provinceOptions = selectedCountry?.provinces ?? [];
  const selectedProvince = provinceOptions.find((p) => p.name === province) ?? null;
  const cityOptions = selectedProvince?.cities ?? [];

  // 城市站点（city-old）里登记过的城市，即使还没有景点也能被选中；
  // 与景点聚合出的城市合并去重，景点城市优先保留景点数。
  const citySiteOptions = useMemo(() => {
    const known = new Set(cityOptions.map((c) => c.name));
    const extra = CITY_SLUGS.filter((slug) => !known.has(slug)).map((slug) => ({
      name: slug,
      poiCount: 0,
    }));
    return [...cityOptions, ...extra];
  }, [cityOptions]);

  // 城市可能来自 URL 或关联景点，而级联选择需要国家/省份；
  // 归属明确时自动补齐上级，找不到归属的旧城市保持原值。
  useEffect(() => {
    const items = regions.data?.items;
    if (!items || !city) return;
    const current = items.find((r) => r.name === country);
    if (current?.provinces.some((p) => p.name === province && p.cities.some((x) => x.name === city))) {
      return;
    }
    for (const r of items) {
      for (const p of r.provinces) {
        if (p.cities.some((x) => x.name === city)) {
          setCountry(r.name);
          setProvince(p.name);
          return;
        }
      }
    }
  }, [regions.data, country, province, city]);

  function chooseCountry(name: string) {
    setCountry(name);
    setProvince("");
    setCity("");
    setPoiId("");
    setLocationName("");
  }

  function chooseProvince(name: string) {
    setProvince(name);
    setCity("");
    setPoiId("");
    setLocationName("");
  }

  function chooseCity(name: string) {
    setCity(name);
    setPoiId("");
    setLocationName("");
  }

  // 景点详情页带来的城市、省份与地点描述一次性回填，用户不用再手动选填。
  // 只回填一次：后台刷新返回新对象时不能覆盖用户随后手动改的选择。
  const initialPoiData = initialPoiQuery.data?.poi;
  const appliedInitialPoiRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialPoiData || appliedInitialPoiRef.current === initialPoiData.id) return;
    appliedInitialPoiRef.current = initialPoiData.id;
    if (initialPoiData.country) setCountry(initialPoiData.country);
    if (initialPoiData.province) setProvince(initialPoiData.province);
    setCity(initialPoiData.city);
    setLocationName(initialPoiData.name);
    setPoiId(initialPoiData.id);
  }, [initialPoiData]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => {
        URL.revokeObjectURL(item.preview);
        if (item.livePreview) URL.revokeObjectURL(item.livePreview);
      });
    };
  }, []);

  // 直接把详情页带来的景点并进下拉选项，避免它不在当前城市的前 30 条里时选中态空白。
  const poiOptions = useMemo(() => {
    const list = pois.data?.items ?? [];
    if (!initialPoiData || list.some((p) => p.id === initialPoiData.id)) return list;
    return [initialPoiData, ...list];
  }, [pois.data, initialPoiData]);

  const selectedPoi = useMemo(
    () => poiOptions.find((p) => p.id === poiId) ?? null,
    [poiOptions, poiId],
  );

  if (!loading && !user) {
    // 保留 poiId/city 参数，登录回来后仍能带回地址信息。
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${next}`} replace />;
  }

  async function addFiles(files: File[]) {
    if (processing) return;
    setProcessing(true);
    try {
      const remaining = Math.max(0, 9 - itemsRef.current.length);
      if (remaining === 0) {
        toast("一次最多 9 个素材", "info");
        return;
      }

      const { items: prepared, errors } = await prepareEditorItems(files, remaining);
      if (errors.length > 0) toast(errors[0], "error");
      if (prepared.length === 0) return;

      const next = [...itemsRef.current, ...prepared].slice(0, 9);
      itemsRef.current = next;
      setItems(next);
      setSelectedId((prev) => prev ?? prepared[0].id);
      if (prepared.some((item) => item.kind === "video")) setMode("video");
      else setMode((prev) => (prev === "text" ? "photo" : prev));

      // 只有 HEIC 静帧时，明确提示实况播放还需要配套的 MOV。
      if (
        prepared.some(
          (item) =>
            item.kind === "image" &&
            !item.isLive &&
            isHeicFile(item.originalFile ?? item.file),
        )
      ) {
        toast("HEIC 已转成静帧；要播放实况，请再补选同名的 .MOV", "info");
      }

      prepared.forEach((item) => {
        if (item.kind === "video") {
          void readVideoDuration(item.file).then((durationSec) => {
            setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, durationSec } : it)));
          });
        } else {
          void imageSize(item.file).then(({ width, height }) => {
            setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, width, height } : it)));
          });
        }
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "处理照片失败", "error");
    } finally {
      setProcessing(false);
    }
  }

  /** 用户先选了 HEIC 静帧、之后才找到配套 MOV 时，补到同一张照片上。 */
  function attachLiveVideo(id: string, file: File) {
    if (!isLivePhotoVideo(file) && !file.type.startsWith("video/")) {
      toast("请选择 .MOV 实况片段", "error");
      return;
    }
    const livePreview = URL.createObjectURL(file);
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (item.livePreview) URL.revokeObjectURL(item.livePreview);
        return { ...item, isLive: true, liveCandidate: false, liveVideo: file, livePreview };
      }),
    );
    toast("已补上实况片段，悬停即可播放");
  }

  function removeItem(id: string) {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.preview);
        if (target.livePreview) URL.revokeObjectURL(target.livePreview);
      }
      const next = prev.filter((i) => i.id !== id);
      setSelectedId((cur) => (cur === id ? next[0]?.id ?? null : cur));
      return next;
    });
  }

  async function submit() {
    if (!user) return;
    const text = content.trim();
    const heading = title.trim();
    if (mode === "text" && !text) {
      toast("随记需要写点内容", "error");
      return;
    }
    if (mode !== "text" && items.length === 0) {
      toast("请先选择照片或视频", "error");
      return;
    }
    if (mode !== "text" && !city) {
      toast("请选择国家、省份和城市", "error");
      return;
    }
    if (!text && !heading) {
      toast("给这段旅程起个标题，或写一句话吧", "error");
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      const uploaded: api.MediaInput[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const filterId = item.filter || "original";
        let file = item.file;
        let original: File | null = item.originalFile ?? null;

        if (item.kind === "image") {
          const css = filterCss(filterId);
          if (css !== "none") {
            const baked = await bakeFilter(item.file, css);
            if (baked !== item.file) {
              file = fileToFile(baked, `${stripExt(item.file.name)}.jpg`);
              original = item.originalFile ?? item.file;
            }
          } else {
            // 没套滤镜时也压到长边 2560，原图另存，避免列表直接拉几 MB 的原片。
            const shrunk = await downscaleImage(item.file);
            if (shrunk !== item.file) {
              file = shrunk;
              original = item.originalFile ?? item.file;
            }
          }
        }

        const result = await api.uploadMedia(file, {
          kind: item.kind,
          filter: filterId,
          original,
          liveVideo: item.liveVideo,
          exif: item.exif,
          durationSec: item.durationSec,
          onProgress: (p) => setProgress(Math.round(((i + p / 100) / items.length) * 100)),
        });

        uploaded.push({
          kind: result.kind,
          url: result.url,
          thumbUrl: result.thumbUrl,
          originalUrl: result.originalUrl,
          liveVideoUrl: result.liveVideoUrl,
          width: result.width,
          height: result.height,
          durationSec: result.durationSec,
          filter: filterId,
          exif: result.exif,
        });
      }

      const tagList = tags
        .split(/[\s,，#]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);

      const { post } = await api.createPost({
        type: mode,
        title: heading,
        content: text,
        city,
        locationName: selectedPoi?.name || locationName || city,
        lat: selectedPoi?.lat ?? null,
        lng: selectedPoi?.lng ?? null,
        poiId: selectedPoi?.id,
        tags: tagList,
        visibility,
        media: uploaded,
        metadata: {
          watermark: user.watermarkEnabled ? user.watermarkTemplate : "none",
          coverTemplate: mode === "photo" ? photoCover : mode === "text" ? textCover : "none",
        },
      });

      await queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast("发布成功，已生成你的旅行手记");
      navigate(`/posts/${post.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "发布失败", "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">新旅记</p>
          <h1 className="display mt-2 text-[26px] font-medium tracking-tight">写一篇旅行手记</h1>
          <p className="mt-2 text-xs text-stone">
            原图 EXIF 会自动保存 · 当前水印：{user?.watermarkEnabled ? "已开启" : "已关闭"}
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className="ml-1.5 text-ink-soft hover:underline"
            >
              去设置
            </button>
          </p>
        </div>
        <div className="flex rounded-full border border-line bg-paper p-1">
          {MODES.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  if (m.id === "text") {
                    itemsRef.current.forEach((item) => {
                      URL.revokeObjectURL(item.preview);
                      if (item.livePreview) URL.revokeObjectURL(item.livePreview);
                    });
                    itemsRef.current = [];
                    setItems([]);
                    setSelectedId(null);
                  }
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition",
                  mode === m.id ? "bg-ink text-paper" : "text-stone hover:text-ink",
                )}
              >
                <Icon size={13} />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-7 grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
        <div className="min-w-0">
          {mode === "text" ? (
            <div className="overflow-hidden rounded-lg border border-line">
              <TextArtwork
                title={title}
                content={content || "文字也有自己的形状。"}
                seed={city || title.trim() || content.trim() || "trailog"}
                template={textCover}
                variant="wide"
                className="aspect-[4/3]"
              />
            </div>
          ) : (
            <PhotoEditor
              items={items}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onAddFiles={addFiles}
              onAttachLive={attachLiveVideo}
              onFilter={(id, filter) =>
                setItems((prev) => prev.map((it) => (it.id === id ? { ...it, filter } : it)))
              }
              onRemove={removeItem}
              user={user}
              city={city}
              date={formatDate(new Date().toISOString())}
              uploading={uploading}
              progress={progress}
              processing={processing}
            />
          )}

          {mode !== "video" && (
            <CoverTemplatePicker
              value={mode === "text" ? textCover : photoCover}
              onChange={mode === "text" ? setTextCover : setPhotoCover}
              previewSrc={mode === "photo" ? items[0]?.preview : undefined}
              previewFilter={mode === "photo" ? items[0]?.filter : undefined}
              title={
                mode === "text"
                  ? title.trim() || content.trim() || "文字也有自己的形状。"
                  : title.trim() || content.trim() || "在路上，收集风景"
              }
              body={mode === "text" && title.trim() ? content.trim() : undefined}
              city={city}
              date={formatDate(new Date().toISOString())}
              textMode={mode === "text"}
              seed={city || title.trim() || content.trim()}
              className="mt-4"
            />
          )}

          {mode !== "text" && (
            <div className="mt-4 rounded-lg border border-gold/30 bg-gold-soft/50 px-4 py-3 text-[11px] leading-relaxed text-ink-soft/80">
              <span className="font-medium text-ink">关于滤镜、封面与水印：</span>
              滤镜会烘焙进分享用的照片，原图（含 EXIF）单独留存；HEIC 会转成可预览的 JPG，原始 HEIC 与 EXIF 也会保留；同名 MOV 作为实况片段展示。封面模版只叠加在列表缩略图上，水印按个人设置叠加。
            </div>
          )}
        </div>

        <div className="surface min-w-0 p-5 sm:p-6 lg:sticky lg:top-6">
          <label className="label" htmlFor="post-title">标题</label>
          <input
            id="post-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            placeholder="例如：在西湖边，等一场橘色的日落"
            className="field"
          />

          <label className="label mt-5" htmlFor="post-content">正文</label>
          <textarea
            id="post-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={3000}
            rows={6}
            placeholder="写下此刻的风、光线和心情…"
            className="field resize-none leading-relaxed"
          />
          <div className="mt-1.5 text-right text-[10px] text-stone">{content.length} / 3000</div>

          {mode !== "text" && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div>
                  <label className="label" htmlFor="post-country">国家 / 地区</label>
                  <select
                    id="post-country"
                    value={country}
                    onChange={(e) => chooseCountry(e.target.value)}
                    className="field"
                  >
                    <option value="">请选择</option>
                    {(regions.data?.items ?? []).map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.name}（{r.poiCount}）
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="post-province">省份 / 州</label>
                  <select
                    id="post-province"
                    value={province}
                    onChange={(e) => chooseProvince(e.target.value)}
                    className="field"
                    disabled={!country}
                  >
                    <option value="">{country ? "请选择" : "先选国家"}</option>
                    {provinceOptions.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="label mt-4" htmlFor="post-city-select">城市</label>
              <select
                id="post-city-select"
                value={city}
                onChange={(e) => chooseCity(e.target.value)}
                className="field"
                disabled={!province}
              >
                <option value="">{province ? "请选择城市" : "先选省份 / 州"}</option>
                {citySiteOptions.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.poiCount > 0 ? `${c.name}（${c.poiCount} 个景点）` : c.name}
                  </option>
                ))}
              </select>

              <label className="label mt-5" htmlFor="post-poi">关联景点（可选）</label>
              <select
                id="post-poi"
                value={poiId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPoiId(id);
                  const poi = poiOptions.find((p) => p.id === id);
                  setLocationName(poi?.name ?? "");
                  // 选景点时同步城市，避免景点和国家/城市对不上。
                  if (poi && poi.city !== city) setCity(poi.city);
                }}
                className="field"
                disabled={!city}
              >
                <option value="">{city ? "不关联具体景点" : "请先选择城市"}</option>
                {poiOptions.map((poi) => (
                  <option key={poi.id} value={poi.id}>
                    {poi.name} · {poi.district}
                  </option>
                ))}
              </select>

              <p className="mt-1.5 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-stone">
                <MapPin size={12} className="mt-0.5 shrink-0 text-ink-soft" />
                {selectedPoi ? (
                  <span>
                    发布后会在地图上点亮「{selectedPoi.name}」的足迹。
                    <Link to="/footprints" className="ml-1 font-medium text-ink-soft hover:underline">
                      看看我的足迹
                    </Link>
                  </span>
                ) : (
                  "关联景点后，这篇旅记会自动点亮「我的足迹」世界地图。只填地点描述不会生成坐标。"
                )}
              </p>

              <label className="label mt-5" htmlFor="post-location">地点描述</label>
              <div className="relative">
                <MapPin size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                <input
                  id="post-location"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="例如：断桥东侧，靠近北山街"
                  className="field pl-10"
                />
              </div>
            </>
          )}

          <label className="label mt-5" htmlFor="post-tags">标签</label>
          <div className="relative">
            <Tag size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
            <input
              id="post-tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="日落 骑行 西湖（空格分隔，最多 8 个）"
              className="field pl-10"
            />
          </div>

          <p className="label mt-5">可见性</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setVisibility("public")}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs transition",
                visibility === "public" ? "border-ink bg-ink text-paper" : "border-line text-stone hover:border-ink/40",
              )}
            >
              <Globe2 size={15} />
              <span>
                <span className="block font-medium">公开</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "public" ? "text-paper/60" : "text-stone/70")}>所有人可见</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setVisibility("private")}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs transition",
                visibility === "private" ? "border-ink bg-ink text-paper" : "border-line text-stone hover:border-ink/40",
              )}
            >
              <Lock size={15} />
              <span>
                <span className="block font-medium">仅自己</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "private" ? "text-paper/60" : "text-stone/70")}>私人手记</span>
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void submit()}
            disabled={uploading}
            className="btn-coral mt-6 w-full py-3"
          >
            {uploading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {uploading ? `正在上传 ${progress}%` : "发布手记"}
          </button>
          <p className="mt-2 text-center text-[10px] text-stone">
            发布即表示你拥有所上传照片的版权
          </p>
        </div>
      </div>
    </div>
  );
}

async function prepareEditorItems(
  files: File[],
  limit: number,
): Promise<{ items: EditorItem[]; errors: string[] }> {
  const images = files.filter(
    (file) =>
      !isLivePhotoVideo(file) && (file.type.startsWith("image/") || isHeicFile(file)),
  );
  const videos = files.filter(
    (file) => file.type.startsWith("video/") || isLivePhotoVideo(file),
  );
  const pairedVideos = new Set<File>();
  const items: EditorItem[] = [];
  const errors: string[] = [];

  for (const image of images) {
    if (items.length >= limit) break;
    const heic = isHeicFile(image);
    let displayFile = image;
    let originalFile: File | undefined;
    let exif: Record<string, unknown> | undefined;

    if (heic) {
      try {
        const [converted, extracted] = await Promise.all([
          convertHeicToJpeg(image),
          extractHeicExif(image).catch(() => ({})),
        ]);
        displayFile = converted;
        originalFile = image;
        exif = extracted;
      } catch {
        errors.push(`${image.name} 转换失败，请确认文件未损坏，或先在照片 App 中导出为 JPG`);
        continue;
      }
    }

    // iPhone 导出的实况照片是“同名 HEIC/JPG + MOV”，按文件名配对。
    const stem = fileStem(image.name);
    const liveVideo = videos.find(
      (video) =>
        !pairedVideos.has(video) && isLivePhotoVideo(video) && fileStem(video.name) === stem,
    );
    if (liveVideo) pairedVideos.add(liveVideo);
    // 没配到 MOV 的 HEIC 再读一次元数据，判断它是不是实况照片的静帧。
    const liveCandidate = heic && !liveVideo ? await looksLikeLivePhoto(image) : false;

    items.push({
      id: crypto.randomUUID(),
      file: displayFile,
      originalFile,
      preview: URL.createObjectURL(displayFile),
      kind: "image",
      filter: "original",
      isLive: Boolean(liveVideo),
      liveVideo,
      livePreview: liveVideo ? URL.createObjectURL(liveVideo) : undefined,
      liveCandidate,
      exif,
    });
  }

  for (const video of videos) {
    if (items.length >= limit) break;
    if (pairedVideos.has(video)) continue;
    items.push({
      id: crypto.randomUUID(),
      file: video,
      preview: URL.createObjectURL(video),
      kind: "video",
      filter: "original",
    });
  }

  return { items, errors };
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, "") || "photo";
}

function imageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({ width: 0, height: 0 });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
