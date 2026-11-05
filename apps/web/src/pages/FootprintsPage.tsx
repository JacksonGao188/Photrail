import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarRange,
  Check,
  Copy,
  Flag,
  Footprints as FootprintsIcon,
  Globe2,
  ImageDown,
  Lock,
  MapPin,
  Search,
  Settings2,
  Share2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { FootprintPoint } from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { FootprintMap, type FootprintCluster } from "@/components/FootprintMap";
import { FootprintPosterDialog } from "@/components/FootprintPosterDialog";
import { OverlayScroll } from "@/components/OverlayScroll";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { type FootprintPosterData } from "@/lib/footprintPoster";
import { loadCountryShapes, locateCountry } from "@/lib/countries";
import { ApiError } from "@/api";
import { cn, formatDate, gradientFor, timeAgo } from "@/lib/utils";
import * as api from "@/api";

const EMPTY_ITEMS: FootprintPoint[] = [];

interface CityStat {
  name: string;
  count: number;
}

interface CountryStat {
  name: string;
  count: number;
}

export function FootprintsPage() {
  const { username: routeUsername } = useParams();
  const { user: me, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const username = routeUsername || me?.username || "";

  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [cityFilter, setCityFilter] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [copied, setCopied] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);

  // 在用户之间切换时清空筛选与弹框，避免沿用上一位旅行者的状态。
  useEffect(() => {
    setCountryFilter(null);
    setCityFilter(null);
    setKeyword("");
    setPosterOpen(false);
  }, [username]);

  const footprintsQuery = useQuery({
    queryKey: ["footprints", username],
    queryFn: () => api.fetchFootprints(username),
    enabled: Boolean(username),
    retry: false,
    staleTime: 30_000,
  });

  const data = footprintsQuery.data;
  const items = data?.items ?? EMPTY_ITEMS;

  // 国界数据（约 740 KB）只在确实有足迹时按需加载，避免空页面浪费流量。
  const countryShapesQuery = useQuery({
    queryKey: ["country-shapes"],
    queryFn: loadCountryShapes,
    enabled: items.length > 0,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  const countryShapes = countryShapesQuery.data;

  // 每条足迹落在哪个国家；国界数据未就绪时为空 Map，加载完成后自动补齐。
  const countryByItem = useMemo(() => {
    const result = new Map<string, string>();
    if (!countryShapes) return result;
    for (const item of items) {
      const country = locateCountry(countryShapes, item.lat, item.lng);
      if (country) result.set(item.id, country.name);
    }
    return result;
  }, [items, countryShapes]);

  const countryStats = useMemo(
    () => computeCountryStats(items, countryByItem),
    [items, countryByItem],
  );
  // 选择了国家后，城市筛选也只展示该国家内的城市。
  const countryItems = useMemo(
    () =>
      countryFilter
        ? items.filter((item) => countryByItem.get(item.id) === countryFilter)
        : items,
    [items, countryFilter, countryByItem],
  );
  const cityStats = useMemo(() => computeCityStats(countryItems), [countryItems]);
  const filteredItems = useMemo(
    () => filterItems(countryItems, cityFilter, keyword, countryByItem),
    [countryItems, cityFilter, keyword, countryByItem],
  );
  const clusters = useMemo(() => clusterFootprints(filteredItems), [filteredItems]);
  const groups = useMemo(() => groupByMonth(filteredItems), [filteredItems]);

  // 海报只放公开足迹：即使是本人保存，也不应把私人手记的位置带进可分享的图片。
  const posterData = useMemo<FootprintPosterData | null>(() => {
    if (!data) return null;
    const publicItems = items.filter((item) => item.visibility === "public");
    if (publicItems.length === 0) return null;
    const publicCities = computeCityStats(publicItems);
    const publicCountries = computeCountryStats(publicItems, countryByItem);
    const publicClusters = clusterFootprints(publicItems);
    const places = new Set(
      publicItems.map((item) => `${item.lat.toFixed(3)},${item.lng.toFixed(3)}`),
    ).size;
    const oldest = publicItems[publicItems.length - 1];
    const newest = publicItems[0];
    return {
      username: data.user.username,
      displayName: data.user.displayName,
      title: data.isOwner ? "我的旅行足迹" : `${data.user.displayName} 的旅行足迹`,
      // 本人优先使用登录态中的头像，避免足迹接口缓存导致刚上传的头像未生效
      avatarUrl: data.isOwner ? me?.avatarUrl || data.user.avatarUrl : data.user.avatarUrl,
      stats: {
        posts: publicItems.length,
        cities: publicCities.length,
        places,
        countries: publicCountries.length,
      },
      spanLabel: spanLabel(oldest?.createdAt, newest?.createdAt),
      firstAt: oldest?.createdAt ?? null,
      lastAt: newest?.createdAt ?? null,
      cities: publicCities,
      countries: publicCountries,
      items: publicItems,
      clusters: publicClusters.map((cluster) => ({
        lat: cluster.lat,
        lng: cluster.lng,
        label: cluster.label,
        count: cluster.count,
      })),
      qrUrl: data.footprintsPublic
        ? `${window.location.origin}/u/${data.user.username}/footprints`
        : undefined,
      privateMap: data.isOwner && !data.footprintsPublic,
    };
  }, [data, items, countryByItem, me?.avatarUrl]);

  if (!username) {
    if (authLoading) return <PageSkeleton />;
    return <Navigate to="/auth?next=/footprints" replace />;
  }

  const privateError = footprintsQuery.error instanceof ApiError && footprintsQuery.error.code === "footprints_private";
  const notFound = footprintsQuery.error instanceof ApiError && footprintsQuery.error.status === 404;

  if (footprintsQuery.isLoading) return <PageSkeleton />;

  if (privateError) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-cream text-stone">
          <Lock size={26} strokeWidth={1.5} />
        </span>
        <p className="display mt-6 text-2xl font-semibold">这张足迹地图是私密的</p>
        <p className="mt-2 text-xs leading-relaxed text-stone">
          @{username} 还没有公开旅行足迹。等 TA 在设置里打开后，就能看到点亮过的世界。
        </p>
        <Link to={`/u/${username}`} className="btn-primary btn-sm mt-6">
          回到 TA 的主页
        </Link>
      </div>
    );
  }

  if (notFound || (footprintsQuery.isError && !data)) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-2xl font-semibold">找不到这位旅行者</p>
        <p className="mt-2 text-xs text-stone">也许用户名写错了，或者 TA 已经离开了行迹。</p>
        <Link to="/" className="btn-primary btn-sm mt-6">
          回到首页
        </Link>
      </div>
    );
  }

  if (!data) return <PageSkeleton />;

  const user = data.user;
  const isOwner = data.isOwner;
  const isPublic = data.footprintsPublic;
  const stats = data.stats;
  const hasFilter = Boolean(countryFilter || cityFilter || keyword.trim());

  function openPoster() {
    if (!posterData) {
      toast(
        isOwner ? "还没有公开的定位旅记，先发布或公开一篇带定位的旅记吧" : "TA 还没有公开的足迹",
        "info",
      );
      return;
    }
    setPosterOpen(true);
  }

  async function copyLink() {
    const url = `${window.location.origin}/u/${user.username}/footprints`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast(isPublic ? "足迹地图链接已复制" : "链接已复制；你还没有对其他旅行者公开");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast("复制失败，请手动复制地址栏链接", "error");
    }
  }

  function resetFilters() {
    setCountryFilter(null);
    setCityFilter(null);
    setKeyword("");
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-3 sm:px-6 sm:pt-7">
      <div className="flex items-center justify-between gap-3">
        <Link to={`/u/${user.username}`} className="btn-ghost btn-sm -ml-2">
          <ArrowLeft size={14} /> 回到主页
        </Link>
        <div className="flex items-center gap-2">
          {isOwner && (
            <Link to="/settings" className="btn-ghost btn-sm hidden sm:inline-flex">
              <Settings2 size={14} /> 隐私设置
            </Link>
          )}
          <button
            type="button"
            onClick={openPoster}
            className="btn-primary btn-sm"
            title="生成我的足迹海报"
            aria-label="生成我的足迹海报"
          >
            <ImageDown size={14} />
            <span className="hidden sm:inline">生成海报</span>
            <span className="sm:hidden">海报</span>
          </button>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="btn-outline btn-sm"
            aria-label={copied ? "足迹链接已复制" : "分享足迹"}
          >
            {copied ? <Check size={14} /> : <Share2 size={14} />}
            <span className="hidden sm:inline">{copied ? "已复制" : "分享足迹"}</span>
          </button>
        </div>
      </div>

      <header className="mt-6 flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:gap-7">
        <span className="shrink-0 rounded-full bg-brand p-[3px]">
          <span className="flex rounded-full border-[3px] border-cream">
            <Avatar name={user.displayName} src={user.avatarUrl} size="xl" />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="kicker flex items-center gap-1.5">
            <FootprintsIcon size={11} /> Travel Footprints
          </p>
          <h1 className="display mt-2 text-[28px] font-semibold leading-tight sm:text-[34px]">
            {isOwner ? "我的旅行足迹" : `${user.displayName} 的旅行足迹`}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-stone">
            <span>@{user.username}</span>
            {user.homeCity && (
              <span className="flex items-center gap-1">
                <MapPin size={11} /> 常驻 {user.homeCity}
              </span>
            )}
            {stats.firstAt && <span>从 {formatDate(stats.firstAt)} 开始记录</span>}
            <span
              className={cn(
                "flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                isPublic ? "bg-pine-soft text-pine" : "bg-cream text-stone",
              )}
            >
              {isPublic ? <Globe2 size={10} /> : <Lock size={10} />}
              {isPublic ? "对所有人公开" : "仅自己可见"}
            </span>
          </div>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-stone">
            每发布一篇带定位的旅记，就会在世界地图上点亮一个坐标。点击光点可以直接回看那一刻。
          </p>
        </div>
      </header>

      <div className="mt-7 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <StatCard icon={MapPin} label="点亮坐标" value={stats.places} suffix="处" />
        <StatCard
          icon={Flag}
          label="走过国家"
          value={countryShapes ? countryStats.length : "…"}
          suffix="个"
        />
        <StatCard icon={Globe2} label="走过城市" value={stats.cities} suffix="座" />
        <StatCard icon={FootprintsIcon} label="定位旅记" value={stats.posts} suffix="篇" />
        <StatCard icon={CalendarRange} label="足迹跨度" value={spanLabel(stats.firstAt, stats.lastAt)} />
      </div>

      {stats.firstAt && stats.lastAt && (
        <p className="mt-2 text-right text-[10px] text-stone">
          第一束光 {formatDate(stats.firstAt)} · 最近一次 {formatDate(stats.lastAt)}
        </p>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="kicker">World Map</p>
            <h2 className="display mt-1 text-xl font-semibold">把去过的世界点亮</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索国家 / 城市 / 地点"
                aria-label="搜索足迹"
                className="field h-9 w-44 pl-8 text-xs"
              />
            </div>
            {hasFilter && (
              <button type="button" onClick={resetFilters} className="btn-ghost btn-sm shrink-0">
                重置
              </button>
            )}
          </div>
        </div>

        {countryStats.length > 0 && (
          <div className="mt-3 flex items-center gap-2">
            <span className="w-7 shrink-0 text-[10px] font-medium text-stone">国家</span>
            <div className="hide-scrollbar flex flex-1 gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setCountryFilter(null);
                  setCityFilter(null);
                }}
                className={cn("chip shrink-0", countryFilter === null && "chip-active")}
              >
                全部 · {countryStats.length}
              </button>
              {countryStats.map((country) => (
                <button
                  key={country.name}
                  type="button"
                  onClick={() => {
                    setCountryFilter((current) =>
                      current === country.name ? null : country.name,
                    );
                    setCityFilter(null);
                  }}
                  className={cn(
                    "chip shrink-0",
                    countryFilter === country.name && "chip-active",
                  )}
                >
                  {country.name} · {country.count}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2">
          <span className="w-7 shrink-0 text-[10px] font-medium text-stone">城市</span>
          <div className="hide-scrollbar flex flex-1 gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCityFilter(null)}
              className={cn("chip shrink-0", cityFilter === null && "chip-active")}
            >
              全部 · {countryItems.length}
            </button>
            {cityStats.map((city) => (
              <button
                key={city.name}
                type="button"
                onClick={() => setCityFilter((current) => (current === city.name ? null : city.name))}
                className={cn(
                  "chip shrink-0",
                  cityFilter === city.name && "chip-active",
                )}
              >
                {city.name} · {city.count}
              </button>
            ))}
          </div>
        </div>

        <FootprintMap
          clusters={clusters}
          className="mt-3 h-[420px] w-full sm:h-[520px]"
          onClusterClick={(cluster) => navigate(`/posts/${cluster.postIds[0]}`)}
        />
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <section>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="kicker">Timeline</p>
              <h2 className="display mt-1 text-xl font-semibold">足迹时间线</h2>
            </div>
            <span className="text-[11px] text-stone">{filteredItems.length} 次停留</span>
          </div>

          {filteredItems.length === 0 ? (
            <EmptyTimeline
              isOwner={isOwner}
              hasFilter={hasFilter}
              hasAny={items.length > 0}
              onReset={resetFilters}
            />
          ) : (
            groups.map((group) => (
              <div key={group.key} className="mt-6">
                <div className="flex items-center gap-3">
                  <h3 className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-stone">
                    {group.label}
                  </h3>
                  <span className="h-px flex-1 bg-line" />
                  <span className="shrink-0 text-[10px] text-stone">{group.items.length} 次点亮</span>
                </div>
                <div className="mt-1 divide-y divide-line">
                  {group.items.map((item) => (
                    <TimelineItem
                      key={item.id}
                      item={item}
                      country={countryByItem.get(item.id)}
                      onClick={() => navigate(`/posts/${item.id}`)}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </section>

        <aside className="space-y-4 lg:sticky lg:top-6">
          {countryStats.length > 0 && (
            <section className="surface p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                <Flag size={13} /> 走过的国家
                <span className="ml-auto text-[10px] font-normal text-stone">
                  {countryStats.length} 个
                </span>
              </h3>
              <div className="mt-3">
                <OverlayScroll
                  className={cn(
                    "space-y-3",
                    // 国家较多时不做截断，改为限制高度并内部滚动；滚动条悬浮显示，不占用内容宽度
                    countryStats.length > 8 && "max-h-[264px]",
                  )}
                >
                  {countryStats.map((country) => {
                    const percent = Math.max(
                      4,
                      Math.round((country.count / Math.max(1, items.length)) * 100),
                    );
                    return (
                      <button
                        key={country.name}
                        type="button"
                        onClick={() => {
                          setCountryFilter((current) =>
                            current === country.name ? null : country.name,
                          );
                          setCityFilter(null);
                        }}
                        className="group block w-full text-left"
                      >
                        <span className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={cn(
                              "truncate font-medium transition group-hover:text-coral",
                              countryFilter === country.name ? "text-coral" : "text-ink-soft",
                            )}
                          >
                            {country.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-stone">{country.count}</span>
                        </span>
                        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-line">
                          <span
                            className={cn(
                              "block h-full rounded-full transition",
                              countryFilter === country.name
                                ? "bg-coral"
                                : "bg-ink/25 group-hover:bg-coral/70",
                            )}
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                      </button>
                    );
                  })}
                </OverlayScroll>
              </div>
            </section>
          )}

          {cityStats.length > 0 && (
            <section className="surface p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                <TrendingUp size={13} /> 去得最多的城市
              </h3>
              <div className="mt-3 space-y-3">
                {cityStats.slice(0, 6).map((city) => {
                  const percent = Math.max(4, Math.round((city.count / Math.max(1, items.length)) * 100));
                  return (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() => setCityFilter((current) => (current === city.name ? null : city.name))}
                      className="group block w-full text-left"
                    >
                      <span className="flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={cn(
                            "truncate font-medium transition group-hover:text-coral",
                            cityFilter === city.name ? "text-coral" : "text-ink-soft",
                          )}
                        >
                          {city.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-stone">{city.count}</span>
                      </span>
                      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-line">
                        <span
                          className={cn(
                            "block h-full rounded-full transition",
                            cityFilter === city.name ? "bg-coral" : "bg-ink/25 group-hover:bg-coral/70",
                          )}
                          style={{ width: `${percent}%` }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="surface p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold">
              {isPublic ? <Globe2 size={13} className="text-pine" /> : <Lock size={13} />}
              {isOwner ? "足迹可见性" : "公开足迹"}
            </h3>
            <p className="mt-2 text-[11px] leading-relaxed text-stone">
              {isOwner
                ? isPublic
                  ? "其他旅行者可以从你的主页点开这张地图。仅自己可见的旅记只有你能看到，并以空心光点标记。"
                  : "这张地图目前只有你自己能看到。打开「公开我的足迹」后，其他人也能查看你点亮的世界。"
                : `这是 @${user.username} 主动公开的旅行足迹。`}
            </p>
            {isOwner ? (
              <Link to="/settings" className="btn-outline btn-sm mt-3 w-full">
                <Settings2 size={13} /> {isPublic ? "管理隐私设置" : "去公开我的足迹"}
              </Link>
            ) : (
              <Link to="/create" className="btn-primary btn-sm mt-3 w-full">
                <Sparkles size={13} /> 点亮我的地图
              </Link>
            )}
            <button type="button" onClick={() => void copyLink()} className="btn-ghost btn-sm mt-1.5 w-full">
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "链接已复制" : "复制足迹链接"}
            </button>
          </section>

          <p className="px-1 text-[10px] leading-relaxed text-stone/80">
            {isOwner
              ? "发布时关联景点或填写定位，才会生成地图光点。私人手记不会出现在他人的地图上。"
              : "点击地图上的光点或时间线条目，可直接打开对应的旅记详情页。"}
          </p>
        </aside>
      </div>

      {posterOpen && posterData && (
        <FootprintPosterDialog data={posterData} onClose={() => setPosterOpen(false)} />
      )}
    </div>
  );
}

/* ------------------------------ 子组件 ------------------------------ */

function StatCard({
  icon: Icon,
  label,
  value,
  suffix,
}: {
  icon: typeof MapPin;
  label: string;
  value: number | string;
  suffix?: string;
}) {
  return (
    <div className="surface flex items-center gap-3 p-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cream text-ink-soft">
        <Icon size={16} strokeWidth={1.8} />
      </span>
      <span className="min-w-0">
        <span className="block text-[10px] text-stone">{label}</span>
        <span className="display mt-0.5 block truncate text-lg font-semibold tabular-nums">
          {value}
          {suffix && <span className="ml-0.5 text-[11px] font-normal text-stone">{suffix}</span>}
        </span>
      </span>
    </div>
  );
}

function TimelineItem({
  item,
  country,
  onClick,
}: {
  item: FootprintPoint;
  country?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 py-3 text-left transition"
    >
      <span className="hidden w-12 shrink-0 text-right text-[10px] leading-tight text-stone sm:block">
        {formatMonthDay(item.createdAt)}
        <br />
        <span className="text-stone/70">{timeAgo(item.createdAt)}</span>
      </span>

      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-mist">
        {item.coverUrl ? (
          <SmartImage
            src={item.coverUrl}
            alt={item.title || "旅记封面"}
            seed={item.id}
            className="h-full w-full"
            imgClassName="transition duration-500 group-hover:scale-[1.06]"
          />
        ) : (
          <span
            className="flex h-full w-full items-center justify-center"
            style={{ background: gradientFor(item.id) }}
          >
            <FootprintsIcon size={16} className="text-white/80" />
          </span>
        )}
        {item.mediaKind === "video" && (
          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[8px] font-medium text-white">
            视频
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold transition group-hover:text-coral">
            {item.title || "无题旅记"}
          </span>
          {item.visibility === "private" && <Lock size={10} className="shrink-0 text-stone" />}
        </span>
        <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-stone">
          <MapPin size={10} className="shrink-0" />
          {country && (
            <>
              <span className="shrink-0 font-medium text-ink-soft">{country}</span>
              <span className="shrink-0 text-stone/50">·</span>
            </>
          )}
          <span className="truncate">{item.locationName || item.city || "在路上"}</span>
        </span>
        <span className="mt-0.5 block text-[10px] text-stone/80 sm:hidden">
          {formatDate(item.createdAt)} · {timeAgo(item.createdAt)}
        </span>
      </span>

      <span className="shrink-0 text-[11px] text-stone transition group-hover:translate-x-0.5 group-hover:text-coral">
        查看
      </span>
    </button>
  );
}

function EmptyTimeline({
  isOwner,
  hasFilter,
  hasAny,
  onReset,
}: {
  isOwner: boolean;
  hasFilter: boolean;
  hasAny: boolean;
  onReset: () => void;
}) {
  if (hasFilter) {
    return (
      <div className="mt-6 rounded-lg border border-dashed border-line px-6 py-14 text-center">
        <Search size={22} className="mx-auto text-stone" strokeWidth={1.4} />
        <p className="mt-3 text-sm font-semibold">这个筛选下没有足迹</p>
        <button type="button" onClick={onReset} className="btn-outline btn-sm mt-3">
          清除筛选
        </button>
      </div>
    );
  }
  if (hasAny) return null;
  return (
    <div className="mt-6 rounded-lg border border-dashed border-line px-6 py-14 text-center">
      <FootprintsIcon size={24} className="mx-auto text-stone" strokeWidth={1.4} />
      <p className="mt-3 text-sm font-semibold">{isOwner ? "你的世界地图还没有亮起" : "TA 还没有点亮足迹"}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-stone">
        {isOwner ? "发布一篇带定位的旅记，第一束光就会出现在地图上。" : "等 TA 下一次出发，这里就会亮起新的坐标。"}
      </p>
      {isOwner && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link to="/create" className="btn-primary btn-sm">
            <Sparkles size={13} /> 发布带定位的旅记
          </Link>
          <Link to="/settings" className="btn-outline btn-sm">
            <Settings2 size={13} /> 公开我的足迹
          </Link>
        </div>
      )}
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex items-center gap-5">
        <div className="skeleton h-24 w-24 rounded-full" />
        <div className="flex-1 space-y-3">
          <div className="skeleton h-7 w-56 rounded" />
          <div className="skeleton h-3.5 w-72 rounded" />
        </div>
      </div>
      <div className="mt-7 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="skeleton h-[70px] rounded-lg" />
        ))}
      </div>
      <div className="skeleton mt-8 h-[420px] rounded-lg" />
    </div>
  );
}

/* ------------------------------ 纯函数 ------------------------------ */

function computeCityStats(items: FootprintPoint[]): CityStat[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const city = item.city || "未标注城市";
    counts.set(city, (counts.get(city) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"),
  );
}

function computeCountryStats(
  items: FootprintPoint[],
  countryByItem: Map<string, string>,
): CountryStat[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const country = countryByItem.get(item.id);
    if (!country) continue;
    counts.set(country, (counts.get(country) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"),
  );
}

function filterItems(
  items: FootprintPoint[],
  cityFilter: string | null,
  keyword: string,
  countryByItem: Map<string, string>,
): FootprintPoint[] {
  const trimmed = keyword.trim().toLowerCase();
  if (!cityFilter && !trimmed) return items;
  return items.filter((item) => {
    if (cityFilter && (item.city || "未标注城市") !== cityFilter) return false;
    if (!trimmed) return true;
    return [
      item.title,
      item.city,
      item.locationName,
      countryByItem.get(item.id) ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(trimmed);
  });
}

/** 约 100 米内的旅记合并为同一个光点，避免同一景点叠出几十个圆点。 */
function clusterFootprints(items: FootprintPoint[]): FootprintCluster[] {
  const groups = new Map<
    string,
    {
      latSum: number;
      lngSum: number;
      ids: string[];
      privateCount: number;
      locationName: string;
      city: string;
    }
  >();

  for (const item of items) {
    const key = `${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
    const group = groups.get(key);
    if (group) {
      group.latSum += item.lat;
      group.lngSum += item.lng;
      group.ids.push(item.id);
      if (item.visibility === "private") group.privateCount += 1;
      if (!group.locationName && item.locationName) group.locationName = item.locationName;
      if (!group.city && item.city) group.city = item.city;
    } else {
      groups.set(key, {
        latSum: item.lat,
        lngSum: item.lng,
        ids: [item.id],
        privateCount: item.visibility === "private" ? 1 : 0,
        locationName: item.locationName,
        city: item.city,
      });
    }
  }

  return Array.from(groups, ([key, group]) => ({
    key,
    lat: group.latSum / group.ids.length,
    lng: group.lngSum / group.ids.length,
    label: group.locationName || group.city || "未命名地点",
    city: group.city,
    count: group.ids.length,
    privateOnly: group.privateCount === group.ids.length,
    postIds: group.ids,
  }));
}

function groupByMonth(items: FootprintPoint[]): { key: string; label: string; items: FootprintPoint[] }[] {
  const groups = new Map<string, FootprintPoint[]>();
  for (const item of items) {
    const date = new Date(item.createdAt);
    if (Number.isNaN(date.getTime())) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return Array.from(groups, ([key, list]) => {
    const [year, month] = key.split("-");
    return { key, label: `${year} 年 ${Number(month)} 月`, items: list };
  });
}

function spanLabel(firstAt: string | null | undefined, lastAt: string | null | undefined): string {
  if (!firstAt || !lastAt) return "—";
  const first = new Date(firstAt);
  const last = new Date(lastAt);
  if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return "—";
  const months =
    (last.getFullYear() - first.getFullYear()) * 12 + (last.getMonth() - first.getMonth()) + 1;
  if (months <= 1) return "1 个月";
  if (months < 12) return `${months} 个月`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest > 0 ? `${years} 年 ${rest} 个月` : `${years} 年`;
}

function formatMonthDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}
