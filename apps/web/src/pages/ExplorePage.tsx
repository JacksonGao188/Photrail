import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { CitySummary, POI } from "@trailog/shared";
import {
  ArrowUpRight,
  MapPin,
  Search,
  Sparkles,
  Star,
} from "lucide-react";
import { MapView } from "@/components/MapView";
import { PostTile } from "@/components/PostGrid";
import { SmartImage } from "@/components/SmartImage";
import { cn } from "@/lib/utils";
import * as api from "@/lib/api";

export function ExplorePage() {
  const cities = useQuery({ queryKey: ["cities"], queryFn: api.fetchCities });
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
    <div className="mx-auto w-full max-w-[935px] px-0 pb-10 pt-3 sm:px-4 lg:px-0 lg:pt-8">
      {/* 顶部标题 */}
      <div className="flex items-end justify-between gap-4 px-4 sm:px-0">
        <div>
          <h1 className="display text-[26px] font-semibold tracking-tight">发现</h1>
          <p className="mt-1 text-[13px] text-stone">按城市翻看旅行者拍下的风景</p>
        </div>
        <Link
          to="/search"
          className="flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[12px] font-medium text-ink-soft transition hover:bg-paper"
        >
          <Search size={14} />
          搜索
        </Link>
      </div>

      {/* 城市故事圈 */}
      <div className="hide-scrollbar mt-5 flex gap-5 overflow-x-auto px-4 pb-1 sm:px-0">
        {cities.isLoading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
                <div className="skeleton h-[64px] w-[64px] rounded-full" />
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
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 pb-4 sm:px-0">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-stone">City Notes</p>
          <h2 className="display mt-1 text-[22px] font-semibold">{city}</h2>
          {summary && (
            <p className="mt-1 text-[11px] text-stone">
              {summary.poiCount} 个景点 · {summary.postCount} 篇旅记
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/search?q=${encodeURIComponent(city)}`}
            className="text-[12px] font-semibold text-coral hover:opacity-70"
          >
            查看全部
          </Link>
          <Link to="/ai" className="btn-primary btn-sm">
            <Sparkles size={13} />
            AI 攻略
          </Link>
        </div>
      </div>

      {/* 方形影像网格 */}
      <div className="mt-3 grid grid-cols-3 gap-[3px] sm:gap-2">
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
            <p className="display text-lg">这座城市还没有留下影像</p>
            <Link to="/create" className="btn-coral btn-sm mt-3">
              成为第一个
            </Link>
          </div>
        )}

      {/* 地图与景点清单 */}
      <section className="mt-10 grid gap-6 px-4 sm:px-0 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-stone">City Map</p>
              <h2 className="display mt-1 text-[22px] font-semibold">地图上的 {city}</h2>
            </div>
            <Link to="/routes" className="text-[12px] font-semibold text-coral hover:opacity-70">
              规划路线
            </Link>
          </div>
          <MapView points={mapPoints} className="h-[320px] w-full sm:h-[400px]" />
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[13px] font-semibold">值得绕路的地方</h3>
            <span className="text-[11px] text-stone">{pois.data?.items.length ?? 0} 处</span>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {(pois.data?.items ?? []).slice(0, 6).map((poi, i) => (
              <Link
                key={poi.id}
                to={`/pois/${poi.id}`}
                className="group flex items-center gap-3 py-3"
              >
                <span className="w-4 shrink-0 text-[11px] tabular-nums text-stone">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <SmartImage
                  src={poi.coverUrl}
                  alt={poi.name}
                  seed={poi.id}
                  className="h-12 w-12 shrink-0 rounded-md"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold group-hover:text-coral">
                    {poi.name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-stone">
                    <MapPin size={10} />
                    {poi.district} · {poi.category}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-gold">
                  <Star size={11} fill="currentColor" />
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
            className="mt-4 flex items-center justify-center gap-1 rounded-lg border border-line py-2.5 text-[12px] font-semibold text-ink-soft transition hover:bg-paper"
          >
            查看全部景点与手记 <ArrowUpRight size={13} />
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
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="group flex w-[68px] shrink-0 flex-col items-center gap-1.5"
    >
      <span
        className={cn(
          "block rounded-full p-[2px] transition",
          active
            ? "bg-coral"
            : "bg-line group-hover:bg-stone",
        )}
      >
        <span className="block rounded-full border-2 border-cream">
          <SmartImage
            src={city.coverUrl}
            alt={city.name}
            seed={`story-${city.name}`}
            className="h-[58px] w-[58px] rounded-full"
          />
        </span>
      </span>
      <span
        className={cn(
          "w-full truncate text-center text-[11px]",
          active ? "font-semibold text-ink" : "text-ink-soft",
        )}
      >
        {city.name}
      </span>
    </button>
  );
}

function POITile({ poi }: { poi: POI }) {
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
        imgClassName="transition duration-500 group-hover:scale-[1.04]"
      />
      <span className="absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white">
        景点
      </span>
      <div className="absolute inset-0 hidden items-center justify-center gap-4 bg-black/35 px-3 text-center text-[13px] font-semibold text-white opacity-0 transition group-hover:opacity-100 sm:flex">
        <span className="flex items-center gap-1.5">
          <MapPin size={15} fill="currentColor" />
          {poi.name}
        </span>
        <span className="flex items-center gap-1 text-gold">
          <Star size={15} fill="currentColor" />
          {poi.rating}
        </span>
      </div>
    </Link>
  );
}
