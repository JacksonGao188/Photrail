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
import { formatDistance, formatDuration } from "@trailog/shared";
import { ContentActions } from "@/components/ContentActions";
import { RouteMap } from "@/components/RouteMap";
import { useToast } from "@/components/Toast";
import { formatDate } from "@/lib/utils";
import { amapNavigationUrl, copyText, modeMeta, waypointAddress } from "@/lib/route";
import * as api from "@/lib/api";

const GENERATED_LABEL: Record<string, string> = {
  deepseek: "DeepSeek 规划",
  claude: "Claude 规划",
  builtin: "离线规则规划",
};

export function RouteDetailPage() {
  const { id = "" } = useParams();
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
        <p className="display text-3xl">这条路线不存在</p>
        <Link to="/routes" className="btn-primary btn-sm mt-6">去规划一条</Link>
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
      toast("地址已复制，可粘贴到高德地图搜索", "success");
    } catch {
      toast("复制失败，请手动选择地址", "error");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-5 sm:px-6 sm:py-7">
      <button type="button" onClick={() => history.back()} className="btn-ghost btn-sm -ml-2">
        <ArrowLeft size={14} /> 返回
      </button>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1.12fr_0.88fr] lg:items-start">
        <div>
          <p className="kicker flex flex-wrap items-center gap-2">
            <RouteIcon size={12} /> {route.city || "一日"} · {modeMeta(route.mode).label}
            {route.generatedBy && (
              <span className="rounded-full bg-coral-soft px-2 py-0.5 text-[9px] text-coral-dark">
                {GENERATED_LABEL[route.generatedBy] || "AI 规划"}
              </span>
            )}
            {route.aiMode && (
              <span className="rounded-full bg-pine/10 px-2 py-0.5 text-[9px] text-pine">
                AI 决策 · {modeMeta(route.mode).label}
              </span>
            )}
          </p>
          <h1 className="display mt-3 text-2xl font-semibold leading-tight sm:text-3xl">{route.title}</h1>
          <p className="mt-3 text-xs leading-relaxed text-stone">{route.summary || "一条被认真排过的路线。"}</p>
          {route.strategy && (
            <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-stone/80">
              <Wand2 size={11} className="mt-0.5 shrink-0 text-pine" />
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
              { label: "站点", value: String(route.waypoints.length), icon: Waypoints },
              { label: "距离", value: formatDistance(route.distanceMeters), icon: MapPin },
              { label: "预计耗时", value: formatDuration(route.durationSeconds), icon: Clock },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="surface px-3 py-4 text-center">
                  <Icon size={14} className="mx-auto text-coral" />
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
              <p className="text-sm font-medium">沿途站点</p>
              <span className="flex items-center gap-1 text-[10px] text-stone">
                <ModeIcon size={11} /> {modeMeta(route.mode).label}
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
                          className="rounded p-1.5 text-stone transition hover:text-coral"
                          title="复制地址"
                          aria-label={`复制 ${w.name} 的地址`}
                        >
                          <Copy size={12} />
                        </button>
                        <a
                          href={amapNavigationUrl(w, route.mode, route.city)}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded p-1.5 text-stone transition hover:text-coral"
                          title="在高德中导航"
                          aria-label={`导航到 ${w.name}`}
                        >
                          <Navigation size={12} />
                        </a>
                      </div>
                    </div>
                    {segment && SegmentIcon && i < route.waypoints.length - 1 && (
                      <div className="mb-3 ml-12 flex items-center gap-1.5 text-[9px] text-stone">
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
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          {suggested && SuggestedIcon && (
            <div className="rounded-lg border border-pine/25 bg-pine/[0.06] p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine text-white">
                  <SuggestedIcon size={15} />
                </span>
                <div>
                  <p className="text-xs font-medium">AI 更推荐{modeMeta(suggested).label}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-stone">
                    这条路线当前按{modeMeta(route.mode).label}计算，回到 AI 路线页可以切换交通方式重新规划。
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-lg bg-coral p-6 text-white">
            <p className="kicker text-white/70">Route Notes</p>
            <p className="display mt-3 text-2xl leading-snug">把这条线，走成自己的记忆。</p>
            <p className="mt-3 text-[11px] leading-relaxed text-white/80">
              点击地图上的编号标记可以复制地址，或扫码发送到手机高德开始导航。
              拍下的照片会自动保存 EXIF 元数据，回来后可以按地点整理成手记。
            </p>
            <Link
              to={`/create?city=${encodeURIComponent(route.city)}`}
              className="btn mt-5 w-full bg-paper text-ink hover:bg-ink hover:text-paper"
            >
              出发后发布照片
            </Link>
          </div>

          {route.suggestions && route.suggestions.length > 0 && (
            <div className="surface p-5">
              <div className="flex items-center gap-1.5">
                <Sparkles size={12} className="text-coral" />
                <p className="text-xs font-medium">AI 备选方案</p>
              </div>
              <div className="mt-3 space-y-2.5">
                {route.suggestions.map((suggestion) => {
                  const Icon = modeMeta(suggestion.mode || route.mode).icon;
                  return (
                    <div key={suggestion.id} className="rounded-lg bg-cream/50 p-3">
                      <div className="flex items-center gap-2">
                        <Icon size={12} className="text-coral" />
                        <p className="text-[11px] font-medium">{suggestion.label}</p>
                        {suggestion.mode && (
                          <span className="ml-auto text-[9px] text-stone">{modeMeta(suggestion.mode).label}</span>
                        )}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-stone">{suggestion.description}</p>
                      {suggestion.tradeoff && (
                        <p className="mt-1 text-[9px] leading-relaxed text-stone/70">取舍：{suggestion.tradeoff}</p>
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
                <p className="text-xs font-medium">AI 路上提醒</p>
              </div>
              <ul className="mt-3 space-y-2">
                {route.tips.map((tip, i) => (
                  <li key={`${tip}-${i}`} className="flex gap-2 text-[10px] leading-relaxed text-stone">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-coral" />
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="surface p-5">
            <p className="text-xs font-medium">想换一种走法？</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-stone">
              回到 AI 路线页，增减站点、切换交通方式或调整偏好，AI 会重新给出排序与取舍建议。
            </p>
            <Link to={`/routes?city=${encodeURIComponent(route.city)}`} className="btn-outline btn-sm mt-4 w-full">
              <RouteIcon size={13} /> 调整这条路线
            </Link>
            <Link to={`/ai?city=${encodeURIComponent(route.city)}`} className="btn-ghost btn-sm mt-2 w-full">
              <Sparkles size={13} /> 换成 AI 行程
            </Link>
          </div>

          <p className="text-center text-[10px] text-stone">创建于 {formatDate(route.createdAt)}</p>
        </aside>
      </div>
    </div>
  );
}
