import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin, Search, Sparkles, Star } from "lucide-react";
import { CITY_OPTIONS } from "@trailog/shared";
import { PostGrid } from "@/components/PostGrid";
import { SmartImage } from "@/components/SmartImage";
import { cn } from "@/lib/utils";
import * as api from "@/lib/api";

const SUGGESTIONS = ["西湖", "日落", "故宫", "成都", "骑行", "咖啡"];

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const [input, setInput] = useState(q);
  const [tab, setTab] = useState<"all" | "posts" | "pois">("all");

  useEffect(() => setInput(q), [q]);

  const results = useQuery({
    queryKey: ["search", q],
    queryFn: () => api.searchAll(q),
    enabled: Boolean(q.trim()),
  });
  const cities = useQuery({
    queryKey: ["cities"],
    queryFn: api.fetchCities,
    staleTime: 5 * 60 * 1000,
  });

  function submit(value: string) {
    const next = value.trim();
    if (!next) {
      setParams({});
      return;
    }
    setParams({ q: next });
    setTab("all");
  }

  const posts = results.data?.posts ?? [];
  const pois = results.data?.pois ?? [];

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-8">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-stone transition hover:text-ink"
      >
        <ArrowLeft size={14} /> 首页
      </Link>

      <h1 className="display mt-4 text-[26px] font-semibold tracking-tight">搜索</h1>

      <form
        className="mt-4 flex items-center gap-2 rounded-lg bg-mist px-3.5 py-2.5 transition focus-within:bg-paper focus-within:ring-1 focus-within:ring-line sm:max-w-[470px]"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <Search size={16} className="shrink-0 text-stone" />
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="城市、景点、标签或旅行者…"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-stone"
          autoFocus
        />
        {input && (
          <button
            type="button"
            onClick={() => {
              setInput("");
              setParams({});
            }}
            className="shrink-0 text-[11px] font-medium text-stone hover:text-ink"
          >
            清除
          </button>
        )}
      </form>

      <div className="hide-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-1">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setInput(s);
              submit(s);
            }}
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition",
              q === s ? "bg-ink text-paper" : "bg-mist text-ink-soft hover:text-ink",
            )}
          >
            {s}
          </button>
        ))}
        <span className="mx-1 h-3 w-px shrink-0 bg-line" />
        {CITY_OPTIONS.slice(0, 4).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              setInput(c);
              submit(c);
            }}
            className="shrink-0 text-[11px] text-stone hover:text-ink"
          >
            {c}
          </button>
        ))}
      </div>

      {!q.trim() ? (
        <section className="mt-8">
          <div className="flex items-end justify-between">
            <h2 className="text-[13px] font-semibold text-stone">探索目的地</h2>
            <Link to="/explore" className="text-[11px] font-semibold text-coral hover:opacity-70">
              全部
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-[3px] sm:gap-2">
            {cities.isLoading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="skeleton aspect-square" />
                ))
              : cities.data?.items.map((city) => (
                  <Link
                    key={city.name}
                    to={`/explore`}
                    className="group relative aspect-square overflow-hidden bg-mist"
                  >
                    <SmartImage
                      src={city.coverUrl}
                      alt={city.name}
                      seed={`search-city-${city.name}`}
                      className="h-full w-full"
                      imgClassName="transition duration-500 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
                    <div className="absolute inset-x-3 bottom-2.5 text-white">
                      <p className="text-[14px] font-semibold">{city.name}</p>
                      <p className="mt-0.5 text-[10px] text-white/75">
                        {city.postCount} 篇旅记 · {city.poiCount} 处景点
                      </p>
                    </div>
                  </Link>
                ))}
          </div>
        </section>
      ) : results.isLoading ? (
        <div className="mt-8 grid grid-cols-3 gap-[3px] sm:gap-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="skeleton aspect-square" />
          ))}
        </div>
      ) : (
        <>
          <div className="mt-7 grid grid-cols-3 border-b border-line">
            {[
              { id: "all", label: "全部", count: posts.length + pois.length },
              { id: "posts", label: "旅记", count: posts.length },
              { id: "pois", label: "景点", count: pois.length },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={cn(
                  "-mt-px border-t-[1.5px] py-3 text-[11px] uppercase tracking-[0.14em] transition",
                  tab === t.id
                    ? "border-ink font-semibold text-ink"
                    : "border-transparent text-stone hover:text-ink-soft",
                )}
              >
                {t.label} <span className="tabular-nums">{t.count}</span>
              </button>
            ))}
          </div>

          {posts.length === 0 && pois.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-20 text-center">
              <Search size={28} strokeWidth={1.2} className="text-stone" />
              <p className="mt-3 text-[14px] font-semibold">没有找到「{q}」</p>
              <p className="mt-1 text-[12px] text-stone">换个关键词，或让 AI 帮你规划一座城市。</p>
              <Link to="/ai" className="btn-coral btn-sm mt-4">
                <Sparkles size={13} /> 生成一份攻略
              </Link>
            </div>
          ) : (
            <div className="space-y-9">
              {tab !== "posts" && pois.length > 0 && (
                <section>
                  <h2 className="mb-2 mt-6 text-[12px] font-semibold uppercase tracking-[0.14em] text-stone">
                    景点 · {pois.length}
                  </h2>
                  <div className="divide-y divide-line border-y border-line">
                    {pois.map((poi) => (
                      <Link
                        key={poi.id}
                        to={`/pois/${poi.id}`}
                        className="group flex items-center gap-3 py-3"
                      >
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
                            {poi.city} · {poi.district} · {poi.category}
                          </p>
                        </div>
                        <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-gold">
                          <Star size={11} fill="currentColor" />
                          {poi.rating}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {tab !== "pois" && posts.length > 0 && (
                <section>
                  <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-stone">
                    旅记 · {posts.length}
                  </h2>
                  <PostGrid posts={posts} />
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
