import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Baby,
  Camera,
  Check,
  Clock,
  Coffee,
  Copy,
  Footprints,
  Lightbulb,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  Save,
  Search,
  Sparkles,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import type {
  RoutePreference,
  RoutePlan,
  RouteSuggestion,
  TravelMode,
  Waypoint,
} from "@trailog/shared";
import {
  CITY_OPTIONS,
  ROUTE_PREFERENCES,
  formatDistance,
  formatDuration,
} from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { RouteArtwork } from "@/components/PostVisual";
import { RouteMap } from "@/components/RouteMap";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { cn, formatDate } from "@/lib/utils";
import {
  TRAVEL_MODES,
  amapNavigationUrl,
  copyText,
  modeMeta,
  waypointAddress,
} from "@/lib/route";
import * as api from "@/lib/api";

const NEW_MODES = TRAVEL_MODES.filter(
  (m) => m.id !== "auto" && m.id !== "driving" && m.id !== "transit",
);
const AUTO_META = modeMeta("auto");

const PREFERENCE_ICONS: Record<RoutePreference, typeof Clock> = {
  time: Clock,
  budget: Wallet,
  "less-walk": Footprints,
  photo: Camera,
  family: Baby,
  relaxed: Coffee,
};

const GENERATED_LABEL: Record<string, string> = {
  deepseek: "DeepSeek 规划",
  claude: "Claude 规划",
  builtin: "离线规则规划",
};

interface PlanOverrides {
  mode?: TravelMode;
  preferences?: RoutePreference[];
}

export function RouteStudioPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [city, setCity] = useState(params.get("city") || "杭州");
  const [search, setSearch] = useState("");
  const [points, setPoints] = useState<Waypoint[]>([]);
  const [mode, setMode] = useState<TravelMode>("walking");
  const [preferences, setPreferences] = useState<RoutePreference[]>([]);
  const [budget, setBudget] = useState("");
  const [note, setNote] = useState("");
  const [optimize, setOptimize] = useState(true);
  const [plan, setPlan] = useState<RoutePlan | null>(null);

  const pois = useQuery({ queryKey: ["pois", city, "route"], queryFn: () => api.fetchPOIs({ city, limit: 40 }) });
  const savedRoutes = useQuery({ queryKey: ["routes", "recent"], queryFn: () => api.fetchRoutes({ limit: 6 }) });

  const filtered = useMemo(() => {
    const list = pois.data?.items ?? [];
    if (!search.trim()) return list;
    const q = search.trim();
    return list.filter((p) => p.name.includes(q) || p.category.includes(q) || p.tags.some((t) => t.includes(q)));
  }, [pois.data, search]);

  const planMutation = useMutation({
    mutationFn: (override: PlanOverrides) =>
      api.planRoute({
        city,
        waypoints: points,
        mode: override.mode ?? mode,
        optimize,
        preferences: override.preferences ?? preferences,
        budget: Number(budget) || 0,
        note: note.trim() || undefined,
      }),
    onSuccess: (res, override) => {
      if (override.mode) setMode(override.mode);
      if (override.preferences) setPreferences(override.preferences);
      setPlan(res.route);
      setPoints(res.route.waypoints);
      window.setTimeout(() => document.getElementById("route-result")?.scrollIntoView({ behavior: "smooth" }), 80);
    },
    onError: (err) => toast(err instanceof Error ? err.message : "AI 规划失败，请稍后重试", "error"),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!plan) throw new Error("还没有规划结果");
      if (!user) {
        navigate(`/auth?next=${encodeURIComponent("/routes")}`);
        throw new Error("请先登录");
      }
      return api.saveRoute({
        ...plan,
        title: plan.title,
        city,
        // plan.mode 已经是由 AI 决策后得到的真实交通方式，不能保存成 auto
        mode: plan.mode,
        visibility: "public",
      });
    },
    onSuccess: (res) => {
      toast("路线已保存，并生成了一篇可分享的动态");
      void savedRoutes.refetch();
      if (res.route.id) navigate(`/routes/${res.route.id}`);
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "请先登录") return;
      toast(err instanceof Error ? err.message : "保存失败", "error");
    },
  });

  function addPoi(id: string) {
    const poi = pois.data?.items.find((p) => p.id === id);
    if (!poi) return;
    if (points.some((p) => p.poiId === id)) return;
    if (points.length >= 12) {
      toast("一条路线最多 12 个站点", "info");
      return;
    }
    const address = `${poi.city}${poi.district}${poi.name}`;
    setPoints((prev) => [...prev, { name: poi.name, lat: poi.lat, lng: poi.lng, poiId: poi.id, address }]);
    setPlan(null);
  }

  function move(index: number, delta: number) {
    setPoints((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setPlan(null);
  }

  function chooseMode(next: TravelMode) {
    setMode(next);
    setPlan(null);
  }

  function togglePreference(id: RoutePreference) {
    setPreferences((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
    setPlan(null);
  }

  function applySuggestion(suggestion: RouteSuggestion) {
    if (planMutation.isPending) return;
    const nextMode = suggestion.mode || mode;
    const nextPrefs =
      suggestion.preferences && suggestion.preferences.length > 0
        ? Array.from(new Set([...preferences, ...suggestion.preferences]))
        : preferences;
    setMode(nextMode);
    setPreferences(nextPrefs);
    toast(`AI 正按「${suggestion.label}」重新规划…`, "info");
    planMutation.mutate({ mode: nextMode, preferences: nextPrefs });
  }

  function applySuggestedMode() {
    if (!plan?.suggestedMode || planMutation.isPending) return;
    const next = plan.suggestedMode;
    setMode(next);
    toast(`已切换到 AI 推荐的${modeMeta(next).label}，正在重算…`, "info");
    planMutation.mutate({ mode: next });
  }

  async function copyAddress(point: Waypoint) {
    try {
      await copyText(waypointAddress(point, city));
      toast("地址已复制", "success");
    } catch {
      toast("复制失败，请手动选择地址", "error");
    }
  }

  const suggested = plan?.suggestedMode && plan.suggestedMode !== plan.mode ? plan.suggestedMode : "";
  const SuggestedIcon = suggested ? modeMeta(suggested).icon : null;

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="kicker flex items-center gap-2">
            <span className="h-px w-8 bg-coral" /> AI Route Planner
          </p>
          <h1 className="display mt-3 text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">
            选好想去的地方，
            <br />
            <span className="text-coral">AI</span> 帮你排成最合适的一条线。
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-soft/85">
            你只需要挑地点，交通方式可以自己指定，也可以交给 AI 按距离决策；AI 会结合偏好重新排序、
            给出省钱 / 省时等取舍方案。路线地图上的每个坐标都能查看详情、复制地址，并一键发送到高德手机导航。
          </p>
        </div>
        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          <span className="flex items-center gap-2 rounded-lg border border-line bg-paper/70 px-3.5 py-2.5 text-[11px] text-stone">
            <Sparkles size={14} className="text-coral" />
            AI 排序 + 取舍建议
          </span>
          <span className="flex items-center gap-2 rounded-lg border border-line bg-paper/70 px-3.5 py-2.5 text-[11px] text-stone">
            <Navigation size={14} className="text-pine" />
            8 种方式 · AI 决策
          </span>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[0.92fr_1.08fr] lg:items-start">
        {/* 选点 */}
        <div className="surface overflow-hidden">
          <div className="border-b border-line/70 p-4">
            <div className="flex flex-wrap gap-1.5">
              {CITY_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCity(c);
                    setPoints([]);
                    setPlan(null);
                    setSearch("");
                  }}
                  className={cn("chip", city === c && "chip-active")}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="relative mt-3">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`搜索 ${city} 的景点…`}
                className="field py-2.5 pl-9 text-xs"
              />
            </div>
          </div>

          <div className="max-h-[468px] overflow-y-auto p-2">
            {pois.isLoading && <div className="skeleton m-2 h-16 rounded-xl" />}
            {filtered.map((poi) => {
              const chosen = points.some((p) => p.poiId === poi.id);
              return (
                <button
                  key={poi.id}
                  type="button"
                  disabled={chosen}
                  onClick={() => addPoi(poi.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-ink/[0.035]",
                    chosen && "opacity-45",
                  )}
                >
                  <SmartImage src={poi.coverUrl} alt={poi.name} seed={poi.id} className="h-11 w-11 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{poi.name}</p>
                    <p className="mt-0.5 truncate text-[10px] text-stone">
                      {poi.district} · {poi.category} · {poi.ticketPrice}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                      chosen ? "border-pine bg-pine text-white" : "border-line text-stone",
                    )}
                  >
                    {chosen ? <Check size={13} /> : <Plus size={13} />}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && !pois.isLoading && (
              <p className="p-6 text-center text-xs text-stone">没有匹配的景点</p>
            )}
          </div>
        </div>

        {/* 已选 + AI 设置 */}
        <div className="surface p-5 sm:p-6 lg:sticky lg:top-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">路线站点</p>
            <span className="text-[10px] text-stone">{points.length} / 12</span>
          </div>

          <div className="mt-3 max-h-[230px] space-y-2 overflow-y-auto pr-0.5">
            {points.length === 0 && (
              <div className="rounded-lg border border-dashed border-line px-4 py-7 text-center">
                <MapPin size={18} className="mx-auto text-stone/60" />
                <p className="mt-2 text-xs text-stone">从左侧选择 2–12 个想去的景点</p>
              </div>
            )}
            {points.map((p, i) => (
              <div key={p.poiId || p.name} className="flex items-center gap-2.5 rounded-lg border border-line bg-cream/40 px-3 py-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-[10px] text-paper">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{p.name}</p>
                  <p className="truncate text-[9px] text-stone">
                    {p.address || `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="p-1 text-stone transition hover:text-ink disabled:opacity-25" aria-label="上移">
                    <ArrowUp size={12} />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === points.length - 1} className="p-1 text-stone transition hover:text-ink disabled:opacity-25" aria-label="下移">
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPoints((prev) => prev.filter((_, idx) => idx !== i));
                      setPlan(null);
                    }}
                    className="p-1 text-stone transition hover:text-red-600"
                    aria-label="移除"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <p className="label mt-5">交通方式</p>
          <button
            type="button"
            onClick={() => chooseMode("auto")}
            className={cn(
              "mt-2 flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition",
              mode === "auto"
                ? "border-coral bg-coral-soft/60 text-coral-dark"
                : "border-line text-stone hover:border-ink/30 hover:text-ink",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                mode === "auto" ? "bg-coral text-white" : "bg-ink/5 text-stone",
              )}
            >
              <AUTO_META.icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium">让 AI 决策</span>
              <span className="mt-0.5 block text-[10px] leading-relaxed text-stone">
                近的站点安排步行或骑行，远的自动打车 / 自驾
              </span>
            </span>
            {mode === "auto" && <Check size={14} className="shrink-0" />}
          </button>

          <p className="mt-3 text-[9px] text-stone">也可以手动指定：</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {NEW_MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.hint}
                  onClick={() => chooseMode(m.id)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg border px-1 py-2.5 text-[10px] leading-tight transition",
                    mode === m.id
                      ? "border-coral bg-coral-soft/60 text-coral-dark"
                      : "border-line text-stone hover:border-ink/30 hover:text-ink",
                  )}
                >
                  <Icon size={16} />
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <p className="label">出行偏好</p>
            <span className="text-[9px] text-stone">可多选，AI 会据此排序</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {ROUTE_PREFERENCES.map((pref) => {
              const Icon = PREFERENCE_ICONS[pref.id];
              const active = preferences.includes(pref.id);
              return (
                <button
                  key={pref.id}
                  type="button"
                  title={pref.hint}
                  onClick={() => togglePreference(pref.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[10px] transition",
                    active
                      ? "border-coral bg-coral-soft/60 text-coral-dark"
                      : "border-line text-stone hover:border-ink/30 hover:text-ink",
                  )}
                >
                  <Icon size={12} />
                  {pref.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="label">预算（可选）</span>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] text-stone">¥</span>
                <input
                  type="number"
                  min={0}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="300"
                  className="field py-2 pl-7 text-xs"
                />
              </div>
            </label>
            <label className="block">
              <span className="label">补充备注（可选）</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="带娃、想拍日落、不想爬坡…"
                className="field py-2 text-xs"
              />
            </label>
          </div>

          <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-line px-4 py-3">
            <span>
              <span className="block text-xs font-medium">让 AI 调整顺序</span>
              <span className="mt-0.5 block text-[10px] text-stone">关闭后按你手动排列的顺序计算</span>
            </span>
            <span className="relative">
              <input
                type="checkbox"
                checked={optimize}
                onChange={(e) => {
                  setOptimize(e.target.checked);
                  setPlan(null);
                }}
                className="peer sr-only"
              />
              <span className="block h-6 w-10 rounded-full bg-line transition peer-checked:bg-pine" />
              <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
            </span>
          </label>

          <button
            type="button"
            disabled={points.length < 2 || planMutation.isPending}
            onClick={() => planMutation.mutate({})}
            className="btn-coral mt-4 w-full py-3"
          >
            {planMutation.isPending ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {planMutation.isPending ? "AI 正在排路线…" : "AI 生成最适合的路线"}
          </button>
          {points.length === 1 && <p className="mt-2 text-center text-[10px] text-stone">再加一个站点即可规划</p>}
          {preferences.length > 0 && (
            <p className="mt-2 flex items-center justify-center gap-1 text-center text-[10px] text-stone">
              <Wand2 size={10} /> AI 会优先照顾 {preferences.map((p) => ROUTE_PREFERENCES.find((x) => x.id === p)?.label).filter(Boolean).join("、")}
            </p>
          )}
        </div>
      </div>

      {/* 结果 */}
      {plan && (
        <section id="route-result" className="mt-14 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="kicker flex flex-wrap items-center gap-2">
                <Sparkles size={12} /> AI Route Ready
                <span className="rounded-full bg-coral-soft px-2 py-0.5 text-[9px] text-coral-dark">
                  {GENERATED_LABEL[plan.generatedBy || ""] || "AI 规划"}
                </span>
                {plan.aiMode && (
                  <span className="rounded-full bg-pine/10 px-2 py-0.5 text-[9px] text-pine">
                    AI 决策 · {modeMeta(plan.mode).label}
                  </span>
                )}
              </p>
              <h2 className="display mt-2 text-[22px] font-semibold sm:text-2xl">{plan.title}</h2>
              <p className="mt-2 max-w-2xl text-xs leading-relaxed text-stone">{plan.summary}</p>
              {plan.strategy && (
                <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-stone/80">
                  <Wand2 size={11} className="mt-0.5 shrink-0 text-pine" />
                  {plan.strategy}
                </p>
              )}
            </div>
            <button type="button" onClick={() => saveMutation.mutate()} className="btn-primary btn-sm" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              保存并分享路线
            </button>
          </div>

          {plan.aiMode && (
            <div className="mt-5 flex items-start gap-3 rounded-lg border border-coral/20 bg-coral-soft/25 px-4 py-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral text-white">
                <AUTO_META.icon size={15} />
              </span>
              <div>
                <p className="text-xs font-medium">AI 已为你自动选择「{modeMeta(plan.mode).label}」</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-stone">
                  根据 {formatDistance(plan.distanceMeters)} 的路线跨度与你的偏好，AI 判断这条线整体更适合以
                  「{modeMeta(plan.mode).label}」为主。想自己控制时可以随时切换具体交通方式。
                </p>
              </div>
            </div>
          )}

          {suggested && SuggestedIcon && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-pine/25 bg-pine/[0.06] px-4 py-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine text-white">
                  <SuggestedIcon size={15} />
                </span>
                <div>
                  <p className="text-xs font-medium">
                    AI 更推荐用「{modeMeta(suggested).label}」走这条线
                  </p>
                  <p className="mt-0.5 text-[10px] text-stone">
                    当前按{modeMeta(plan.mode).label}计算；切换后会用同样的地点重新规划路径与耗时。
                  </p>
                </div>
              </div>
              <button type="button" onClick={applySuggestedMode} disabled={planMutation.isPending} className="btn-outline btn-sm">
                {planMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                切换并重算
              </button>
            </div>
          )}

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
            <RouteMap
              waypoints={plan.waypoints}
              polyline={plan.polyline}
              city={city || plan.city}
              mode={plan.mode}
            />

            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "站点", value: String(plan.waypoints.length) },
                  { label: "距离", value: formatDistance(plan.distanceMeters) },
                  { label: "预计耗时", value: formatDuration(plan.durationSeconds) },
                ].map((stat) => (
                  <div key={stat.label} className="surface px-3 py-4 text-center">
                    <p className="display text-2xl font-medium">{stat.value}</p>
                    <p className="mt-1 text-[10px] text-stone">{stat.label}</p>
                  </div>
                ))}
              </div>

              <div className="surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">按这个顺序走</p>
                  <span className="flex items-center gap-1 text-[10px] text-stone">
                    {(() => {
                      const Icon = modeMeta(plan.mode).icon;
                      return <Icon size={11} />;
                    })()}
                    {modeMeta(plan.mode).label}
                  </span>
                </div>
                <ol className="mt-4">
                  {plan.waypoints.map((w, i) => {
                    const segment = plan.segments?.[i];
                    const SegmentIcon = segment ? modeMeta(segment.mode).icon : null;
                    return (
                      <li key={`${w.name}-${i}`}>
                        <div className="relative flex gap-3 pb-3">
                          {i < plan.waypoints.length - 1 && (
                            <span className="absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-px border-l border-dashed border-line" />
                          )}
                          <span className="z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[10px] text-paper">
                            {i + 1}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <p className="text-xs font-medium">{w.name}</p>
                            <p className="mt-0.5 line-clamp-1 text-[10px] text-stone">
                              {waypointAddress(w, city || plan.city)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-start gap-0.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => copyAddress(w)}
                              className="rounded p-1 text-stone transition hover:text-coral"
                              title="复制地址"
                              aria-label={`复制 ${w.name} 的地址`}
                            >
                              <Copy size={11} />
                            </button>
                            <a
                              href={amapNavigationUrl(w, plan.mode, city || plan.city)}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded p-1 text-stone transition hover:text-coral"
                              title="在高德中导航"
                              aria-label={`导航到 ${w.name}`}
                            >
                              <Navigation size={11} />
                            </a>
                          </div>
                        </div>
                        {segment && SegmentIcon && i < plan.waypoints.length - 1 && (
                          <div className="mb-3 ml-10 flex items-center gap-1.5 text-[9px] text-stone">
                            <SegmentIcon size={11} className="text-pine" />
                            <span>
                              {modeMeta(segment.mode).label} {formatDistance(segment.distanceMeters)} ·{" "}
                              {formatDuration(segment.durationSeconds)}
                            </span>
                            {segment.note && <span className="text-stone/60">· {segment.note}</span>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>

              <Link to={`/create?city=${encodeURIComponent(city)}`} className="btn-outline w-full">
                带上这条路线去发布照片
              </Link>
            </div>
          </div>

          {plan.suggestions && plan.suggestions.length > 0 && (
            <div className="mt-8">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="kicker flex items-center gap-1.5">
                    <Wand2 size={11} /> AI Trade-offs
                  </p>
                  <h3 className="display mt-2 text-xl font-medium">还想换一种走法？</h3>
                </div>
                <p className="hidden text-[10px] text-stone sm:block">点击方案，AI 会按同样的地点重新计算</p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {plan.suggestions.map((suggestion) => {
                  const SuggestionIcon = modeMeta(suggestion.mode || plan.mode).icon;
                  const applies = Boolean(suggestion.mode || suggestion.preferences?.length);
                  return (
                    <div key={suggestion.id} className="surface flex flex-col p-4">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-coral-soft text-coral-dark">
                          <SuggestionIcon size={13} />
                        </span>
                        <p className="text-xs font-medium">{suggestion.label}</p>
                      </div>
                      <p className="mt-2.5 flex-1 text-[11px] leading-relaxed text-stone">{suggestion.description}</p>
                      {suggestion.tradeoff && (
                        <p className="mt-2 text-[10px] leading-relaxed text-stone/70">取舍：{suggestion.tradeoff}</p>
                      )}
                      {suggestion.mode && (
                        <span className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 text-[9px] text-stone">
                          <SuggestionIcon size={9} />
                          {modeMeta(suggestion.mode).label}
                        </span>
                      )}
                      {applies && (
                        <button
                          type="button"
                          onClick={() => applySuggestion(suggestion)}
                          disabled={planMutation.isPending}
                          className="btn-ghost btn-sm mt-3 w-full justify-center border border-line"
                        >
                          <Sparkles size={11} />
                          按这个方案重算
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {plan.tips && plan.tips.length > 0 && (
            <div className="surface mt-6 p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Lightbulb size={14} className="text-gold" />
                <p className="text-sm font-medium">AI 给你的路上提醒</p>
              </div>
              <ul className="mt-3 grid gap-2 text-[11px] leading-relaxed text-stone sm:grid-cols-2">
                {plan.tips.map((tip, i) => (
                  <li key={`${tip}-${i}`} className="flex gap-2 rounded-lg bg-cream/45 px-3 py-2.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-coral" />
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 社区路线 */}
      {savedRoutes.data && savedRoutes.data.items.length > 0 && (
        <section className="mt-16">
          <div className="flex items-end justify-between">
            <div>
              <p className="kicker">Shared Routes</p>
              <h2 className="display mt-2 text-2xl font-medium">别人走过的路线</h2>
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedRoutes.data.items.slice(0, 6).map((route) => {
              const Icon = modeMeta(route.mode).icon;
              return (
                <Link key={route.id} to={`/routes/${route.id}`} className="surface group flex flex-col overflow-hidden transition hover:border-stone/40">
                  <RouteArtwork
                    points={route.waypoints}
                    title={route.title}
                    city={route.city}
                    distanceMeters={route.distanceMeters}
                    durationSeconds={route.durationSeconds}
                    variant="wide"
                    showTitle={false}
                    className="aspect-[16/9]"
                  />
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-2 text-[10px] text-stone">
                      <span className="rounded-full bg-ink/5 px-2 py-0.5">{route.city}</span>
                      <span className="flex items-center gap-1">
                        <Icon size={10} /> {modeMeta(route.mode).label}
                      </span>
                      <span>{formatDate(route.createdAt)}</span>
                    </div>
                    <h3 className="display mt-2.5 line-clamp-1 text-lg font-medium group-hover:text-coral">{route.title}</h3>
                    <p className="mt-1.5 text-[11px] text-stone">
                      {route.waypoints.length} 站 · {formatDistance(route.distanceMeters)} · {formatDuration(route.durationSeconds)}
                    </p>
                    <span className="mt-auto flex items-center gap-1 pt-3 text-[10px] text-coral">
                      <RouteIcon size={11} /> 查看路线
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
