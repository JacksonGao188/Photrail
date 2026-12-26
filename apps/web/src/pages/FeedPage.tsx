import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { CitySummary } from "@photrail/shared";
import { CITY_OPTIONS_EN } from "@photrail/shared";
import { ArrowRight, Compass, Loader2, Plus } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { PostCard } from "@/components/PostCard";
import { SmartImage } from "@/components/SmartImage";
import { useLocale, type Locale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import { useInfiniteScroll } from "@/lib/useInfiniteScroll";
import { useWheelScroll } from "@/lib/useWheelScroll";
import * as api from "@/api";

const TABS = [
  { id: "latest", labelKey: "feed.tab.recommended" },
  { id: "following", labelKey: "feed.tab.following" },
  { id: "saved", labelKey: "feed.tab.saved" },
] as const;

const TYPES = [
  { id: "", labelKey: "feed.type.all" },
  { id: "photo", labelKey: "feed.type.photo" },
  { id: "video", labelKey: "feed.type.video" },
  { id: "guide", labelKey: "feed.type.guide" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function localizeCity(locale: Locale, name: string): string {
  return locale === "en" ? CITY_OPTIONS_EN[name] ?? name : name;
}

export function FeedPage() {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const [tab, setTab] = useState<TabId>("latest");
  const [type, setType] = useState("");
  const storyRowRef = useRef<HTMLDivElement>(null);
  const typeRowRef = useRef<HTMLDivElement>(null);

  useWheelScroll(storyRowRef);
  useWheelScroll(typeRowRef);

  const requiresAuth = tab === "following" || tab === "saved";

  const posts = useInfiniteQuery({
    queryKey: ["posts", tab, type, user?.id ?? "anon"],
    queryFn: ({ pageParam }) =>
      api.fetchPosts({
        feed: tab === "latest" ? undefined : tab,
        type: type || undefined,
        cursor: pageParam,
        limit: 15,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor || undefined,
    enabled: !requiresAuth || Boolean(user),
  });

  const cities = useQuery({
    queryKey: ["cities"],
    queryFn: api.fetchCities,
    staleTime: 5 * 60 * 1000,
  });

  const items = posts.data?.pages.flatMap((p) => p.items) ?? [];
  const cityItems = cities.data?.items ?? [];

  // 滚动到列表底部自动加载下一页，不用再点按钮。
  const sentinelRef = useInfiniteScroll(
    () => void posts.fetchNextPage(),
    { enabled: posts.hasNextPage && !posts.isFetchingNextPage },
  );

  return (
    <div className="mx-auto w-full max-w-[935px] lg:pt-6">
      <div className="xl:grid xl:grid-cols-[minmax(0,470px)_320px] xl:gap-16">
        {/* ============================ 信息流 ============================ */}
        <div className="mx-auto w-full max-w-[470px] pb-8">
          {/* 故事圈 */}
          <div
            ref={storyRowRef}
            className="hide-scrollbar flex gap-4 overflow-x-auto border-b border-line bg-paper px-4 pb-4 pt-4"
          >
            <Link
              to={user ? "/create" : "/auth"}
              className="group flex w-16 shrink-0 flex-col items-center gap-2"
            >
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-mist">
                {user ? (
                  <Avatar name={user.displayName} src={user.avatarUrl} size="md" />
                ) : (
                  <Compass size={18} strokeWidth={1.5} className="text-stone" />
                )}
                <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full border-2 border-paper bg-ink text-paper">
                  <Plus size={11} strokeWidth={1.5} />
                </span>
              </span>
              <span className="w-full truncate text-center text-xs text-ink-soft">
                {user ? t("feed.story.yours") : t("nav.login")}
              </span>
            </Link>

            {cities.isLoading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex w-16 shrink-0 flex-col items-center gap-2">
                    <div className="skeleton h-16 w-16 rounded-full" />
                    <div className="skeleton h-2.5 w-10 rounded" />
                  </div>
                ))
              : cityItems.slice(0, 8).map((city) => (
                  <CityStory key={city.name} city={city} />
                ))}
          </div>

          {/* 标签 */}
          <div className="sticky top-14 z-30 bg-paper/95 backdrop-blur xl:top-0">
            <div className="grid grid-cols-3 border-b border-line">
              {TABS.map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setTab(tabItem.id)}
                  className={cn(
                    "relative py-3 text-[13px] transition-colors duration-150",
                    tab === tabItem.id
                      ? "font-medium text-ink after:absolute after:inset-x-6 after:bottom-0 after:h-px after:bg-ink"
                      : "text-stone hover:text-ink-soft",
                  )}
                >
                  {t(tabItem.labelKey)}
                </button>
              ))}
            </div>

            <div
              ref={typeRowRef}
              className="hide-scrollbar flex items-center gap-2 overflow-x-auto border-b border-line px-4 py-3"
            >
              {TYPES.map((typeItem) => (
                <button
                  key={typeItem.id || "all"}
                  type="button"
                  onClick={() => setType(typeItem.id)}
                  className={cn(
                    "shrink-0 rounded-md px-3 py-1.5 text-xs transition-colors duration-150",
                    type === typeItem.id
                      ? "bg-ink text-paper"
                      : "text-ink-soft hover:bg-mist/70 hover:text-ink",
                  )}
                >
                  {t(typeItem.labelKey)}
                </button>
              ))}
              <span className="ml-auto hidden shrink-0 text-xs tabular-nums text-stone sm:block">
                {items.length > 0 ? t("feed.postCountUnit", { count: items.length }) : t("feed.tagline")}
              </span>
            </div>
          </div>

          {/* 帖子 */}
          {requiresAuth && !user ? (
            <div className="mx-4 my-10 rounded-xl border border-line px-6 py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line text-stone">
                <Compass size={20} strokeWidth={1.5} />
              </span>
              <p className="mt-4 text-[15px] font-medium">{t("feed.auth.title")}</p>
              <p className="mx-auto mt-2 max-w-[280px] text-xs leading-relaxed text-stone">
                {t("feed.auth.desc")}
              </p>
              <Link to="/auth" className="btn-primary btn-sm mt-6">
                {t("nav.loginOrRegister")}
              </Link>
            </div>
          ) : posts.isLoading ? (
            <FeedSkeleton />
          ) : posts.isError ? (
            <div className="px-6 py-16 text-center text-[13px] text-stone">
              {t("feed.loadError")}
            </div>
          ) : items.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line text-stone">
                <Compass size={20} strokeWidth={1.5} />
              </span>
              <p className="mt-4 text-[15px] font-medium">{t("feed.empty.title")}</p>
              <p className="mt-1 text-xs text-stone">{t("feed.empty.desc")}</p>
              <Link to="/create" className="btn-coral btn-sm mt-6">
                {t("feed.empty.cta")}
              </Link>
            </div>
          ) : (
            <div className="space-y-4 pt-3">
              {items.map((post, i) => (
                <PostCard key={post.id} post={post} index={i} />
              ))}
            </div>
          )}

          {items.length > 0 && (
            <>
              {/* 滚动哨兵：进入视口即加载下一页 */}
              <div ref={sentinelRef} aria-hidden className="h-px w-full" />
              <div
                role="status"
                className="flex items-center justify-center gap-1.5 px-4 pb-2 pt-6 text-xs text-stone"
              >
                {posts.isFetchingNextPage ? (
                  <>
                    <Loader2 size={14} strokeWidth={1.5} className="animate-spin" />
                    {t("feed.loadingMore")}
                  </>
                ) : posts.hasNextPage ? (
                  <>{t("feed.scrollMore")}</>
                ) : (
                  <>{t("feed.endOfList", { count: items.length })}</>
                )}
              </div>
            </>
          )}
        </div>

        {/* ============================ 右侧栏 ============================ */}
        <aside className="hidden w-[320px] xl:block">
          <div className="sticky top-6 space-y-6 pb-10">
            {user ? (
              <div className="flex items-center gap-3">
                <Avatar name={user.displayName} src={user.avatarUrl} size="md" />
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-[13px] font-medium">{user.username}</p>
                  <p className="mt-0.5 truncate text-xs text-stone">{user.displayName}</p>
                </div>
                <Link
                  to="/settings"
                  className="shrink-0 text-xs font-medium text-ink-soft transition-colors duration-150 hover:text-ink"
                >
                  {t("nav.settingsAria")}
                </Link>
              </div>
            ) : (
              <div className="rounded-xl border border-line bg-paper p-5">
                <p className="text-sm font-medium">{t("feed.loginCard.title")}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-stone">
                  {t("feed.loginCard.desc")}
                </p>
                <div className="mt-4 flex gap-2">
                  <Link to="/auth" className="btn-primary btn-sm flex-1">
                    {t("nav.login")}
                  </Link>
                  <Link to="/explore" className="btn-outline btn-sm flex-1">
                    {t("feed.browseFirst")}
                  </Link>
                </div>
              </div>
            )}

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[13px] font-medium text-ink">{t("feed.recommended")}</h2>
                <Link to="/explore" className="text-xs font-medium text-stone transition-colors duration-150 hover:text-ink">
                  {t("feed.seeAll")}
                </Link>
              </div>
              <div className="space-y-1">
                {cities.isLoading
                  ? Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-3 py-2">
                        <div className="skeleton h-11 w-11 rounded-full" />
                        <div className="flex-1 space-y-1.5">
                          <div className="skeleton h-3 w-24 rounded" />
                          <div className="skeleton h-2.5 w-16 rounded" />
                        </div>
                      </div>
                    ))
                  : cityItems.slice(0, 5).map((city) => (
                      <Link
                        key={city.name}
                        to={`/search?q=${encodeURIComponent(city.name)}`}
                        className="group flex items-center gap-3 rounded-lg py-2.5"
                      >
                        <SmartImage
                          src={city.coverUrl}
                          alt={localizeCity(locale, city.name)}
                          seed={`rail-${city.name}`}
                          className="h-11 w-11 shrink-0 rounded-full"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <p className="truncate text-[13px] font-medium group-hover:text-ink-soft">
                            {localizeCity(locale, city.name)}
                          </p>
                          <p className="mt-1 truncate text-xs text-stone">
                            {t("feed.cityStats", { posts: city.postCount, spots: city.poiCount })}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs text-stone transition-colors duration-150 group-hover:text-ink">
                          {t("feed.view")}
                        </span>
                      </Link>
                    ))}
              </div>
            </section>

            <section className="rounded-xl border border-line bg-paper p-5">
              <p className="text-xs text-stone">{t("nav.aiGuide")}</p>
              <p className="display mt-2 text-[19px] leading-snug">
                {t("feed.aiCard.title1")}
                <br />
                {t("feed.aiCard.title2")}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-stone">
                {t("feed.aiCard.desc")}
              </p>
              <Link to="/ai" className="btn-primary btn-sm mt-4 w-full">
                {t("feed.aiCard.cta")}
                <ArrowRight size={14} strokeWidth={1.5} />
              </Link>
            </section>

            <div className="space-y-1.5 px-1 text-[11px] leading-relaxed text-stone">
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Link to="/explore" className="hover:text-ink">{t("footer.destinations")}</Link>
                <Link to="/routes" className="hover:text-ink">{t("feed.footer.routes")}</Link>
                <Link to="/ai" className="hover:text-ink">{t("nav.aiGuide")}</Link>
                <Link to="/create" className="hover:text-ink">{t("nav.create")}</Link>
              </div>
              <p>{t("feed.footer.copyright")}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CityStory({ city }: { city: CitySummary }) {
  const { locale } = useLocale();
  return (
    <Link
      to={`/search?q=${encodeURIComponent(city.name)}`}
      className="group flex w-16 shrink-0 flex-col items-center gap-2"
    >
      <span className="block overflow-hidden rounded-full">
        <SmartImage
          src={city.coverUrl}
          alt={localizeCity(locale, city.name)}
          seed={`feed-story-${city.name}`}
          className="h-14 w-14 rounded-full"
          imgClassName="transition-opacity duration-200 group-hover:opacity-90"
        />
      </span>
      <span className="w-full truncate text-center text-xs text-ink-soft">{localizeCity(locale, city.name)}</span>
    </Link>
  );
}

function FeedSkeleton() {
  return (
    <div className="space-y-6 pt-4">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i}>
          <div className="flex items-center gap-3 px-4 pb-3">
            <div className="skeleton h-9 w-9 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <div className="skeleton h-3 w-28 rounded" />
              <div className="skeleton h-2.5 w-20 rounded" />
            </div>
          </div>
          <div className="skeleton aspect-[4/5] w-full" style={{ animationDelay: `${i * 80}ms` }} />
          <div className="space-y-2 px-4 pt-3">
            <div className="skeleton h-3 w-1/4 rounded" />
            <div className="skeleton h-3 w-4/5 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}
