import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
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
  TrendingUp,
} from "lucide-react";
import type { FootprintPoint } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { FootprintMap, type FootprintCluster } from "@/components/FootprintMap";
import { FootprintPosterDialog } from "@/components/FootprintPosterDialog";
import { OverlayScroll } from "@/components/OverlayScroll";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { useLocale, type Locale, type MessageKey } from "@/i18n/LocaleContext";
import { type FootprintPosterData } from "@/lib/footprintPoster";
import { loadCountryShapes, locateCountry } from "@/lib/countries";
import { localizeCountryName } from "@/lib/countryNames";
import { ApiError } from "@/api";
import { cn, formatDate, gradientFor } from "@/lib/utils";
import * as api from "@/api";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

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
  const { locale, t } = useLocale();
  const { user: me, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const username = routeUsername || me?.username || "";

  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [cityFilter, setCityFilter] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [copied, setCopied] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);

  // 在用户或语言之间切换时清空筛选与弹框，避免沿用未本地化的筛选值。
  useEffect(() => {
    setCountryFilter(null);
    setCityFilter(null);
    setKeyword("");
    setPosterOpen(false);
  }, [username, locale]);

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
      if (country) result.set(item.id, localizeCountryName(country.name, locale));
    }
    return result;
  }, [items, countryShapes, locale]);

  const unknownCity = t("profile.footprints.unknownCity");
  const unnamedPlace = t("profile.footprints.unnamedPlace");

  const countryStats = useMemo(
    () => computeCountryStats(items, countryByItem, locale),
    [items, countryByItem, locale],
  );
  // 选择了国家后，城市筛选也只展示该国家内的城市。
  const countryItems = useMemo(
    () =>
      countryFilter
        ? items.filter((item) => countryByItem.get(item.id) === countryFilter)
        : items,
    [items, countryFilter, countryByItem],
  );
  const cityStats = useMemo(
    () => computeCityStats(countryItems, unknownCity, locale),
    [countryItems, unknownCity, locale],
  );
  const filteredItems = useMemo(
    () => filterItems(countryItems, cityFilter, keyword, countryByItem, unknownCity),
    [countryItems, cityFilter, keyword, countryByItem, unknownCity],
  );
  const clusters = useMemo(
    () => clusterFootprints(filteredItems, unnamedPlace),
    [filteredItems, unnamedPlace],
  );
  const groups = useMemo(
    () => groupByMonth(filteredItems, locale, t),
    [filteredItems, locale, t],
  );

  // 海报只放公开足迹：即使是本人保存，也不应把私人手记的位置带进可分享的图片。
  const posterData = useMemo<FootprintPosterData | null>(() => {
    if (!data) return null;
    const publicItems = items.filter((item) => item.visibility === "public");
    if (publicItems.length === 0) return null;
    const publicCities = computeCityStats(publicItems, unknownCity, locale);
    const publicCountries = computeCountryStats(publicItems, countryByItem, locale);
    const publicClusters = clusterFootprints(publicItems, unnamedPlace);
    const places = new Set(
      publicItems.map((item) => `${item.lat.toFixed(3)},${item.lng.toFixed(3)}`),
    ).size;
    const oldest = publicItems[publicItems.length - 1];
    const newest = publicItems[0];
    return {
      username: data.user.username,
      displayName: data.user.displayName,
      title: data.isOwner
        ? t("profile.footprints.titleMine")
        : t("profile.footprints.titleOther", { name: data.user.displayName }),
      // 本人优先使用登录态中的头像，避免足迹接口缓存导致刚上传的头像未生效
      avatarUrl: data.isOwner ? me?.avatarUrl || data.user.avatarUrl : data.user.avatarUrl,
      stats: {
        posts: publicItems.length,
        cities: publicCities.length,
        places,
        countries: publicCountries.length,
      },
      spanLabel: spanLabel(oldest?.createdAt, newest?.createdAt, t),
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
  }, [data, items, countryByItem, me?.avatarUrl, locale, t, unknownCity, unnamedPlace]);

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
        <p className="display mt-6 text-2xl font-medium">{t("profile.footprints.privateTitle")}</p>
        <p className="mt-2 text-xs leading-relaxed text-stone">
          {t("profile.footprints.privateDesc", { username })}
        </p>
        <Link to={`/u/${username}`} className="btn-primary btn-sm mt-6">
          {t("profile.footprints.backToProfile")}
        </Link>
      </div>
    );
  }

  if (notFound || (footprintsQuery.isError && !data)) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-2xl font-medium">{t("profile.notFound")}</p>
        <p className="mt-2 text-xs text-stone">{t("profile.footprints.notFoundDesc")}</p>
        <Link to="/" className="btn-primary btn-sm mt-6">
          {t("profile.backHome")}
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
        isOwner
          ? t("profile.footprints.noPublicOwner")
          : t("profile.footprints.noPublicOther"),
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
      toast(
        isPublic
          ? t("profile.footprints.linkCopied")
          : t("profile.footprints.linkCopiedPrivate"),
      );
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast(t("profile.footprints.copyFailed"), "error");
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
          <ArrowLeft size={14} /> {t("profile.footprints.backToProfileShort")}
        </Link>
        <div className="flex items-center gap-2">
          {isOwner && (
            <Link to="/settings" className="btn-ghost btn-sm hidden sm:inline-flex">
              <Settings2 size={14} /> {t("profile.footprints.privacySettings")}
            </Link>
          )}
          <button
            type="button"
            onClick={openPoster}
            className="btn-primary btn-sm"
            title={t("profile.footprints.posterTitle")}
            aria-label={t("profile.footprints.posterTitle")}
          >
            <ImageDown size={14} />
            <span className="hidden sm:inline">{t("profile.footprints.posterGenerate")}</span>
            <span className="sm:hidden">{t("profile.footprints.posterShort")}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="btn-outline btn-sm"
            aria-label={copied ? t("profile.footprints.linkCopied") : t("profile.footprints.shareAria")}
          >
            {copied ? <Check size={14} /> : <Share2 size={14} />}
            <span className="hidden sm:inline">
              {copied ? t("profile.footprints.copied") : t("profile.footprints.share")}
            </span>
          </button>
        </div>
      </div>

      <header className="mt-6 flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:gap-7">
        <span className="shrink-0 rounded-full border border-line bg-paper p-[3px]">
          <span className="flex rounded-full">
            <Avatar name={user.displayName} src={user.avatarUrl} size="xl" />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="kicker">{t("profile.footprints.kicker")}</p>
          <h1 className="display mt-2 text-[30px] font-medium leading-tight sm:text-[34px]">
            {isOwner
              ? t("profile.footprints.titleMine")
              : t("profile.footprints.titleOther", { name: user.displayName })}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-stone">
            <span className="font-mono">@{user.username}</span>
            {/* 名片展示性别：未设置时不渲染任何占位。 */}
            {(() => {
              const genderText =
                user.gender === "male"
                  ? t("gender.male")
                  : user.gender === "female"
                    ? t("gender.female")
                    : "";
              return genderText ? (
                <span className="rounded-full border border-line px-1.5 py-px text-[10px] text-ink-soft">
                  {genderText}
                </span>
              ) : null;
            })()}
            {user.homeCity && (
              <span className="flex items-center gap-1">
                <MapPin size={12} strokeWidth={1.5} />{" "}
                {t("profile.homeCity", { city: user.homeCity })}
              </span>
            )}
            {stats.firstAt && (
              <span>{t("profile.footprints.sinceDate", { date: formatDate(stats.firstAt) })}</span>
            )}
            <span
              className={cn(
                "flex items-center gap-1",
                isPublic ? "text-ink-soft" : "text-stone",
              )}
            >
              {isPublic ? <Globe2 size={12} strokeWidth={1.5} /> : <Lock size={12} strokeWidth={1.5} />}
              {isPublic ? t("profile.footprints.public") : t("profile.footprints.private")}
            </span>
          </div>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-stone">
            {t("profile.footprints.heroDesc")}
          </p>
        </div>
      </header>

      <div className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-5">
        <StatCard
          label={t("profile.footprints.stat.places")}
          value={stats.places}
          suffix={t("profile.footprints.stat.placesSuffix")}
        />
        <StatCard
          label={t("profile.footprints.stat.countries")}
          value={countryShapes ? countryStats.length : "…"}
          suffix={t("profile.footprints.stat.countriesSuffix")}
        />
        <StatCard
          label={t("profile.footprints.stat.cities")}
          value={stats.cities}
          suffix={t("profile.footprints.stat.citiesSuffix")}
        />
        <StatCard
          label={t("profile.footprints.stat.posts")}
          value={stats.posts}
          suffix={t("profile.footprints.stat.postsSuffix")}
        />
        <StatCard
          label={t("profile.footprints.stat.span")}
          value={spanLabel(stats.firstAt, stats.lastAt, t)}
        />
      </div>

      {stats.firstAt && stats.lastAt && (
        <p className="mt-2 text-right text-[11px] text-stone">
          {t("profile.footprints.firstLast", {
            first: formatDate(stats.firstAt),
            last: formatDate(stats.lastAt),
          })}
        </p>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="kicker">{t("profile.footprints.mapKicker")}</p>
            <h2 className="display mt-1 text-[22px] font-medium">{t("profile.footprints.mapTitle")}</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder={t("profile.footprints.searchPlaceholder")}
                aria-label={t("profile.footprints.searchAria")}
                className="field h-9 w-44 pl-8 text-xs"
              />
            </div>
            {hasFilter && (
              <button type="button" onClick={resetFilters} className="btn-ghost btn-sm shrink-0">
                {t("profile.footprints.reset")}
              </button>
            )}
          </div>
        </div>

        {countryStats.length > 0 && (
          <div className="mt-3 flex items-center gap-2">
            <span className="w-7 shrink-0 text-[11px] text-stone">{t("profile.footprints.country")}</span>
            <div className="hide-scrollbar flex flex-1 gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setCountryFilter(null);
                  setCityFilter(null);
                }}
                className={cn("chip shrink-0", countryFilter === null && "chip-active")}
              >
                {t("profile.footprints.allCount", { count: countryStats.length })}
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
          <span className="w-7 shrink-0 text-[11px] text-stone">{t("profile.footprints.city")}</span>
          <div className="hide-scrollbar flex flex-1 gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCityFilter(null)}
              className={cn("chip shrink-0", cityFilter === null && "chip-active")}
            >
              {t("profile.footprints.allCount", { count: countryItems.length })}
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
              <p className="kicker">{t("profile.footprints.timelineKicker")}</p>
              <h2 className="display mt-1 text-[22px] font-medium">{t("profile.footprints.timelineTitle")}</h2>
            </div>
            <span className="text-[11px] text-stone">
              {t("profile.footprints.staysCount", { count: filteredItems.length })}
            </span>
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
                  <h3 className="shrink-0 font-mono text-[11px] tabular-nums text-stone">
                    {group.label}
                  </h3>
                  <span className="h-px flex-1 bg-line" />
                  <span className="shrink-0 text-[11px] tabular-nums text-stone">
                    {t("profile.footprints.litCount", { count: group.items.length })}
                  </span>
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
              <h3 className="flex items-center gap-1.5 text-xs font-medium">
                <Flag size={13} strokeWidth={1.5} /> {t("profile.footprints.countriesVisited")}
                <span className="ml-auto text-[11px] font-normal tabular-nums text-stone">
                  {t("profile.footprints.countSuffix", { count: countryStats.length })}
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
                              "truncate font-medium transition-colors duration-150 group-hover:text-ink",
                              countryFilter === country.name ? "text-ink" : "text-ink-soft",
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
                                ? "bg-ink"
                                : "bg-ink/20 group-hover:bg-ink/45",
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
              <h3 className="flex items-center gap-1.5 text-xs font-medium">
                <TrendingUp size={13} strokeWidth={1.5} /> {t("profile.footprints.topCities")}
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
                            "truncate font-medium transition-colors duration-150 group-hover:text-ink",
                            cityFilter === city.name ? "text-ink" : "text-ink-soft",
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
                            cityFilter === city.name ? "bg-ink" : "bg-ink/20 group-hover:bg-ink/45",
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
            <h3 className="flex items-center gap-1.5 text-xs font-medium">
              {isPublic ? <Globe2 size={13} strokeWidth={1.5} /> : <Lock size={13} strokeWidth={1.5} />}
              {isOwner
                ? t("profile.footprints.visibilityOwner")
                : t("profile.footprints.visibilityPublic")}
            </h3>
            <p className="mt-2 text-[11px] leading-relaxed text-stone">
              {isOwner
                ? isPublic
                  ? t("profile.footprints.visibilityOwnerPublic")
                  : t("profile.footprints.visibilityOwnerPrivate")
                : t("profile.footprints.visibilityOther", { username: user.username })}
            </p>
            {isOwner ? (
              <Link to="/settings" className="btn-outline btn-sm mt-3 w-full">
                <Settings2 size={13} />{" "}
                {isPublic
                  ? t("profile.footprints.managePrivacy")
                  : t("profile.footprints.makePublic")}
              </Link>
            ) : (
              <Link to="/create" className="btn-primary btn-sm mt-3 w-full">
                <MapPin size={13} strokeWidth={1.5} /> {t("profile.footprints.lightMyMap")}
              </Link>
            )}
            <button type="button" onClick={() => void copyLink()} className="btn-ghost btn-sm mt-1.5 w-full">
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? t("profile.footprints.linkCopiedShort") : t("profile.footprints.copyLink")}
            </button>
          </section>

          <p className="px-1 text-[11px] leading-relaxed text-stone/80">
            {isOwner
              ? t("profile.footprints.noteOwner")
              : t("profile.footprints.noteOther")}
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
  label,
  value,
  suffix,
}: {
  label: string;
  value: number | string;
  suffix?: string;
}) {
  return (
    <div className="bg-paper px-4 py-4">
      <span className="block text-[11px] text-stone">{label}</span>
      <span className="display mt-1 block truncate text-[22px] font-medium leading-tight tabular-nums">
        {value}
        {suffix && <span className="ml-1 font-sans text-[11px] font-normal text-stone">{suffix}</span>}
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
  const { locale, t } = useLocale();
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 py-3 text-left transition"
    >
      <span className="hidden w-12 shrink-0 text-right font-mono text-[11px] leading-tight tabular-nums text-stone sm:block">
        {formatMonthDay(item.createdAt, locale, t)}
        <br />
        <span className="text-[10px] text-stone/70">{relativeTimeAgo(item.createdAt, t)}</span>
      </span>

      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-mist">
        {item.coverUrl ? (
          <SmartImage
            src={item.coverUrl}
            alt={item.title || t("profile.footprints.coverAlt")}
            seed={item.id}
            className="h-full w-full"
            imgClassName="transition-opacity duration-200 group-hover:opacity-90"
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
          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 py-px text-[10px] font-medium text-white">
            {t("profile.footprints.video")}
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-medium transition-colors duration-150 group-hover:text-ink-soft">
            {item.title || t("profile.footprints.untitled")}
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
          <span className="truncate">
            {item.locationName || item.city || t("common.onTheRoad")}
          </span>
        </span>
        <span className="mt-0.5 block text-[10px] text-stone/80 sm:hidden">
          {formatDate(item.createdAt)} · {relativeTimeAgo(item.createdAt, t)}
        </span>
      </span>

      <span className="shrink-0 text-[11px] text-stone transition-colors duration-150 group-hover:text-ink">
        {t("profile.footprints.view")}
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
  const { t } = useLocale();
  if (hasFilter) {
    return (
      <div className="mt-6 rounded-lg border border-dashed border-line px-6 py-14 text-center">
        <Search size={22} strokeWidth={1.5} className="mx-auto text-stone" />
        <p className="mt-3 text-sm font-medium">{t("profile.footprints.noFiltered")}</p>
        <button type="button" onClick={onReset} className="btn-outline btn-sm mt-3">
          {t("profile.footprints.clearFilters")}
        </button>
      </div>
    );
  }
  if (hasAny) return null;
  return (
    <div className="mt-6 rounded-lg border border-dashed border-line px-6 py-14 text-center">
      <FootprintsIcon size={24} strokeWidth={1.5} className="mx-auto text-stone" />
      <p className="mt-3 text-sm font-medium">
        {isOwner ? t("profile.footprints.emptyMine") : t("profile.footprints.emptyOther")}
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-stone">
        {isOwner ? t("profile.footprints.emptyMineDesc") : t("profile.footprints.emptyOtherDesc")}
      </p>
      {isOwner && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link to="/create" className="btn-primary btn-sm">
            <MapPin size={13} strokeWidth={1.5} /> {t("profile.footprints.createLocated")}
          </Link>
          <Link to="/settings" className="btn-outline btn-sm">
            <Settings2 size={13} /> {t("profile.footprints.publishFootprints")}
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

function computeCityStats(items: FootprintPoint[], unknownCity: string, locale: Locale): CityStat[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const city = item.city || unknownCity;
    counts.set(city, (counts.get(city) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, locale),
  );
}

function computeCountryStats(
  items: FootprintPoint[],
  countryByItem: Map<string, string>,
  locale: Locale,
): CountryStat[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const country = countryByItem.get(item.id);
    if (!country) continue;
    counts.set(country, (counts.get(country) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, locale),
  );
}

function filterItems(
  items: FootprintPoint[],
  cityFilter: string | null,
  keyword: string,
  countryByItem: Map<string, string>,
  unknownCity: string,
): FootprintPoint[] {
  const trimmed = keyword.trim().toLowerCase();
  if (!cityFilter && !trimmed) return items;
  return items.filter((item) => {
    if (cityFilter && (item.city || unknownCity) !== cityFilter) return false;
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
function clusterFootprints(items: FootprintPoint[], unnamedPlace: string): FootprintCluster[] {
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
    label: group.locationName || group.city || unnamedPlace,
    city: group.city,
    count: group.ids.length,
    privateOnly: group.privateCount === group.ids.length,
    postIds: group.ids,
  }));
}

function groupByMonth(
  items: FootprintPoint[],
  locale: Locale,
  t: T,
): { key: string; label: string; items: FootprintPoint[] }[] {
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
    const monthNumber = Number(month);
    const label =
      locale === "en"
        ? new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
            new Date(Number(year), monthNumber - 1, 1),
          )
        : t("profile.footprints.monthLabel", { year, month: monthNumber });
    return { key, label, items: list };
  });
}

function spanLabel(
  firstAt: string | null | undefined,
  lastAt: string | null | undefined,
  t: T,
): string {
  if (!firstAt || !lastAt) return "—";
  const first = new Date(firstAt);
  const last = new Date(lastAt);
  if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return "—";
  const months =
    (last.getFullYear() - first.getFullYear()) * 12 + (last.getMonth() - first.getMonth()) + 1;
  const monthText = (value: number) =>
    value === 1
      ? t("profile.footprints.span.monthOne")
      : t("profile.footprints.span.monthMany", { months: value });
  if (months <= 1) return monthText(1);
  if (months < 12) return monthText(months);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearText =
    years === 1
      ? t("profile.footprints.span.yearOne")
      : t("profile.footprints.span.yearMany", { years });
  return rest > 0 ? `${yearText} ${monthText(rest)}` : yearText;
}

function formatMonthDay(value: string, locale: Locale, t: T): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  if (locale === "en") {
    return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
  }
  return t("profile.footprints.monthDay", {
    month: date.getMonth() + 1,
    day: date.getDate(),
  });
}

function relativeTimeAgo(value: string, t: T): string {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return t("profile.timeAgo.justNow");
  if (min < 60) return t("profile.timeAgo.minutes", { count: min });
  const hours = Math.floor(min / 60);
  if (hours < 24) return t("profile.timeAgo.hours", { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 30) return t("profile.timeAgo.days", { count: days });
  return formatDate(value);
}
