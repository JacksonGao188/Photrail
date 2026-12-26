import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin, Search, Sparkles, Star } from "lucide-react";
import { CITY_OPTIONS, CITY_OPTIONS_EN } from "@photrail/shared";
import { PostGrid } from "@/components/PostGrid";
import { SmartImage } from "@/components/SmartImage";
import { useLocale, type Locale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import * as api from "@/api";

const SUGGESTIONS = [
  { value: "西湖", labelKey: "feed.search.suggestion.westLake" },
  { value: "日落", labelKey: "feed.search.suggestion.sunset" },
  { value: "故宫", labelKey: "feed.search.suggestion.forbiddenCity" },
  { value: "成都", labelKey: "feed.search.suggestion.chengdu" },
  { value: "骑行", labelKey: "feed.search.suggestion.cycling" },
  { value: "咖啡", labelKey: "feed.search.suggestion.coffee" },
] as const;

function localizeCity(locale: Locale, name: string): string {
  return locale === "en" ? CITY_OPTIONS_EN[name] ?? name : name;
}

export function SearchPage() {
  const { locale, t } = useLocale();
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
        <ArrowLeft size={14} /> {t("nav.home")}
      </Link>

      <h1 className="display mt-4 text-[26px] font-medium tracking-tight">{t("nav.search")}</h1>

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
          placeholder={t("feed.search.placeholder")}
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
            {t("feed.search.clear")}
          </button>
        )}
      </form>

      <div className="hide-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-1">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.value}
            type="button"
            onClick={() => {
              setInput(s.value);
              submit(s.value);
            }}
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition",
              q === s.value ? "bg-ink text-paper" : "bg-mist text-ink-soft hover:text-ink",
            )}
          >
            {t(s.labelKey)}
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
            {localizeCity(locale, c)}
          </button>
        ))}
      </div>

      {!q.trim() ? (
        <section className="mt-8">
          <div className="flex items-end justify-between">
            <h2 className="text-[13px] font-semibold text-stone">{t("feed.search.exploreDestinations")}</h2>
            <Link to="/explore" className="text-[11px] font-semibold text-ink-soft hover:opacity-70">
              {t("feed.seeAll")}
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
                      alt={localizeCity(locale, city.name)}
                      seed={`search-city-${city.name}`}
                      className="h-full w-full"
                      imgClassName="transition duration-500 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
                    <div className="absolute inset-x-3 bottom-2.5 text-white">
                      <p className="text-[14px] font-semibold">{localizeCity(locale, city.name)}</p>
                      <p className="mt-0.5 text-[10px] text-white/75">
                        {t("feed.cityStats", { posts: city.postCount, spots: city.poiCount })}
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
              { id: "all", label: t("feed.type.all"), count: posts.length + pois.length },
              { id: "posts", label: t("feed.tab.posts"), count: posts.length },
              { id: "pois", label: t("feed.tab.pois"), count: pois.length },
            ].map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setTab(tabItem.id as typeof tab)}
                className={cn(
                  "-mt-px border-t-[1.5px] py-3 text-[11px] tracking-[0.02em] transition",
                  tab === tabItem.id
                    ? "border-ink font-medium text-ink"
                    : "border-transparent text-stone hover:text-ink-soft",
                )}
              >
                {tabItem.label} <span className="tabular-nums">{tabItem.count}</span>
              </button>
            ))}
          </div>

          {posts.length === 0 && pois.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-20 text-center">
              <Search size={28} strokeWidth={1.2} className="text-stone" />
              <p className="mt-3 text-[14px] font-semibold">{t("feed.search.noResults", { q })}</p>
              <p className="mt-1 text-[12px] text-stone">{t("feed.search.noResultsDesc")}</p>
              <Link to="/ai" className="btn-coral btn-sm mt-4">
                <Sparkles size={13} /> {t("feed.search.generateGuide")}
              </Link>
            </div>
          ) : (
            <div className="space-y-9">
              {tab !== "posts" && pois.length > 0 && (
                <section>
                  <h2 className="mb-2 mt-6 text-[12px] font-medium tracking-[0.02em] text-stone">
                    {t("feed.search.poisSection", { count: pois.length })}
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
                          <p className="truncate text-[13px] font-semibold group-hover:text-ink-soft">
                            {poi.name}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-stone">
                            <MapPin size={10} />
                            {localizeCity(locale, poi.city)} · {poi.district} · {poi.category}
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
                  <h2 className="mb-2 text-[12px] font-medium tracking-[0.02em] text-stone">
                    {t("feed.search.postsSection", { count: posts.length })}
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
