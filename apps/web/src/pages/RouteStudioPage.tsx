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
  Wallet,
  X,
} from "lucide-react";
import type {
  RoutePreference,
  RoutePlan,
  RouteSuggestion,
  TravelMode,
  Waypoint,
} from "@photrail/shared";
import {
  CITY_OPTIONS,
  CITY_OPTIONS_EN,
  ROUTE_PREFERENCES,
  formatDistance,
  formatDuration,
} from "@photrail/shared";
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
  modeHint,
  modeLabel,
  modeMeta,
  waypointAddress,
} from "@/lib/route";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import * as api from "@/api";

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

const GENERATED_LABEL_KEYS: Record<string, MessageKey> = {
  deepseek: "guideRoute.common.planningDeepSeek",
  claude: "guideRoute.common.planningClaude",
  builtin: "guideRoute.common.planningBuiltin",
};

interface PlanOverrides {
  mode?: TravelMode;
  preferences?: RoutePreference[];
}

export function RouteStudioPage() {
  const { locale, t } = useLocale();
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
    onError: (err) => toast(err instanceof Error ? err.message : t("guideRoute.routeStudio.planFailed"), "error"),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!plan) throw new Error(t("guideRoute.routeStudio.nothingToSave"));
      if (!user) {
        navigate(`/auth?next=${encodeURIComponent("/routes")}`);
        const err = new Error(t("guideRoute.common.loginFirst"));
        err.name = "LoginRequiredError";
        throw err;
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
      toast(t("guideRoute.routeStudio.saved"));
      void savedRoutes.refetch();
      if (res.route.id) navigate(`/routes/${res.route.id}`);
    },
    onError: (err) => {
      if (err instanceof Error && err.name === "LoginRequiredError") return;
      toast(err instanceof Error ? err.message : t("guideRoute.common.saveFailed"), "error");
    },
  });

  function addPoi(id: string) {
    const poi = pois.data?.items.find((p) => p.id === id);
    if (!poi) return;
    if (points.some((p) => p.poiId === id)) return;
    if (points.length >= 12) {
      toast(t("guideRoute.routeStudio.maxStops"), "info");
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
    toast(t("guideRoute.routeStudio.applyingSuggestion", { label: suggestion.label }), "info");
    planMutation.mutate({ mode: nextMode, preferences: nextPrefs });
  }

  function applySuggestedMode() {
    if (!plan?.suggestedMode || planMutation.isPending) return;
    const next = plan.suggestedMode;
    setMode(next);
    toast(t("guideRoute.routeStudio.switchingMode", { mode: modeLabel(next, locale) }), "info");
    planMutation.mutate({ mode: next });
  }

  async function copyAddress(point: Waypoint) {
    try {
      await copyText(waypointAddress(point, city));
      toast(t("guideRoute.routeStudio.addressCopied"), "success");
    } catch {
      toast(t("guideRoute.common.copyFailedAddress"), "error");
    }
  }

  const suggested = plan?.suggestedMode && plan.suggestedMode !== plan.mode ? plan.suggestedMode : "";
  const SuggestedIcon = suggested ? modeMeta(suggested).icon : null;

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="kicker">{t("guideRoute.routeStudio.kicker")}</p>
          <h1 className="display mt-3 text-[30px] font-medium leading-[1.35] tracking-tight sm:text-[34px]">
            {t("guideRoute.routeStudio.heroLine1")}
            <br />
            {t("guideRoute.routeStudio.heroLine2")}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-soft/85">
            {t("guideRoute.routeStudio.heroDesc")}
          </p>
        </div>
        <div className="hidden flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone sm:flex">
          <span className="flex items-center gap-1.5">
            <RouteIcon size={14} strokeWidth={1.5} />
            {t("guideRoute.routeStudio.featureSort")}
          </span>
          <span className="flex items-center gap-1.5">
            <Navigation size={14} strokeWidth={1.5} />
            {t("guideRoute.routeStudio.featureModes")}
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
                  {locale === "en" ? CITY_OPTIONS_EN[c] ?? c : c}
                </button>
              ))}
            </div>
            <div className="relative mt-3">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("guideRoute.routeStudio.searchPlaceholder", { city: locale === "en" ? CITY_OPTIONS_EN[city] ?? city : city })}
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
                    <p className="mt-0.5 truncate text-[11px] text-stone">
                      {poi.district} · {poi.category} · {poi.ticketPrice}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                      chosen ? "border-ink bg-ink text-paper" : "border-line text-stone",
                    )}
                  >
                    {chosen ? <Check size={13} strokeWidth={1.5} /> : <Plus size={13} strokeWidth={1.5} />}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && !pois.isLoading && (
              <p className="p-6 text-center text-xs text-stone">{t("guideRoute.routeStudio.noMatches")}</p>
            )}
          </div>
        </div>

        {/* 已选 + AI 设置 */}
        <div className="surface p-5 sm:p-6 lg:sticky lg:top-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{t("guideRoute.routeStudio.stopsTitle")}</p>
            <span className="font-mono text-[11px] tabular-nums text-stone">{points.length} / 12</span>
          </div>

          <div className="mt-3 max-h-[230px] space-y-2 overflow-y-auto pr-0.5">
            {points.length === 0 && (
              <div className="rounded-lg border border-dashed border-line px-4 py-7 text-center">
                <MapPin size={18} strokeWidth={1.5} className="mx-auto text-stone/60" />
                <p className="mt-2 text-xs text-stone">{t("guideRoute.routeStudio.emptyStops")}</p>
              </div>
            )}
            {points.map((p, i) => (
              <div key={p.poiId || p.name} className="flex items-center gap-2.5 rounded-lg border border-line bg-cream/40 px-3 py-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-paper font-mono text-[10px] text-stone">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{p.name}</p>
                  <p className="truncate text-[11px] text-stone">
                    {p.address || `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="p-1 text-stone transition hover:text-ink disabled:opacity-25" aria-label={t("guideRoute.routeStudio.moveUpAria")}>
                    <ArrowUp size={12} />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === points.length - 1} className="p-1 text-stone transition hover:text-ink disabled:opacity-25" aria-label={t("guideRoute.routeStudio.moveDownAria")}>
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPoints((prev) => prev.filter((_, idx) => idx !== i));
                      setPlan(null);
                    }}
                    className="p-1 text-stone transition hover:text-like"
                    aria-label={t("guideRoute.routeStudio.removeAria")}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <p className="label mt-5">{t("guideRoute.routeStudio.transportTitle")}</p>
          <button
            type="button"
            onClick={() => chooseMode("auto")}
            className={cn(
              "mt-2 flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition",
              mode === "auto"
                ? "border-ink bg-mist/60 text-ink"
                : "border-line text-stone hover:border-ink/30 hover:text-ink",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                mode === "auto" ? "bg-ink text-paper" : "bg-ink/5 text-stone",
              )}
            >
              <AUTO_META.icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium">{t("guideRoute.routeStudio.autoOptionTitle")}</span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-stone">
                {t("guideRoute.routeStudio.autoOptionDesc")}
              </span>
            </span>
            {mode === "auto" && <Check size={14} className="shrink-0" />}
          </button>

          <p className="mt-3 text-[11px] text-stone">{t("guideRoute.routeStudio.manualModeHint")}</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {NEW_MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={modeHint(m.id, locale)}
                  onClick={() => chooseMode(m.id)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg border px-1 py-2.5 text-[11px] leading-tight transition",
                    mode === m.id
                      ? "border-ink bg-mist/60 text-ink"
                      : "border-line text-stone hover:border-ink/30 hover:text-ink",
                  )}
                >
                  <Icon size={16} />
                  {modeLabel(m.id, locale)}
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <p className="label">{t("guideRoute.routeStudio.preferencesTitle")}</p>
            <span className="text-[11px] text-stone">{t("guideRoute.routeStudio.preferencesHint")}</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {ROUTE_PREFERENCES.map((pref) => {
              const Icon = PREFERENCE_ICONS[pref.id];
              const active = preferences.includes(pref.id);
              return (
                <button
                  key={pref.id}
                  type="button"
                  title={locale === "en" ? pref.hintEn : pref.hint}
                  onClick={() => togglePreference(pref.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] transition",
                    active
                      ? "border-ink bg-mist/60 text-ink"
                      : "border-line text-stone hover:border-ink/30 hover:text-ink",
                  )}
                >
                  <Icon size={12} />
                  {locale === "en" ? pref.labelEn : pref.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="label">{t("guideRoute.routeStudio.budgetLabel")}</span>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] text-stone">¥</span>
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
              <span className="label">{t("guideRoute.routeStudio.notesLabel")}</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder={t("guideRoute.routeStudio.notesPlaceholder")}
                className="field py-2 text-xs"
              />
            </label>
          </div>

          <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-line px-4 py-3">
            <span>
              <span className="block text-xs font-medium">{t("guideRoute.routeStudio.optimizeTitle")}</span>
              <span className="mt-0.5 block text-[11px] text-stone">{t("guideRoute.routeStudio.optimizeHint")}</span>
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
              <span className="block h-6 w-10 rounded-full bg-line transition peer-checked:bg-ink" />
              <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
            </span>
          </label>

          <button
            type="button"
            disabled={points.length < 2 || planMutation.isPending}
            onClick={() => planMutation.mutate({})}
            className="btn-primary mt-4 w-full py-3"
          >
            {planMutation.isPending ? (
              <Loader2 size={16} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <RouteIcon size={16} strokeWidth={1.5} />
            )}
            {planMutation.isPending ? t("guideRoute.routeStudio.planning") : t("guideRoute.routeStudio.generate")}
          </button>
          {points.length === 1 && <p className="mt-2 text-center text-[11px] text-stone">{t("guideRoute.routeStudio.needTwoStops")}</p>}
          {preferences.length > 0 && (
            <p className="mt-2 text-center text-[11px] leading-relaxed text-stone">
              {t("guideRoute.routeStudio.prefPriority", {
                prefs: preferences
                  .map((p) => {
                    const pref = ROUTE_PREFERENCES.find((x) => x.id === p);
                    if (!pref) return null;
                    return locale === "en" ? pref.labelEn : pref.label;
                  })
                  .filter(Boolean)
                  .join(locale === "en" ? ", " : "、"),
              })}
            </p>
          )}
        </div>
      </div>

      {/* 结果 */}
      {plan && (
        <section id="route-result" className="mt-14 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="kicker flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{t("guideRoute.routeStudio.routeGenerated")}</span>
                <span className="text-stone/70">·</span>
                <span>{plan.generatedBy && GENERATED_LABEL_KEYS[plan.generatedBy] ? t(GENERATED_LABEL_KEYS[plan.generatedBy]) : t("guideRoute.common.aiPlanFallback")}</span>
                {plan.aiMode && (
                  <>
                    <span className="text-stone/70">·</span>
                    <span>{t("guideRoute.routeStudio.aiPickedMode", { mode: modeLabel(plan.mode, locale) })}</span>
                  </>
                )}
              </p>
              <h2 className="display mt-2 text-[24px] font-medium sm:text-[26px]">{plan.title}</h2>
              <p className="mt-2 max-w-2xl text-xs leading-relaxed text-stone">{plan.summary}</p>
              {plan.strategy && (
                <p className="mt-2 border-l-2 border-line pl-3 text-[11px] leading-relaxed text-stone/90">
                  {plan.strategy}
                </p>
              )}
            </div>
            <button type="button" onClick={() => saveMutation.mutate()} className="btn-primary btn-sm" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : <Save size={14} strokeWidth={1.5} />}
              {t("guideRoute.routeStudio.saveAndShare")}
            </button>
          </div>

          {plan.aiMode && (
            <div className="mt-5 flex items-start gap-3 rounded-lg border border-line bg-cream/50 px-4 py-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink">
                <AUTO_META.icon size={15} strokeWidth={1.5} />
              </span>
              <div>
                <p className="text-xs font-medium">{t("guideRoute.routeStudio.aiModeTitle", { mode: modeLabel(plan.mode, locale) })}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
                  {t("guideRoute.routeStudio.aiModeDesc", {
                    distance: formatDistance(plan.distanceMeters),
                    mode: modeLabel(plan.mode, locale),
                  })}
                </p>
              </div>
            </div>
          )}

          {suggested && SuggestedIcon && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-cream/50 px-4 py-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink-soft">
                  <SuggestedIcon size={15} strokeWidth={1.5} />
                </span>
                <div>
                  <p className="text-xs font-medium">
                    {t("guideRoute.routeStudio.suggestedTitle", { mode: modeLabel(suggested, locale) })}
                  </p>
                  <p className="mt-0.5 text-[11px] text-stone">
                    {t("guideRoute.routeStudio.suggestedDesc", { mode: modeLabel(plan.mode, locale) })}
                  </p>
                </div>
              </div>
              <button type="button" onClick={applySuggestedMode} disabled={planMutation.isPending} className="btn-outline btn-sm">
                {planMutation.isPending ? <Loader2 size={13} strokeWidth={1.5} className="animate-spin" /> : <RouteIcon size={13} strokeWidth={1.5} />}
                {t("guideRoute.routeStudio.switchAndRecalc")}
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
              <div className="surface divide-y divide-line">
                {[
                  { label: t("guideRoute.common.stopsStat"), value: t("guideRoute.common.stopsCount", { count: plan.waypoints.length }) },
                  { label: t("guideRoute.common.distanceStat"), value: formatDistance(plan.distanceMeters) },
                  { label: t("guideRoute.common.durationStat"), value: formatDuration(plan.durationSeconds) },
                ].map((stat) => (
                  <div key={stat.label} className="flex items-baseline justify-between gap-4 px-4 py-3">
                    <span className="text-xs text-stone">{stat.label}</span>
                    <span className="display text-lg font-medium tabular-nums">{stat.value}</span>
                  </div>
                ))}
              </div>

              <div className="surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">{t("guideRoute.routeStudio.followOrder")}</p>
                  <span className="flex items-center gap-1 text-[11px] text-stone">
                    {(() => {
                      const Icon = modeMeta(plan.mode).icon;
                      return <Icon size={11} />;
                    })()}
                    {modeLabel(plan.mode, locale)}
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
                          <span className="z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-paper font-mono text-[10px] text-stone">
                            {i + 1}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <p className="text-xs font-medium">{w.name}</p>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-stone">
                              {waypointAddress(w, city || plan.city)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-start gap-0.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => copyAddress(w)}
                              className="rounded p-1 text-stone transition hover:text-ink"
                              title={t("guideRoute.common.copyAddressTitle")}
                              aria-label={t("guideRoute.common.copyAddressAria", { name: w.name })}
                            >
                              <Copy size={11} />
                            </button>
                            <a
                              href={amapNavigationUrl(w, plan.mode, city || plan.city)}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded p-1 text-stone transition hover:text-ink"
                              title={t("guideRoute.common.navigateAmapTitle")}
                              aria-label={t("guideRoute.common.navigateToAria", { name: w.name })}
                            >
                              <Navigation size={11} />
                            </a>
                          </div>
                        </div>
                        {segment && SegmentIcon && i < plan.waypoints.length - 1 && (
                          <div className="mb-3 ml-10 flex items-center gap-1.5 text-[11px] text-stone">
                            <SegmentIcon size={12} strokeWidth={1.5} />
                            <span>
                              {modeLabel(segment.mode, locale)} {formatDistance(segment.distanceMeters)} ·{" "}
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
                {t("guideRoute.routeStudio.publishWithRoute")}
              </Link>
            </div>
          </div>

          {plan.suggestions && plan.suggestions.length > 0 && (
            <div className="mt-8">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="kicker">{t("guideRoute.routeStudio.tradeoffsKicker")}</p>
                  <h3 className="display mt-2 text-xl font-medium">{t("guideRoute.routeStudio.tradeoffsTitle")}</h3>
                </div>
                <p className="hidden text-[11px] text-stone sm:block">{t("guideRoute.routeStudio.tradeoffsHint")}</p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {plan.suggestions.map((suggestion) => {
                  const SuggestionIcon = modeMeta(suggestion.mode || plan.mode).icon;
                  const applies = Boolean(suggestion.mode || suggestion.preferences?.length);
                  return (
                    <div key={suggestion.id} className="surface flex flex-col p-4">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-cream text-stone">
                          <SuggestionIcon size={13} strokeWidth={1.5} />
                        </span>
                        <p className="text-xs font-medium">{suggestion.label}</p>
                      </div>
                      <p className="mt-2.5 flex-1 text-[11px] leading-relaxed text-stone">{suggestion.description}</p>
                      {suggestion.tradeoff && (
                        <p className="mt-2 text-[11px] leading-relaxed text-stone/70">{t("guideRoute.common.tradeoff", { value: suggestion.tradeoff })}</p>
                      )}
                      {suggestion.mode && (
                        <span className="mt-2 inline-flex w-fit items-center gap-1 text-[11px] text-stone">
                          <SuggestionIcon size={11} strokeWidth={1.5} />
                          {modeLabel(suggestion.mode, locale)}
                        </span>
                      )}
                      {applies && (
                        <button
                          type="button"
                          onClick={() => applySuggestion(suggestion)}
                          disabled={planMutation.isPending}
                          className="btn-ghost btn-sm mt-3 w-full justify-center border border-line"
                        >
                          <RouteIcon size={13} strokeWidth={1.5} />
                          {t("guideRoute.routeStudio.applySuggestion")}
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
                <Lightbulb size={15} strokeWidth={1.5} className="text-stone" />
                <p className="text-sm font-medium">{t("guideRoute.routeStudio.tipsTitle")}</p>
              </div>
              <ul className="mt-3 grid gap-2 text-[11px] leading-relaxed text-stone sm:grid-cols-2">
                {plan.tips.map((tip, i) => (
                  <li key={`${tip}-${i}`} className="flex gap-2 rounded-lg bg-cream/45 px-3 py-2.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-stone/60" />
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
              <p className="kicker">{t("guideRoute.routeStudio.communityKicker")}</p>
              <h2 className="display mt-2 text-[26px] font-medium">{t("guideRoute.routeStudio.communityTitle")}</h2>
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
                    <div className="flex items-center gap-2 text-[11px] text-stone">
                      <span className="text-ink-soft">{locale === "en" ? CITY_OPTIONS_EN[route.city] ?? route.city : route.city}</span>
                      <span className="flex items-center gap-1">
                        <Icon size={12} strokeWidth={1.5} /> {modeLabel(route.mode, locale)}
                      </span>
                      <span className="ml-auto font-mono tabular-nums">{formatDate(route.createdAt)}</span>
                    </div>
                    <h3 className="display mt-2.5 line-clamp-1 text-lg font-medium group-hover:text-ink-soft">{route.title}</h3>
                    <p className="mt-1.5 text-xs tabular-nums text-stone">
                      {t("guideRoute.routeStudio.routeStats", {
                        count: route.waypoints.length,
                        distance: formatDistance(route.distanceMeters),
                        duration: formatDuration(route.durationSeconds),
                      })}
                    </p>
                    <span className="mt-auto flex items-center gap-1 pt-3 text-xs text-ink-soft group-hover:text-ink">
                      <RouteIcon size={13} strokeWidth={1.5} /> {t("guideRoute.routeStudio.viewRoute")}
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
