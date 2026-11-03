import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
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
  Sparkles,
  Wand2,
} from "lucide-react";
import type { Guide, GuideRequest, Pace } from "@trailog/shared";
import { CITY_OPTIONS, INTEREST_OPTIONS, PACE_OPTIONS, TRAVELER_TYPES } from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { MapView } from "@/components/MapView";
import { GuideArtwork, getGuidePoints } from "@/components/PostVisual";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { cn, formatDate } from "@/lib/utils";
import * as api from "@/lib/api";

const LOADING_LINES = [
  "正在翻阅这座城市的景点档案…",
  "按地理位置为每天的站点排顺…",
  "计算交通、门票与用餐预算…",
  "留出看日落和发呆的时间…",
  "写给出发前的你…",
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
    onError: (err) => toast(err instanceof Error ? err.message : "生成失败", "error"),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!guide) throw new Error("还没有可保存的攻略");
      if (!user) {
        navigate(`/auth?next=${encodeURIComponent("/ai")}`);
        throw new Error("请先登录");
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
      toast("攻略已保存，并生成了一篇可分享的动态");
      if (res.guide.id) navigate(`/guides/${res.guide.id}`);
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "请先登录") return;
      toast(err instanceof Error ? err.message : "保存失败", "error");
    },
  });

  const recent = useQuery({ queryKey: ["guides", "recent"], queryFn: () => api.fetchGuides({ limit: 6 }) });

  useEffect(() => {
    if (!generate.isPending) return;
    setLine(0);
    const timer = window.setInterval(() => setLine((v) => (v + 1) % LOADING_LINES.length), 2600);
    return () => window.clearInterval(timer);
  }, [generate.isPending]);

  function toggleInterest(value: string) {
    setReq((prev) => {
      const exists = prev.interests.includes(value);
      if (exists) return { ...prev, interests: prev.interests.filter((i) => i !== value) };
      if (prev.interests.length >= 5) {
        toast("最多选择 5 个兴趣", "info");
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
          <p className="kicker flex items-center gap-2">
            <span className="h-px w-8 bg-coral" /> AI Itinerary Studio
          </p>
          <h1 className="display mt-3 text-[26px] font-semibold leading-tight tracking-tight">
            把想去的地方，
            <br />
            交给 AI 排成<span className="text-coral">顺路的一天</span>。
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-soft/85">
            基于真实景点坐标、开放时间与你的节奏偏好，生成可直接出发的多日行程。
            未配置模型 Key 时使用内置离线引擎，同样可以完整使用。
          </p>
        </div>
        <div className="hidden items-center gap-3 rounded-lg border border-line bg-paper/70 p-4 lg:flex">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-pine-soft text-pine">
            <Wand2 size={18} />
          </span>
          <div className="text-[11px] leading-relaxed text-stone">
            <p className="font-medium text-ink">智能引擎</p>
            <p>在线大模型生成 / 内置离线规划</p>
          </div>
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
            <span className="label">目的地</span>
            <div className="flex flex-wrap gap-2">
              {CITY_OPTIONS.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, city }))}
                  className={cn("chip px-4 py-2", req.city === city && "chip-active")}
                >
                  {req.city === city && <Check size={12} />}
                  {city}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <span className="label">行程天数</span>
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
                  <span className="ml-1 text-xs text-stone">天</span>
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
              <label className="label" htmlFor="budget">总预算（元）</label>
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
              <span className="label mb-0">兴趣偏好</span>
              <span className="text-[10px] text-stone">最多 5 个 · 已选 {req.interests.length}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map((interest) => (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={cn("chip", req.interests.includes(interest) && "chip-coral")}
                >
                  {interest}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <span className="label">旅行节奏</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {PACE_OPTIONS.map((pace) => (
                <button
                  key={pace.id}
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, pace: pace.id as Pace }))}
                  className={cn(
                    "rounded-lg border p-3.5 text-left transition",
                    req.pace === pace.id ? "border-coral bg-coral-soft/60" : "border-line hover:border-ink/30",
                  )}
                >
                  <span className={cn("text-sm font-medium", req.pace === pace.id ? "text-coral-dark" : "text-ink")}>
                    {pace.label}
                  </span>
                  <span className="mt-1 block text-[10px] leading-relaxed text-stone">{pace.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <span className="label">同行人</span>
            <div className="flex flex-wrap gap-2">
              {TRAVELER_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setReq((p) => ({ ...p, travelerType: t.id }))}
                  className={cn("chip", req.travelerType === t.id && "chip-active")}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <label className="label" htmlFor="notes">额外要求（可选）</label>
            <textarea
              id="notes"
              rows={3}
              value={req.extraNotes}
              onChange={(e) => setReq((p) => ({ ...p, extraNotes: e.target.value }))}
              maxLength={300}
              placeholder="例如：想看日落、少走路、带父母、想拍胶片人像…"
              className="field resize-none"
            />
          </div>

          <button type="submit" disabled={generate.isPending} className="btn-coral mt-6 w-full py-3.5">
            {generate.isPending ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
            {generate.isPending ? "正在规划…" : guide ? "重新生成攻略" : "生成我的旅行攻略"}
          </button>

          {generate.isPending && (
            <p className="mt-3 text-center text-[11px] text-stone">{LOADING_LINES[line]}</p>
          )}
        </form>

        {/* 侧栏 */}
        <aside className="space-y-4 lg:sticky lg:top-6">
          <div className="surface overflow-hidden">
            <SmartImage
              src="https://picsum.photos/seed/trailog-hangzhou-tea/800/560"
              alt="旅行灵感"
              seed="ai-aside"
              className="aspect-[4/3]"
            />
            <div className="p-5">
              <p className="kicker">How it works</p>
              <ol className="mt-3 space-y-3 text-xs leading-relaxed text-ink-soft/80">
                {[
                  "读取城市真实景点与坐标",
                  "按兴趣与节奏排序，每天 2–4 个站点",
                  "估算交通、门票、餐饮与住宿预算",
                  "生成可直接保存分享的图文攻略",
                ].map((text, i) => (
                  <li key={text} className="flex gap-3">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[9px] font-semibold text-paper">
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
              <p className="text-sm font-medium">社区最新攻略</p>
              <Link to="/explore" className="text-[10px] text-stone hover:text-ink">
                更多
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
                    <p className="truncate text-xs font-medium group-hover:text-coral">{g.title}</p>
                    <p className="mt-0.5 text-[10px] text-stone">
                      {g.city} · {g.days} 天
                    </p>
                  </div>
                  <ChevronRight size={13} className="ml-auto shrink-0 text-stone/50" />
                </Link>
              ))}
              {recent.data?.items.length === 0 && (
                <p className="text-[11px] text-stone">还没有公开攻略，生成第一篇吧。</p>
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
              <p className="kicker flex items-center gap-2">
                <Sparkles size={12} />
                {cached ? "来自攻略缓存" : guide.generatedBy === "deepseek" ? "DeepSeek 生成" : guide.generatedBy === "claude" ? "Claude 生成" : "内置引擎生成"}
              </p>
              <h2 className="display mt-2 text-[22px] font-semibold sm:text-2xl">{guide.title}</h2>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => generate.mutate(req)} className="btn-outline btn-sm" disabled={generate.isPending}>
                <RefreshCw size={13} /> 换一版
              </button>
              <button type="button" onClick={() => save.mutate()} className="btn-primary btn-sm" disabled={save.isPending}>
                {save.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                保存并分享
              </button>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.08fr_0.92fr] lg:items-start">
            <div className="space-y-5">
              <div className="surface p-5 sm:p-6">
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="flex items-center gap-1 rounded-full bg-ink/5 px-3 py-1.5">
                    <MapPin size={11} /> {guide.city}
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-ink/5 px-3 py-1.5">
                    <CalendarDays size={11} /> {guide.days} 天
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-ink/5 px-3 py-1.5">
                    <CircleDollarSign size={11} /> 预算 ¥{Math.round(guide.budget).toLocaleString()}
                  </span>
                  {guide.interests.map((i) => (
                    <span key={i} className="rounded-full bg-coral-soft px-3 py-1.5 text-coral-dark">
                      {i}
                    </span>
                  ))}
                </div>
                <p className="mt-4 text-sm leading-[1.9] text-ink-soft/90">{guide.content.summary}</p>
                {guide.content.highlights.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {guide.content.highlights.map((h) => (
                      <span key={h} className="tag">
                        ✦ {h}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {guide.content.days.map((day) => (
                  <div key={day.day} className="surface overflow-hidden">
                    <div className="flex items-center gap-3 border-b border-line/70 bg-cream/40 px-5 py-3.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-paper">
                        D{day.day}
                      </span>
                      <div>
                        <p className="display text-lg font-medium leading-tight">{day.theme}</p>
                        <p className="text-[10px] text-stone">{day.items.length} 个站点</p>
                      </div>
                    </div>
                    <ol className="divide-y divide-line/60">
                      {day.items.map((item, idx) => (
                        <li key={`${day.day}-${idx}`} className="relative px-5 py-4 pl-[3.9rem]">
                          <span className="absolute left-5 top-5 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-paper text-[10px] font-medium text-stone">
                            {idx + 1}
                          </span>
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                            <span className="text-[10px] font-medium tracking-wide text-coral">{item.time}</span>
                            <h4 className="text-sm font-medium">{item.title}</h4>
                            {item.poiName && (
                              <span className="flex items-center gap-0.5 text-[10px] text-stone">
                                <MapPin size={9} /> {item.poiName}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft/75">{item.description}</p>
                          <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-stone">
                            {item.cost && <span>花费 · {item.cost}</span>}
                            {item.tips && <span className="text-pine">提示 · {item.tips}</span>}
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
                    <CircleDollarSign size={14} /> 预算拆分
                  </p>
                  <span className="display text-lg text-coral">¥{Math.round(totalBudget).toLocaleString()}</span>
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
                          <div className="h-full rounded-full bg-coral/80" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="mt-1 text-[10px] text-stone/80">{b.note}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {guide.content.packing.length > 0 && (
                <div className="surface p-5">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Backpack size={14} /> 行前清单
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {guide.content.packing.map((item) => (
                      <span key={item} className="tag">{item}</span>
                    ))}
                  </div>
                </div>
              )}

              {guide.content.tips.length > 0 && (
                <div className="rounded-lg bg-pine p-5 text-white">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Compass size={14} /> 一些在地提醒
                  </p>
                  <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-white/80">
                    {guide.content.tips.map((tip) => (
                      <li key={tip} className="flex gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold" />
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
              <p className="kicker">Saved Guides</p>
              <h2 className="display mt-2 text-2xl font-medium">别人已经出发</h2>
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
                  <div className="flex items-center gap-2 text-[10px] text-stone">
                    <span className="rounded-full bg-pine-soft px-2 py-0.5 text-pine">{g.city}</span>
                    <span>{g.days} 天</span>
                    <span>{formatDate(g.createdAt)}</span>
                  </div>
                  <h3 className="display mt-2.5 line-clamp-2 text-lg font-medium leading-snug group-hover:text-coral">{g.title}</h3>
                  <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-stone">{g.content.summary}</p>
                  <span className="mt-auto pt-3 text-[10px] text-coral">查看完整行程 →</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
