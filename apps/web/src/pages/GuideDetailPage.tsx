import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Backpack,
  CalendarDays,
  CircleDollarSign,
  Compass,
  MapPin,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { CITY_OPTIONS_EN } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { ContentActions } from "@/components/ContentActions";
import { MapView } from "@/components/MapView";
import { SmartImage } from "@/components/SmartImage";
import { formatDate } from "@/lib/utils";
import { useLocale } from "@/i18n/LocaleContext";
import * as api from "@/api";

export function GuideDetailPage() {
  const { id = "" } = useParams();
  const { locale, t } = useLocale();
  const { user } = useAuth();
  const guideQuery = useQuery({ queryKey: ["guide", id], queryFn: () => api.fetchGuide(id), enabled: Boolean(id) });
  const guide = guideQuery.data?.guide;
  const postQuery = useQuery({
    queryKey: ["post", guide?.postId],
    queryFn: () => api.fetchPost(guide?.postId as string),
    enabled: Boolean(guide?.postId),
  });
  const post = postQuery.data?.post;
  const mapPoints = useMemo(
    () =>
      (guide?.content.days ?? [])
        .flatMap((d) => d.items)
        .filter((i) => i.lat && i.lng)
        .slice(0, 20)
        .map((i) => ({ lng: i.lng as number, lat: i.lat as number, label: i.poiName || i.title })),
    [guide],
  );

  if (guideQuery.isLoading) {
    return <div className="mx-auto max-w-[935px] px-4 py-8"><div className="skeleton h-[500px] rounded-lg" /></div>;
  }
  if (guideQuery.isError || !guide) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-3xl">{t("guideRoute.guideDetail.notFound")}</p>
        <Link to="/ai" className="btn-primary btn-sm mt-6">{t("guideRoute.guideDetail.createOne")}</Link>
      </div>
    );
  }

  const cover = post?.media?.[0]?.url;
  const totalBudget = guide.content.budgetBreakdown.reduce((s, b) => s + b.amount, 0);

  return (
    <div>
      <div className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 bg-mist">
          <SmartImage src={cover} alt={guide.title} seed={guide.id || guide.title} className="h-full w-full opacity-60" eager />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-cream via-cream/85 to-cream/25" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-cream to-transparent" />
        <div className="relative mx-auto w-full max-w-[935px] px-4 pb-10 pt-4 sm:px-6">
          <button type="button" onClick={() => history.back()} className="btn-ghost btn-sm -ml-2 bg-paper/70 backdrop-blur">
            <ArrowLeft size={14} /> {t("guideRoute.common.back")}
          </button>

          <div className="mt-8 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 font-medium text-paper">
                <Sparkles size={11} /> {guide.generatedBy === "deepseek" ? t("guideRoute.common.generatedDeepSeek") : guide.generatedBy === "claude" ? t("guideRoute.common.generatedClaude") : t("guideRoute.guideDetail.aiItinerary")}
              </span>
              <span className="flex items-center gap-1 rounded-full bg-paper/80 px-3 py-1.5 backdrop-blur">
                <MapPin size={11} /> {locale === "en" ? CITY_OPTIONS_EN[guide.city] ?? guide.city : guide.city}
              </span>
              <span className="flex items-center gap-1 rounded-full bg-paper/80 px-3 py-1.5 backdrop-blur">
                <CalendarDays size={11} /> {t("guideRoute.common.daysCount", { count: guide.days })}
              </span>
              <span className="rounded-full bg-paper/80 px-3 py-1.5 backdrop-blur">
                {t("guideRoute.guideDetail.budget", { amount: Math.round(guide.budget).toLocaleString() })}
              </span>
            </div>
            <h1 className="display mt-5 text-3xl font-medium leading-[1.15] sm:text-4xl">{guide.title}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-[1.9] text-ink-soft/90">{guide.content.summary}</p>

            {guide.user && (
              <Link to={`/u/${guide.user.username}`} className="mt-5 inline-flex items-center gap-2.5 rounded-full bg-paper/80 py-1.5 pl-1.5 pr-4 backdrop-blur transition hover:bg-paper">
                <Avatar name={guide.user.displayName} src={guide.user.avatarUrl} size="sm" />
                <span className="text-xs font-medium">{guide.user.displayName}</span>
                <span className="text-[10px] text-stone">@{guide.user.username}</span>
                <span className="text-[10px] text-stone">· {formatDate(guide.createdAt)}</span>
              </Link>
            )}

            {post && (
              <ContentActions
                post={post}
                shareHref={`/guides/${guide.id}`}
                className="mt-4 w-fit rounded-full border border-line/70 bg-paper/80 py-0.5 pl-1 pr-2 backdrop-blur"
              />
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[935px] px-4 py-8 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
          <div>
            {guide.content.highlights.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {guide.content.highlights.map((h) => (
                  <span key={h} className="tag">{h}</span>
                ))}
              </div>
            )}

            <div className="mt-6 space-y-5">
              {guide.content.days.map((day) => (
                <div key={day.day} className="surface overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line/70 bg-cream/40 px-5 py-4">
                    <div className="flex items-center gap-3">
                      <span className="display flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper text-sm text-ink">
                        {day.day}
                      </span>
                      <div>
                        <p className="display text-xl font-medium leading-tight">{day.theme}</p>
                        <p className="text-[10px] text-stone">{t("guideRoute.guideDetail.dayHeader", { day: day.day, count: day.items.length })}</p>
                      </div>
                    </div>
                  </div>
                  <ol className="relative px-5 py-4">
                    <span className="absolute bottom-8 left-[2.55rem] top-8 w-px bg-line" />
                    {day.items.map((item, idx) => (
                      <li key={`${day.day}-${idx}`} className="relative pb-5 pl-11 last:pb-0">
                        <span className="absolute left-[1.35rem] top-1.5 h-2 w-2 rounded-full bg-ink ring-4 ring-paper" />
                        <div className="flex flex-wrap items-baseline gap-x-2.5">
                          <span className="font-mono text-[10px] tabular-nums text-ink-soft">{item.time}</span>
                          <h3 className="text-sm font-medium">{item.title}</h3>
                        </div>
                        {item.poiName && (
                          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-stone">
                            <MapPin size={9} /> {item.poiName}
                          </p>
                        )}
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-soft/80">{item.description}</p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-stone">
                          {item.cost && <span>{t("guideRoute.common.costLabel", { value: item.cost })}</span>}
                          {item.tips && <span className="text-ink-soft">{t("guideRoute.common.tipsLabel", { value: item.tips })}</span>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>

            {post && (
              <Link
                to={`/posts/${post.id}`}
                className="mt-6 flex items-center justify-between rounded-lg border border-line bg-paper px-5 py-4 transition hover:border-ink/30"
              >
                <span className="flex items-center gap-2 text-sm">
                  <MessageCircle size={15} />
                  {t("guideRoute.guideDetail.viewInPost", { likes: post.likeCount, comments: post.commentCount })}
                </span>
                <span className="text-xs text-stone">→</span>
              </Link>
            )}
          </div>

          <aside className="space-y-5 lg:sticky lg:top-6">
            {mapPoints.length > 0 && <MapView points={mapPoints} className="h-[300px] w-full" />}

            <div className="surface p-5">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-sm font-medium"><CircleDollarSign size={14} /> {t("guideRoute.common.budgetTitle")}</p>
                <span className="display text-xl text-ink-soft">¥{Math.round(totalBudget || guide.budget).toLocaleString()}</span>
              </div>
              <div className="mt-4 space-y-3">
                {guide.content.budgetBreakdown.map((b) => {
                  const pct = totalBudget > 0 ? Math.round((b.amount / totalBudget) * 100) : 0;
                  return (
                    <div key={b.label}>
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium">{b.label}</span>
                        <span className="text-stone">¥{Math.round(b.amount).toLocaleString()} · {pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
                        <div className="h-full rounded-full bg-ink/75" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-1 text-[10px] text-stone/80">{b.note}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {guide.content.packing.length > 0 && (
              <div className="surface p-5">
                <p className="flex items-center gap-1.5 text-sm font-medium"><Backpack size={14} /> {t("guideRoute.guideDetail.packing")}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {guide.content.packing.map((item) => <span key={item} className="tag">{item}</span>)}
                </div>
              </div>
            )}

            {guide.content.tips.length > 0 && (
              <div className="rounded-lg bg-ink p-5 text-paper">
                <p className="flex items-center gap-1.5 text-sm font-medium"><Compass size={14} /> {t("guideRoute.guideDetail.localTips")}</p>
                <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-paper/80">
                  {guide.content.tips.map((tip) => (
                    <li key={tip} className="flex gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-paper/40" />
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <Link to={`/ai?city=${encodeURIComponent(guide.city)}`} className="btn-primary w-full">
              <Sparkles size={15} /> {t("guideRoute.guideDetail.generateMine")}
            </Link>
            {user?.username === guide.user?.username && post && (
              <Link to={`/posts/${post.id}`} className="btn-outline w-full">
                {t("guideRoute.guideDetail.viewPost")}
              </Link>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
