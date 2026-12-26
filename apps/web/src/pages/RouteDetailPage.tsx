import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Clock,
  Copy,
  Lightbulb,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Sparkles,
  Wand2,
  Waypoints,
} from "lucide-react";
import { CITY_OPTIONS_EN, formatDistance, formatDuration } from "@photrail/shared";
import { ContentActions } from "@/components/ContentActions";
import { RouteMap } from "@/components/RouteMap";
import { useToast } from "@/components/Toast";
import { formatDate } from "@/lib/utils";
import { amapNavigationUrl, copyText, modeLabel, modeMeta, waypointAddress } from "@/lib/route";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import * as api from "@/api";

const GENERATED_LABEL_KEYS: Record<string, MessageKey> = {
  deepseek: "guideRoute.common.planningDeepSeek",
  claude: "guideRoute.common.planningClaude",
  builtin: "guideRoute.common.planningBuiltin",
};

export function RouteDetailPage() {
  const { id = "" } = useParams();
  const { locale, t } = useLocale();
  const { toast } = useToast();
  const routeQuery = useQuery({ queryKey: ["route", id], queryFn: () => api.fetchRoute(id), enabled: Boolean(id) });
  const postId = routeQuery.data?.route.postId;
  const postQuery = useQuery({
    queryKey: ["post", postId],
    queryFn: () => api.fetchPost(postId as string),
    enabled: Boolean(postId),
  });

  if (routeQuery.isLoading) {
    return <div className="mx-auto max-w-[935px] px-4 py-8"><div className="skeleton h-[440px] rounded-lg" /></div>;
  }
  if (routeQuery.isError || !routeQuery.data) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-3xl">{t("guideRoute.routeDetail.notFound")}</p>
        <Link to="/routes" className="btn-primary btn-sm mt-6">{t("guideRoute.routeDetail.createOne")}</Link>
      </div>
    );
  }

  const route = routeQuery.data.route;
  const ModeIcon = modeMeta(route.mode).icon;
  const suggested = route.suggestedMode && route.suggestedMode !== route.mode ? route.suggestedMode : "";
  const SuggestedIcon = suggested ? modeMeta(suggested).icon : null;

  async function copyAddress(point: (typeof route.waypoints)[number]) {
    try {
      await copyText(waypointAddress(point, route.city));
      toast(t("guideRoute.common.addressCopiedAmap"), "success");
    } catch {
      toast(t("guideRoute.common.copyFailedAddress"), "error");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-5 sm:px-6 sm:py-7">
      <button type="button" onClick={() => history.back()} className="btn-ghost btn-sm -ml-2">
        <ArrowLeft size={14} /> {t("guideRoute.common.back")}
      </button>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1.12fr_0.88fr] lg:items-start">
        <div>
          <p className="kicker flex flex-wrap items-center gap-2">
            <RouteIcon size={12} /> {route.city ? (locale === "en" ? CITY_OPTIONS_EN[route.city] ?? route.city : route.city) : t("guideRoute.routeDetail.fallbackDay")} · {modeLabel(route.mode, locale)}
            {route.generatedBy && (
              <span className="rounded-full bg-mist px-2 py-0.5 text-[9px] text-ink-soft">
                {GENERATED_LABEL_KEYS[route.generatedBy] ? t(GENERATED_LABEL_KEYS[route.generatedBy]) : t("guideRoute.common.aiPlanFallback")}
              </span>
            )}
            {route.aiMode && (
              <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[9px] text-ink-soft">
                {t("guideRoute.routeDetail.aiDecisionMode", { mode: modeLabel(route.mode, locale) })}
              </span>
            )}
          </p>
          <h1 className="display mt-3 text-2xl font-medium leading-tight sm:text-3xl">{route.title}</h1>
          <p className="mt-3 text-xs leading-relaxed text-stone">{route.summary || t("guideRoute.routeDetail.defaultSummary")}</p>
          {route.strategy && (
            <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-stone/80">
              <Wand2 size={11} className="mt-0.5 shrink-0 text-ink-soft" />
              {route.strategy}
            </p>
          )}

          {postQuery.data && (
            <ContentActions
              post={postQuery.data.post}
              shareHref={`/routes/${route.id}`}
              className="mt-5 flex flex-wrap items-center gap-2 border-y border-line py-2"
            />
          )}

          <div className="mt-6 grid grid-cols-3 gap-3">
            {[
              { label: t("guideRoute.common.stopsStat"), value: String(route.waypoints.length), icon: Waypoints },
              { label: t("guideRoute.common.distanceStat"), value: formatDistance(route.distanceMeters), icon: MapPin },
              { label: t("guideRoute.common.durationStat"), value: formatDuration(route.durationSeconds), icon: Clock },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="surface px-3 py-4 text-center">
                  <Icon size={14} className="mx-auto text-ink-soft" />
                  <p className="display mt-1.5 text-2xl font-medium">{stat.value}</p>
                  <p className="mt-0.5 text-[10px] text-stone">{stat.label}</p>
                </div>
              );
            })}
          </div>

          <RouteMap
            waypoints={route.waypoints}
            polyline={route.polyline}
            city={route.city}
            mode={route.mode}
            className="mt-5"
          />

          <div className="surface mt-5 p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{t("guideRoute.routeDetail.stopsTitle")}</p>
              <span className="flex items-center gap-1 text-[10px] text-stone">
                <ModeIcon size={11} /> {modeLabel(route.mode, locale)}
              </span>
            </div>
            <ol className="mt-4">
              {route.waypoints.map((w, i) => {
                const segment = route.segments?.[i];
                const SegmentIcon = segment ? modeMeta(segment.mode).icon : null;
                return (
                  <li key={`${w.name}-${i}`}>
                    <div className="relative flex gap-3 pb-3 pl-1">
                      {i < route.waypoints.length - 1 && (
                        <span className="absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-px border-l border-dashed border-line" />
                      )}
                      <span className="z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] text-paper">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <p className="text-sm font-medium">{w.name}</p>
                        <p className="mt-0.5 text-[10px] leading-relaxed text-stone">
                          {waypointAddress(w, route.city)}
                        </p>
                        <p className="mt-0.5 font-mono text-[9px] text-stone/70">
                          {w.lat.toFixed(5)}, {w.lng.toFixed(5)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-start gap-0.5 pt-1">
                        <button
                          type="button"
                          onClick={() => copyAddress(w)}
                          className="rounded p-1.5 text-stone transition hover:text-ink-soft"
                          title={t("guideRoute.common.copyAddressTitle")}
                          aria-label={t("guideRoute.common.copyAddressAria", { name: w.name })}
                        >
                          <Copy size={12} />
                        </button>
                        <a
                          href={amapNavigationUrl(w, route.mode, route.city)}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded p-1.5 text-stone transition hover:text-ink-soft"
                          title={t("guideRoute.common.navigateAmapTitle")}
                          aria-label={t("guideRoute.common.navigateToAria", { name: w.name })}
                        >
                          <Navigation size={12} />
                        </a>
                      </div>
                    </div>
                    {segment && SegmentIcon && i < route.waypoints.length - 1 && (
                      <div className="mb-3 ml-12 flex items-center gap-1.5 text-[9px] text-stone">
                        <SegmentIcon size={11} className="text-ink-soft" />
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
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          {suggested && SuggestedIcon && (
            <div className="rounded-lg border border-line bg-ink/[0.06] p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                  <SuggestedIcon size={15} />
                </span>
                <div>
                  <p className="text-xs font-medium">{t("guideRoute.routeDetail.suggestedTitle", { mode: modeLabel(suggested, locale) })}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-stone">
                    {t("guideRoute.routeDetail.suggestedDesc", { mode: modeLabel(route.mode, locale) })}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-lg bg-ink p-6 text-paper">
            <p className="kicker text-white/70">{t("guideRoute.routeDetail.noteKicker")}</p>
            <p className="display mt-3 text-2xl leading-snug">{t("guideRoute.routeDetail.noteTitle")}</p>
            <p className="mt-3 text-[11px] leading-relaxed text-white/80">
              {t("guideRoute.routeDetail.noteBody")}
            </p>
            <Link
              to={`/create?city=${encodeURIComponent(route.city)}`}
              className="btn mt-5 w-full bg-paper text-ink hover:bg-ink hover:text-paper"
            >
              {t("guideRoute.routeDetail.publishAfter")}
            </Link>
          </div>

          {route.suggestions && route.suggestions.length > 0 && (
            <div className="surface p-5">
              <div className="flex items-center gap-1.5">
                <Sparkles size={12} className="text-ink-soft" />
                <p className="text-xs font-medium">{t("guideRoute.routeDetail.alternativesTitle")}</p>
              </div>
              <div className="mt-3 space-y-2.5">
                {route.suggestions.map((suggestion) => {
                  const Icon = modeMeta(suggestion.mode || route.mode).icon;
                  return (
                    <div key={suggestion.id} className="rounded-lg bg-cream/50 p-3">
                      <div className="flex items-center gap-2">
                        <Icon size={12} className="text-ink-soft" />
                        <p className="text-[11px] font-medium">{suggestion.label}</p>
                        {suggestion.mode && (
                          <span className="ml-auto text-[9px] text-stone">{modeLabel(suggestion.mode, locale)}</span>
                        )}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-stone">{suggestion.description}</p>
                      {suggestion.tradeoff && (
                        <p className="mt-1 text-[9px] leading-relaxed text-stone/70">{t("guideRoute.common.tradeoff", { value: suggestion.tradeoff })}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {route.tips && route.tips.length > 0 && (
            <div className="surface p-5">
              <div className="flex items-center gap-1.5">
                <Lightbulb size={12} className="text-gold" />
                <p className="text-xs font-medium">{t("guideRoute.routeDetail.tipsTitle")}</p>
              </div>
              <ul className="mt-3 space-y-2">
                {route.tips.map((tip, i) => (
                  <li key={`${tip}-${i}`} className="flex gap-2 text-[10px] leading-relaxed text-stone">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink" />
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="surface p-5">
            <p className="text-xs font-medium">{t("guideRoute.routeDetail.changeTitle")}</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-stone">
              {t("guideRoute.routeDetail.changeDesc")}
            </p>
            <Link to={`/routes?city=${encodeURIComponent(route.city)}`} className="btn-outline btn-sm mt-4 w-full">
              <RouteIcon size={13} /> {t("guideRoute.routeDetail.adjustRoute")}
            </Link>
            <Link to={`/ai?city=${encodeURIComponent(route.city)}`} className="btn-ghost btn-sm mt-2 w-full">
              <Sparkles size={13} /> {t("guideRoute.routeDetail.switchToGuide")}
            </Link>
          </div>

          <p className="text-center text-[10px] text-stone">{t("guideRoute.routeDetail.createdAt", { date: formatDate(route.createdAt) })}</p>
        </aside>
      </div>
    </div>
  );
}
