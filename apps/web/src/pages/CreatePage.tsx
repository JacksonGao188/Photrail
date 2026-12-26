import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Film, Globe2, Loader2, Lock, MapPin, PenLine, Sparkles, Tag } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { getStoredLocale, translate, useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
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

const MODES: { id: Mode; labelKey: MessageKey; icon: typeof Camera; hintKey: MessageKey }[] = [
  { id: "photo", labelKey: "create.mode.photo", icon: Camera, hintKey: "create.mode.photoHint" },
  { id: "video", labelKey: "create.mode.video", icon: Film, hintKey: "create.mode.videoHint" },
  { id: "text", labelKey: "create.mode.text", icon: PenLine, hintKey: "create.mode.textHint" },
];

export function CreatePage() {
  const { t } = useLocale();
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
        toast(t("create.toast.maxItems"), "info");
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
        toast(t("create.toast.heicStill"), "info");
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
      toast(err instanceof Error ? err.message : t("create.toast.processFailed"), "error");
    } finally {
      setProcessing(false);
    }
  }

  /** 用户先选了 HEIC 静帧、之后才找到配套 MOV 时，补到同一张照片上。 */
  function attachLiveVideo(id: string, file: File) {
    if (!isLivePhotoVideo(file) && !file.type.startsWith("video/")) {
      toast(t("create.toast.chooseMov"), "error");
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
    toast(t("create.toast.liveAttached"));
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
      toast(t("create.toast.noteRequired"), "error");
      return;
    }
    if (mode !== "text" && items.length === 0) {
      toast(t("create.toast.mediaRequired"), "error");
      return;
    }
    if (mode !== "text" && !city) {
      toast(t("create.toast.locationRequired"), "error");
      return;
    }
    if (!text && !heading) {
      toast(t("create.toast.titleOrTextRequired"), "error");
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
        .map((tag) => tag.trim())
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
      toast(t("create.toast.published"));
      navigate(`/posts/${post.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : t("create.toast.publishFailed"), "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">{t("create.kicker")}</p>
          <h1 className="display mt-2 text-[26px] font-medium tracking-tight">{t("create.heading")}</h1>
          <p className="mt-2 text-xs text-stone">
            {t("create.exifWatermark", {
              status: user?.watermarkEnabled ? t("create.watermarkOn") : t("create.watermarkOff"),
            })}
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className="ml-1.5 text-ink-soft hover:underline"
            >
              {t("create.goSettings")}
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
                {t(m.labelKey)}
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
                content={content || t("create.textFallback")}
                seed={city || title.trim() || content.trim() || "photrail"}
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
                  ? title.trim() || content.trim() || t("create.textFallback")
                  : title.trim() || content.trim() || t("create.photoTitleFallback")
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
              <span className="font-medium text-ink">{t("create.infoHeading")}</span>{" "}
              {t("create.infoBody")}
            </div>
          )}
        </div>

        <div className="surface min-w-0 p-5 sm:p-6 lg:sticky lg:top-6">
          <label className="label" htmlFor="post-title">{t("create.titleLabel")}</label>
          <input
            id="post-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            placeholder={t("create.titlePlaceholder")}
            className="field"
          />

          <label className="label mt-5" htmlFor="post-content">{t("create.contentLabel")}</label>
          <textarea
            id="post-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={3000}
            rows={6}
            placeholder={t("create.contentPlaceholder")}
            className="field resize-none leading-relaxed"
          />
          <div className="mt-1.5 text-right text-[10px] text-stone">{content.length} / 3000</div>

          {mode !== "text" && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div>
                  <label className="label" htmlFor="post-country">{t("create.countryLabel")}</label>
                  <select
                    id="post-country"
                    value={country}
                    onChange={(e) => chooseCountry(e.target.value)}
                    className="field"
                  >
                    <option value="">{t("create.selectPlaceholder")}</option>
                    {(regions.data?.items ?? []).map((r) => (
                      <option key={r.name} value={r.name}>
                        {t("create.countryOption", { name: r.name, count: r.poiCount })}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="post-province">{t("create.provinceLabel")}</label>
                  <select
                    id="post-province"
                    value={province}
                    onChange={(e) => chooseProvince(e.target.value)}
                    className="field"
                    disabled={!country}
                  >
                    <option value="">
                      {country ? t("create.selectPlaceholder") : t("create.selectCountryFirst")}
                    </option>
                    {provinceOptions.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="label mt-4" htmlFor="post-city-select">{t("create.cityLabel")}</label>
              <select
                id="post-city-select"
                value={city}
                onChange={(e) => chooseCity(e.target.value)}
                className="field"
                disabled={!province}
              >
                <option value="">
                  {province ? t("create.selectCityPlaceholder") : t("create.selectProvinceFirst")}
                </option>
                {cityOptions.map((c) => (
                  <option key={c.name} value={c.name}>
                    {t("create.cityOption", { name: c.name, count: c.poiCount })}
                  </option>
                ))}
              </select>

              <label className="label mt-5" htmlFor="post-poi">{t("create.poiLabel")}</label>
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
                <option value="">
                  {city ? t("create.noPoiOption") : t("create.selectCityFirst")}
                </option>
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
                    {t("create.poiFootprintHint", { name: selectedPoi.name })}
                    <Link to="/footprints" className="ml-1 font-medium text-ink-soft hover:underline">
                      {t("create.viewFootprints")}
                    </Link>
                  </span>
                ) : (
                  t("create.poiHint")
                )}
              </p>

              <label className="label mt-5" htmlFor="post-location">{t("create.locationLabel")}</label>
              <div className="relative">
                <MapPin size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                <input
                  id="post-location"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder={t("create.locationPlaceholder")}
                  className="field pl-10"
                />
              </div>
            </>
          )}

          <label className="label mt-5" htmlFor="post-tags">{t("create.tagsLabel")}</label>
          <div className="relative">
            <Tag size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
            <input
              id="post-tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder={t("create.tagsPlaceholder")}
              className="field pl-10"
            />
          </div>

          <p className="label mt-5">{t("create.visibilityLabel")}</p>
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
                <span className="block font-medium">{t("create.visibilityPublic")}</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "public" ? "text-paper/60" : "text-stone/70")}>{t("create.visibilityPublicHint")}</span>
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
                <span className="block font-medium">{t("create.visibilityPrivate")}</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "private" ? "text-paper/60" : "text-stone/70")}>{t("create.visibilityPrivateHint")}</span>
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
            {uploading ? t("create.uploading", { progress }) : t("create.publish")}
          </button>
          <p className="mt-2 text-center text-[10px] text-stone">
            {t("create.copyrightNote")}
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
        errors.push(
          translate(getStoredLocale(), "create.heic.itemFailed", { name: image.name }),
        );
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
