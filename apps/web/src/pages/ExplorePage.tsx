import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { CitySummary, POI } from "@photrail/shared";
import { CITY_OPTIONS_EN } from "@photrail/shared";
import { ArrowUpRight, MapPin, Search, Star } from "lucide-react";
import { MapView } from "@/components/MapView";
import { PostTile } from "@/components/PostGrid";
import { SmartImage } from "@/components/SmartImage";
import { useLocale, type Locale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import { useWheelScroll } from "@/lib/useWheelScroll";
import * as api from "@/api";

function localizeCity(locale: Locale, name: string): string {
  return locale === "en" ? CITY_OPTIONS_EN[name] ?? name : name;
}

export function ExplorePage() {
  const { locale, t } = useLocale();
  const cities = useQuery({ queryKey: ["cities"], queryFn: api.fetchCities });
  const cityRowRef = useRef<HTMLDivElement>(null);
  useWheelScroll(cityRowRef);
  const [selected, setSelected] = useState<string | null>(null);
  const cityItems = cities.data?.items ?? [];
  const city = selected ?? cityItems[0]?.name ?? "杭州";

  const pois = useQuery({
    queryKey: ["pois", city],
    queryFn: () => api.fetchPOIs({ city, limit: 24 }),
    enabled: Boolean(city),
  });

  const posts = useQuery({
    queryKey: ["city-posts", city, "explore"],
    queryFn: () => api.fetchPosts({ city, limit: 12 }),
    enabled: Boolean(city),
  });

  const mapPoints = useMemo(
    () =>
      (pois.data?.items ?? []).slice(0, 12).map((p) => ({
        lng: p.lng,
        lat: p.lat,
        label: p.name,
      })),
    [pois.data],
  );

  const summary = cityItems.find((c) => c.name === city);

  return (
    <div className="mx-auto w-full max-w-[935px] px-0 pb-12 pt-4 sm:px-6 lg:px-0 lg:pt-10">
      {/* 顶部标题 */}
      <div className="flex items-end justify-between gap-4 px-4 sm:px-0">
        <div>
          <h1 className="display text-[30px] font-medium leading-tight">{t("nav.explore")}</h1>
          <p className="mt-2 text-sm text-stone">{t("feed.explore.subtitle")}</p>
        </div>
        <Link
          to="/search"
          className="flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 text-xs font-medium text-ink-soft transition-colors duration-150 hover:bg-paper hover:text-ink"
        >
          <Search size={16} strokeWidth={1.5} />
          {t("nav.search")}
        </Link>
      </div>

      {/* 城市故事圈 */}
      <div
        ref={cityRowRef}
        className="hide-scrollbar mt-6 flex gap-5 overflow-x-auto px-4 pb-1 sm:px-0"
      >
        {cities.isLoading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex w-16 shrink-0 flex-col items-center gap-2">
                <div className="skeleton h-16 w-16 rounded-full" />
                <div className="skeleton h-2.5 w-10 rounded" />
              </div>
            ))
          : cityItems.map((c) => (
              <CityStory
                key={c.name}
                city={c}
                active={city === c.name}
                onClick={() => setSelected(c.name)}
              />
            ))}
      </div>

      {/* 选中城市标题 */}
      <div className="mt-8 flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 pb-4 sm:px-0">
        <div>
          <h2 className="display text-[24px] font-medium leading-tight">{localizeCity(locale, city)}</h2>
          {summary && (
            <p className="mt-1.5 text-xs tabular-nums text-stone">
              {t("feed.cityStatsPoi", { pois: summary.poiCount, posts: summary.postCount })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/search?q=${encodeURIComponent(city)}`}
            className="text-xs font-medium text-ink-soft transition-colors duration-150 hover:text-ink"
          >
            {t("feed.seeAll")}
          </Link>
          <Link to="/ai" className="btn-primary btn-sm">
            {t("nav.aiGuide")}
          </Link>
        </div>
      </div>

      {/* 方形影像网格 */}
      <div className="mt-4 grid grid-cols-3 gap-1 sm:gap-2">
        {posts.isLoading || pois.isLoading ? (
          Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="skeleton aspect-square" />
          ))
        ) : (
          <>
            {(posts.data?.items ?? []).map((post, i) => (
              <PostTile key={post.id} post={post} index={i} />
            ))}
            {(pois.data?.items ?? []).map((poi) => (
              <POITile key={poi.id} poi={poi} />
            ))}
          </>
        )}
      </div>

      {(posts.data?.items.length ?? 0) === 0 &&
        (pois.data?.items.length ?? 0) === 0 &&
        !posts.isLoading &&
        !pois.isLoading && (
          <div className="px-6 py-16 text-center">
            <p className="display text-xl">{t("feed.explore.empty")}</p>
            <Link to="/create" className="btn-coral btn-sm mt-4">
              {t("feed.explore.beFirst")}
            </Link>
          </div>
        )}

      {/* 地图与景点清单 */}
      <section className="mt-12 grid gap-8 px-4 sm:px-0 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 className="display text-[20px] font-medium leading-tight">
                {t("feed.mapOfCity", { city: localizeCity(locale, city) })}
              </h2>
            </div>
            <Link to="/routes" className="text-xs font-medium text-ink-soft transition-colors duration-150 hover:text-ink">
              {t("feed.planRoute")}
            </Link>
          </div>
          <MapView points={mapPoints} className="h-[320px] w-full sm:h-[400px]" />
        </div>

        <div>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-medium">{t("feed.worthDetour")}</h3>
            <span className="text-xs tabular-nums text-stone">
              {t("feed.poiCountUnit", { count: pois.data?.items.length ?? 0 })}
            </span>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {(pois.data?.items ?? []).slice(0, 6).map((poi, i) => (
              <Link
                key={poi.id}
                to={`/pois/${poi.id}`}
                className="group flex items-center gap-3 py-3.5"
              >
                <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-stone">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <SmartImage
                  src={poi.coverUrl}
                  alt={poi.name}
                  seed={poi.id}
                  className="h-12 w-12 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium transition-colors duration-150 group-hover:text-ink">
                    {poi.name}
                  </p>
                  <p className="mt-1 flex items-center gap-1 truncate text-xs text-stone">
                    <MapPin size={12} strokeWidth={1.5} />
                    {poi.district} · {poi.category}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-gold">
                  <Star size={12} strokeWidth={1.5} fill="currentColor" />
                  {poi.rating}
                </span>
              </Link>
            ))}
            {pois.isLoading &&
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 py-3">
                  <div className="skeleton h-12 w-12 rounded-md" />
                  <div className="flex-1 space-y-1.5">
                    <div className="skeleton h-3 w-1/2 rounded" />
                    <div className="skeleton h-2.5 w-2/3 rounded" />
                  </div>
                </div>
              ))}
          </div>
          <Link
            to={`/search?q=${encodeURIComponent(city)}`}
            className="mt-5 flex items-center justify-center gap-1.5 rounded-lg border border-line py-2.5 text-xs font-medium text-ink-soft transition-colors duration-150 hover:bg-paper hover:text-ink"
          >
            {t("feed.viewAllPoisPosts")} <ArrowUpRight size={14} strokeWidth={1.5} />
          </Link>
        </div>
      </section>
    </div>
  );
}

function CityStory({
  city,
  active,
  onClick,
}: {
  city: CitySummary;
  active: boolean;
  onClick: () => void;
}) {
  const { locale } = useLocale();
  const cityLabel = localizeCity(locale, city.name);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="group flex w-16 shrink-0 flex-col items-center gap-2"
    >
      <span
        className={cn(
          "relative block rounded-full border p-0.5 transition-colors duration-150",
          active ? "border-ink" : "border-line group-hover:border-stone",
        )}
      >
        <span className="block rounded-full border border-cream">
          <SmartImage
            src={city.coverUrl}
            alt={cityLabel}
            seed={`story-${city.name}`}
            className="h-14 w-14 rounded-full"
          />
        </span>
        {active && (
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-cream bg-coral" />
        )}
      </span>
      <span
        className={cn(
          "w-full truncate text-center text-xs",
          active ? "font-medium text-ink" : "text-ink-soft",
        )}
      >
        {cityLabel}
      </span>
    </button>
  );
}

function POITile({ poi }: { poi: POI }) {
  const { t } = useLocale();
  return (
    <Link
      to={`/pois/${poi.id}`}
      className="group relative aspect-square overflow-hidden bg-mist"
    >
      <SmartImage
        src={poi.coverUrl}
        alt={poi.name}
        seed={poi.id}
        className="h-full w-full"
        imgClassName="transition-opacity duration-200 group-hover:opacity-90"
      />
      <span className="absolute left-2 top-2 rounded-md bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
        {t("feed.poiBadge")}
      </span>
      <div className="absolute inset-0 hidden items-center justify-center gap-4 bg-black/35 px-3 text-center text-[13px] font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 sm:flex">
        <span className="flex items-center gap-1.5">
          <MapPin size={16} strokeWidth={1.5} fill="currentColor" />
          {poi.name}
        </span>
        <span className="flex items-center gap-1 text-gold">
          <Star size={16} strokeWidth={1.5} fill="currentColor" />
          {poi.rating}
        </span>
      </div>
    </Link>
  );
}
