import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Backpack,
  CalendarDays,
  Check,
  ChevronRight,
  CircleDollarSign,
  Compass,
  Loader2,
  MapPin,
  RefreshCw,
  Save,
} from "lucide-react";
import type { Guide, GuideRequest, Pace } from "@photrail/shared";
import {
  CITY_OPTIONS,
  CITY_OPTIONS_EN,
  INTEREST_OPTIONS,
  INTEREST_OPTIONS_EN,
  PACE_OPTIONS,
  TRAVELER_TYPES,
} from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { MapView } from "@/components/MapView";
import { GuideArtwork, getGuidePoints } from "@/components/PostVisual";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { cn, formatDate } from "@/lib/utils";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import * as api from "@/api";

const LOADING_LINE_KEYS: MessageKey[] = [
  "guideRoute.guideStudio.loadingArchives",
  "guideRoute.guideStudio.loadingSort",
  "guideRoute.guideStudio.loadingBudget",
  "guideRoute.guideStudio.loadingSunset",
  "guideRoute.guideStudio.loadingNote",
];

const initialRequest: GuideRequest = {
  city: "杭州",
  days: 3,
  budget: 2800,
  interests: ["自然风光", "人文古迹"],
  pace: "balanced",
  travelerType: "solo",
  extraNotes: "",
};

export function GuideStudioPage() {
  const { locale, t } = useLocale();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [req, setReq] = useState<GuideRequest>({
    ...initialRequest,
    city: params.get("city") || initialRequest.city,
  });
  const [guide, setGuide] = useState<Guide | null>(null);
  const [cached, setCached] = useState(false);
  const [line, setLine] = useState(0);

  const generate = useMutation({
    mutationFn: (payload: GuideRequest) => api.generateGuide(payload),
    onSuccess: (res) => {
      setGuide(res.guide);
      setCached(res.cached);
      window.setTimeout(() => document.getElementById("guide-result")?.scrollIntoView({ behavior: "smooth" }), 80);
    },
    onError: (err) => toast(err instanceof Error ? err.message : t("guideRoute.guideStudio.generateFailed"), "error"),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!guide) throw new Error(t("guideRoute.guideStudio.nothingToSave"));
      if (!user) {
        navigate(`/auth?next=${encodeURIComponent("/ai")}`);
        const err = new Error(t("guideRoute.common.loginFirst"));
        err.name = "LoginRequiredError";
        throw err;
      }
      return api.saveGuide({
        title: guide.title,
        city: guide.city,
        days: guide.days,
        budget: guide.budget,
        interests: guide.interests,
        content: guide.content,
        generatedBy: guide.generatedBy,
        visibility: "public",
      });
    },
    onSuccess: (res) => {
      toast(t("guideRoute.guideStudio.saved"));
      if (res.guide.id) navigate(`/guides/${res.guide.id}`);
    },
    onError: (err) => {
      if (err instanceof Error && err.name === "LoginRequiredError") return;
      toast(err instanceof Error ? err.message : t("guideRoute.common.saveFailed"), "error");
    },
  });

  const recent = useQuery({ queryKey: ["guides", "recent"], queryFn: () => api.fetchGuides({ limit: 6 }) });

  useEffect(() => {
    if (!generate.isPending) return;
    setLine(0);
    const timer = window.setInterval(() => setLine((v) => (v + 1) % LOADING_LINE_KEYS.length), 2600);
    return () => window.clearInterval(timer);
  }, [generate.isPending]);

  function toggleInterest(value: string) {
    setReq((prev) => {
      const exists = prev.interests.includes(value);
      if (exists) return { ...prev, interests: prev.interests.filter((i) => i !== value) };
      if (prev.interests.length >= 5) {
        toast(t("guideRoute.guideStudio.maxInterests"), "info");
        return prev;
      }
      return { ...prev, interests: [...prev.interests, value] };
    });
  }

  const mapPoints = useMemo(() => {
    if (!guide) return [];
    return guide.content.days
      .flatMap((d) => d.items)
      .filter((item) => item.lat && item.lng)
      .slice(0, 16)
      .map((item) => ({ lng: item.lng as number, lat: item.lat as number, label: item.poiName || item.title }));
  }, [guide]);

  const totalBudget = guide?.content.budgetBreakdown.reduce((sum, b) => sum + b.amount, 0) ?? 0;

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-8">
      {/* 标题 */}
      <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="kicker">{t("guideRoute.guideStudio.kicker")}</p>
          <h1 className="display mt-3 text-[30px] font-medium leading-[1.35] tracking-tight sm:text-[34px]">
            {t("guideRoute.guideStudio.heroLine1")}
            <br />
            {t("guideRoute.guideStudio.heroLine2")}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-soft/85">
            {t("guideRoute.guideStudio.heroDesc")}
          </p>
        </div>
        <div className="hidden flex-col items-end gap-1 text-right text-[11px] leading-relaxed text-stone lg:flex">
          <span className="font-medium text-ink">{t("guideRoute.guideStudio.engineTitle")}</span>
          <span>{t("guideRoute.guideStudio.engineOnline")}</span>
          <span>{t("guideRoute.guideStudio.engineOffline")}</span>
        </div>
      </div>

      <div className="mt-9 grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        {/* 表单 */}
        <form
          className="surface p-5 sm:p-7"
          onSubmit={(e) => {
            e.preventDefault();
            generate.mutate(req);
          }}
        >
          <div>
            <span className="label">{t("guideRoute.guideStudio.destination")}</span>
            <div className="flex flex-wrap gap-2">
              {CITY_OPTIONS.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, city }))}
                  className={cn("chip px-4 py-2", req.city === city && "chip-active")}
                >
                  {req.city === city && <Check size={12} />}
                  {locale === "en" ? CITY_OPTIONS_EN[city] ?? city : city}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <span className="label">{t("guideRoute.guideStudio.tripDays")}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, days: Math.max(1, p.days - 1) }))}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-lg text-stone transition hover:border-ink hover:text-ink"
                >
                  −
                </button>
                <div className="flex-1 rounded-lg border border-line bg-cream/60 py-2 text-center">
                  <span className="display text-2xl font-medium">{req.days}</span>
                  <span className="ml-1 text-xs text-stone">{t("guideRoute.guideStudio.dayUnit")}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, days: Math.min(10, p.days + 1) }))}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-lg text-stone transition hover:border-ink hover:text-ink"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="budget">{t("guideRoute.guideStudio.totalBudget")}</label>
              <div className="relative">
                <CircleDollarSign size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                <input
                  id="budget"
                  type="number"
                  min={0}
                  step={100}
                  value={req.budget}
                  onChange={(e) => setReq((p) => ({ ...p, budget: Number(e.target.value) }))}
                  className="field pl-10"
                />
              </div>
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-2 flex items-end justify-between">
              <span className="label mb-0">{t("guideRoute.guideStudio.interests")}</span>
              <span className="text-[11px] text-stone">{t("guideRoute.guideStudio.interestsCount", { count: req.interests.length })}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map((interest) => (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={cn("chip", req.interests.includes(interest) && "chip-active")}
                >
                  {locale === "en" ? INTEREST_OPTIONS_EN[interest] ?? interest : interest}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <span className="label">{t("guideRoute.guideStudio.pace")}</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {PACE_OPTIONS.map((pace) => (
                <button
                  key={pace.id}
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, pace: pace.id as Pace }))}
                  className={cn(
                    "rounded-lg border p-3.5 text-left transition",
                    req.pace === pace.id ? "border-ink bg-mist/60" : "border-line hover:border-ink/30",
                  )}
                >
                  <span className="text-sm font-medium text-ink">{locale === "en" ? pace.labelEn : pace.label}</span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-stone">{locale === "en" ? pace.hintEn : pace.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <span className="label">{t("guideRoute.guideStudio.traveler")}</span>
            <div className="flex flex-wrap gap-2">
              {TRAVELER_TYPES.map((traveler) => (
                <button
                  key={traveler.id}
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, travelerType: traveler.id }))}
                  className={cn("chip", req.travelerType === traveler.id && "chip-active")}
                >
                  {locale === "en" ? traveler.labelEn : traveler.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <label className="label" htmlFor="notes">{t("guideRoute.guideStudio.extraNotes")}</label>
            <textarea
              id="notes"
              rows={3}
              value={req.extraNotes}
              onChange={(e) => setReq((p) => ({ ...p, extraNotes: e.target.value }))}
              maxLength={300}
              placeholder={t("guideRoute.guideStudio.notesPlaceholder")}
              className="field resize-none"
            />
          </div>

          <button type="submit" disabled={generate.isPending} className="btn-primary mt-6 w-full py-3.5">
            {generate.isPending ? <Loader2 size={16} strokeWidth={1.5} className="animate-spin" /> : null}
            {generate.isPending ? t("guideRoute.guideStudio.generating") : guide ? t("guideRoute.guideStudio.regenerate") : t("guideRoute.guideStudio.generate")}
            {!generate.isPending && <ArrowRight size={15} strokeWidth={1.5} />}
          </button>

          {generate.isPending && (
            <p className="mt-3 text-center text-[11px] text-stone">{t(LOADING_LINE_KEYS[line])}</p>
          )}
        </form>

        {/* 侧栏 */}
        <aside className="space-y-4 lg:sticky lg:top-6">
          <div className="surface overflow-hidden">
            <SmartImage
              src="https://picsum.photos/seed/photrail-hangzhou-tea/800/560"
              alt={t("guideRoute.guideStudio.asideAlt")}
              seed="ai-aside"
              className="aspect-[4/3]"
            />
            <div className="p-5">
              <p className="kicker">{t("guideRoute.guideStudio.howToKicker")}</p>
              <ol className="mt-3 space-y-3 text-xs leading-relaxed text-ink-soft/80">
                {[
                  t("guideRoute.guideStudio.howTo1"),
                  t("guideRoute.guideStudio.howTo2"),
                  t("guideRoute.guideStudio.howTo3"),
                  t("guideRoute.guideStudio.howTo4"),
                ].map((text, i) => (
                  <li key={text} className="flex gap-3">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line font-mono text-[10px] text-stone">
                      {i + 1}
                    </span>
                    {text}
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="surface p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{t("guideRoute.guideStudio.latestGuides")}</p>
              <Link to="/explore" className="text-xs text-stone hover:text-ink">
                {t("guideRoute.guideStudio.more")}
              </Link>
            </div>
            <div className="mt-3 space-y-3">
              {(recent.data?.items ?? []).slice(0, 3).map((g) => (
                <Link key={g.id} to={`/guides/${g.id}`} className="group flex items-center gap-3">
                  <GuideArtwork
                    title={g.title}
                    city={g.city}
                    days={g.days}
                    budget={g.budget}
                    points={getGuidePoints(g.content)}
                    seed={g.id || g.title}
                    variant="mini"
                    className="h-10 w-10 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium group-hover:text-ink">{g.title}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-stone">
                      <span>{locale === "en" ? CITY_OPTIONS_EN[g.city] ?? g.city : g.city}</span>
                      <span>·</span>
                      <span>{t("guideRoute.common.daysCount", { count: g.days })}</span>
                    </p>
                  </div>
                  <ChevronRight size={13} className="ml-auto shrink-0 text-stone/50" />
                </Link>
              ))}
              {recent.data?.items.length === 0 && (
                <p className="text-[11px] text-stone">{t("guideRoute.guideStudio.noGuides")}</p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* 生成结果 */}
      {guide && (
        <section id="guide-result" className="mt-14 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="kicker">
                {cached ? t("guideRoute.guideStudio.fromCache") : guide.generatedBy === "deepseek" ? t("guideRoute.common.generatedDeepSeek") : guide.generatedBy === "claude" ? t("guideRoute.common.generatedClaude") : t("guideRoute.common.generatedBuiltin")}
              </p>
              <h2 className="display mt-2 text-[24px] font-medium sm:text-[26px]">{guide.title}</h2>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => generate.mutate(req)} className="btn-outline btn-sm" disabled={generate.isPending}>
                <RefreshCw size={13} /> {t("guideRoute.guideStudio.refresh")}
              </button>
              <button type="button" onClick={() => save.mutate()} className="btn-primary btn-sm" disabled={save.isPending}>
                {save.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                {t("guideRoute.guideStudio.saveAndShare")}
              </button>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.08fr_0.92fr] lg:items-start">
            <div className="space-y-5">
              <div className="surface p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone">
                  <span className="flex items-center gap-1.5">
                    <MapPin size={13} strokeWidth={1.5} /> {locale === "en" ? CITY_OPTIONS_EN[guide.city] ?? guide.city : guide.city}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CalendarDays size={13} strokeWidth={1.5} /> {t("guideRoute.common.daysCount", { count: guide.days })}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CircleDollarSign size={13} strokeWidth={1.5} /> {t("guideRoute.common.budgetPrefix")}
                    <span className="tabular-nums">{Math.round(guide.budget).toLocaleString()}</span>
                  </span>
                  {guide.interests.map((i) => (
                    <span key={i} className="text-ink-soft">
                      {locale === "en" ? INTEREST_OPTIONS_EN[i] ?? i : i}
                    </span>
                  ))}
                </div>
                <p className="mt-4 text-sm leading-[1.9] text-ink-soft/90">{guide.content.summary}</p>
                {guide.content.highlights.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {guide.content.highlights.map((h) => (
                      <span key={h} className="tag">
                        {h}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {guide.content.days.map((day) => (
                  <div key={day.day} className="surface overflow-hidden">
                    <div className="flex items-center gap-3 border-b border-line/70 bg-cream/40 px-5 py-3.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-cream font-mono text-[11px] text-ink">
                        D{day.day}
                      </span>
                      <div>
                        <p className="display text-lg font-medium leading-tight">{day.theme}</p>
                        <p className="mt-0.5 text-[11px] text-stone">{t("guideRoute.guideStudio.dayStops", { count: day.items.length })}</p>
                      </div>
                    </div>
                    <ol className="divide-y divide-line/60">
                      {day.items.map((item, idx) => (
                        <li key={`${day.day}-${idx}`} className="relative px-5 py-4 pl-[3.9rem]">
                          <span className="absolute left-5 top-5 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-paper font-mono text-[10px] text-stone">
                            {idx + 1}
                          </span>
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                            <span className="font-mono text-[11px] tabular-nums text-stone">{item.time}</span>
                            <h4 className="text-sm font-medium">{item.title}</h4>
                            {item.poiName && (
                              <span className="flex items-center gap-1 text-[11px] text-stone">
                                <MapPin size={12} strokeWidth={1.5} /> {item.poiName}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft/90">{item.description}</p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone">
                            {item.cost && <span>{t("guideRoute.common.costLabel", { value: item.cost })}</span>}
                            {item.tips && <span>{t("guideRoute.common.tipsLabel", { value: item.tips })}</span>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-5 lg:sticky lg:top-6">
              {mapPoints.length > 0 && (
                <MapView points={mapPoints} className="h-[280px] w-full" />
              )}

              <div className="surface p-5">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <CircleDollarSign size={15} strokeWidth={1.5} /> {t("guideRoute.guideStudio.budgetBreakdown")}
                  </p>
                  <span className="display text-lg tabular-nums text-ink">¥{Math.round(totalBudget).toLocaleString()}</span>
                </div>
                <div className="mt-4 space-y-3">
                  {guide.content.budgetBreakdown.map((b) => {
                    const pct = totalBudget > 0 ? Math.round((b.amount / totalBudget) * 100) : 0;
                    return (
                      <div key={b.label}>
                        <div className="flex items-baseline justify-between text-[11px]">
                          <span className="font-medium">{b.label}</span>
                          <span className="text-stone">¥{Math.round(b.amount).toLocaleString()} · {pct}%</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
                          <div className="h-full rounded-full bg-ink/70" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="mt-1 text-[11px] text-stone/80">{b.note}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {guide.content.packing.length > 0 && (
                <div className="surface p-5">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Backpack size={15} strokeWidth={1.5} /> {t("guideRoute.guideStudio.packing")}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {guide.content.packing.map((item) => (
                      <span key={item} className="tag">{item}</span>
                    ))}
                  </div>
                </div>
              )}

              {guide.content.tips.length > 0 && (
                <div className="surface p-5">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Compass size={14} strokeWidth={1.5} /> {t("guideRoute.guideStudio.localTips")}
                  </p>
                  <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-soft">
                    {guide.content.tips.map((tip) => (
                      <li key={tip} className="flex gap-2.5">
                        <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-stone/60" />
                        {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 最近攻略列表（移动端也出现） */}
      {recent.data && recent.data.items.length > 0 && (
        <section className="mt-16">
          <div className="flex items-end justify-between">
            <div>
              <p className="kicker">{t("guideRoute.guideStudio.communityKicker")}</p>
              <h2 className="display mt-2 text-[26px] font-medium">{t("guideRoute.guideStudio.communityTitle")}</h2>
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recent.data.items.slice(0, 6).map((g) => (
              <Link key={g.id} to={`/guides/${g.id}`} className="surface group flex flex-col overflow-hidden transition hover:border-stone/40">
                <GuideArtwork
                  title={g.title}
                  city={g.city}
                  days={g.days}
                  budget={g.budget}
                  highlights={g.content.highlights}
                  points={getGuidePoints(g.content)}
                  seed={g.id || g.title}
                  variant="wide"
                  showTitle={false}
                  className="aspect-[16/9]"
                />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center gap-2 text-[11px] text-stone">
                    <span className="text-ink-soft">{locale === "en" ? CITY_OPTIONS_EN[g.city] ?? g.city : g.city}</span>
                    <span>·</span>
                    <span>{t("guideRoute.common.daysCount", { count: g.days })}</span>
                    <span className="ml-auto font-mono tabular-nums">{formatDate(g.createdAt)}</span>
                  </div>
                  <h3 className="display mt-2.5 line-clamp-2 text-lg font-medium leading-snug group-hover:text-ink-soft">{g.title}</h3>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-stone">{g.content.summary}</p>
                  <span className="mt-auto pt-3 text-xs text-ink-soft group-hover:text-ink">{t("guideRoute.guideStudio.viewGuide")}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
