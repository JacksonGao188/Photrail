import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { CitySummary } from "@trailog/shared";
import {
  ArrowRight,
  Compass,
  Loader2,
  Plus,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { PostCard } from "@/components/PostCard";
import { SmartImage } from "@/components/SmartImage";
import { cn } from "@/lib/utils";
import { useInfiniteScroll } from "@/lib/useInfiniteScroll";
import { useWheelScroll } from "@/lib/useWheelScroll";
import * as api from "@/api";

const TABS = [
  { id: "latest", label: "推荐" },
  { id: "following", label: "关注" },
  { id: "saved", label: "收藏" },
] as const;

const TYPES = [
  { id: "", label: "全部" },
  { id: "photo", label: "照片" },
  { id: "video", label: "视频" },
  { id: "guide", label: "攻略" },
];

type TabId = (typeof TABS)[number]["id"];

export function FeedPage() {
  const { user } = useAuth();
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
            className="hide-scrollbar flex gap-4 overflow-x-auto border-b border-line bg-paper px-4 pb-4 pt-3"
          >
            <Link
              to={user ? "/create" : "/auth"}
              className="group flex w-[66px] shrink-0 flex-col items-center gap-1.5"
            >
              <span className="relative flex h-[62px] w-[62px] items-center justify-center rounded-full border border-dashed border-stone/50 bg-cream">
                {user ? (
                  <Avatar name={user.displayName} src={user.avatarUrl} size="md" />
                ) : (
                  <Compass size={24} className="text-stone" />
                )}
                <span className="absolute -bottom-0.5 right-0 flex h-5 w-5 items-center justify-center rounded-full border-2 border-paper bg-ink text-paper">
                  <Plus size={11} strokeWidth={3} />
                </span>
              </span>
              <span className="w-full truncate text-center text-[11px] text-ink-soft">
                {user ? "你的故事" : "登录"}
              </span>
            </Link>

            {cities.isLoading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex w-[66px] shrink-0 flex-col items-center gap-1.5">
                    <div className="skeleton h-[62px] w-[62px] rounded-full" />
                    <div className="skeleton h-2.5 w-9 rounded" />
                  </div>
                ))
              : cityItems.slice(0, 8).map((city) => (
                  <CityStory key={city.name} city={city} />
                ))}
          </div>

          {/* 标签 */}
          <div className="sticky top-14 z-30 bg-paper/95 backdrop-blur xl:top-0">
            <div className="grid grid-cols-3 border-b border-line">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "relative py-3.5 text-[13px] transition",
                    tab === t.id
                      ? "font-semibold text-ink after:absolute after:inset-x-6 after:bottom-0 after:h-[1.5px] after:bg-ink"
                      : "text-stone hover:text-ink-soft",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div
              ref={typeRowRef}
              className="hide-scrollbar flex items-center gap-2 overflow-x-auto border-b border-line px-4 py-2.5"
            >
              {TYPES.map((t) => (
                <button
                  key={t.id || "all"}
                  type="button"
                  onClick={() => setType(t.id)}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition",
                    type === t.id
                      ? "border-ink bg-ink text-paper"
                      : "border-line text-ink-soft hover:bg-cream",
                  )}
                >
                  {t.label}
                </button>
              ))}
              <span className="ml-auto hidden shrink-0 text-[10px] text-stone sm:block">
                {items.length > 0 ? `${items.length} 篇` : "记录每一次出发"}
              </span>
            </div>
          </div>

          {/* 帖子 */}
          {requiresAuth && !user ? (
            <div className="mx-4 my-10 rounded-lg border border-line px-6 py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line text-ink-soft">
                <Compass size={26} strokeWidth={1.5} />
              </span>
              <p className="mt-4 text-[15px] font-semibold">登录后，收藏你的下一段旅程</p>
              <p className="mx-auto mt-1.5 max-w-[280px] text-[12px] leading-relaxed text-stone">
                关注喜欢的旅行者、同步收藏夹，并在个人空间设置照片水印。
              </p>
              <Link to="/auth" className="btn-primary btn-sm mt-5">
                登录 / 注册
              </Link>
            </div>
          ) : posts.isLoading ? (
            <FeedSkeleton />
          ) : posts.isError ? (
            <div className="px-6 py-16 text-center text-[13px] text-stone">
              暂时无法加载旅记，请稍后重试。
            </div>
          ) : items.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line text-ink-soft">
                <Compass size={26} strokeWidth={1.5} />
              </span>
              <p className="mt-4 text-[15px] font-semibold">这里还很安静</p>
              <p className="mt-1 text-[12px] text-stone">成为第一个留下足迹的人。</p>
              <Link to="/create" className="btn-coral btn-sm mt-5">
                发布一篇旅记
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
                className="flex items-center justify-center gap-1.5 px-4 pb-2 pt-6 text-[12px] text-stone"
              >
                {posts.isFetchingNextPage ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    正在加载更多…
                  </>
                ) : posts.hasNextPage ? (
                  <>继续下滑加载更多</>
                ) : (
                  <>已经到底啦 · 共 {items.length} 篇旅记</>
                )}
              </div>
            </>
          )}
        </div>

        {/* ============================ 右侧栏 ============================ */}
        <aside className="hidden w-[320px] xl:block">
          <div className="sticky top-6 space-y-7 pb-10">
            {user ? (
              <div className="flex items-center gap-3">
                <Avatar name={user.displayName} src={user.avatarUrl} size="md" />
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-[13px] font-semibold">{user.username}</p>
                  <p className="mt-0.5 truncate text-[12px] text-stone">{user.displayName}</p>
                </div>
                <Link
                  to="/settings"
                  className="shrink-0 text-[12px] font-semibold text-coral hover:opacity-70"
                >
                  设置
                </Link>
              </div>
            ) : (
              <div className="rounded-lg border border-line bg-paper p-4">
                <p className="text-[14px] font-semibold">登录行迹，记录在路上</p>
                <p className="mt-1 text-[12px] leading-relaxed text-stone">
                  生成 AI 攻略、保存路线，并把照片做成带水印的手记。
                </p>
                <div className="mt-3 flex gap-2">
                  <Link to="/auth" className="btn-primary btn-sm flex-1">
                    登录
                  </Link>
                  <Link to="/explore" className="btn-outline btn-sm flex-1">
                    先逛逛
                  </Link>
                </div>
              </div>
            )}

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-stone">为你推荐</h2>
                <Link to="/explore" className="text-[11px] font-semibold text-ink hover:text-coral">
                  全部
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
                        className="group flex items-center gap-3 rounded-lg py-2"
                      >
                        <SmartImage
                          src={city.coverUrl}
                          alt={city.name}
                          seed={`rail-${city.name}`}
                          className="h-11 w-11 shrink-0 rounded-full"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <p className="truncate text-[13px] font-semibold group-hover:text-coral">
                            {city.name}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-stone">
                            {city.postCount} 篇旅记 · {city.poiCount} 处景点
                          </p>
                        </div>
                        <span className="shrink-0 text-[12px] font-semibold text-coral">
                          查看
                        </span>
                      </Link>
                    ))}
              </div>
            </section>

            <section className="rounded-lg border border-line bg-paper p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone">
                <Sparkles size={11} className="text-coral" />
                AI Trip Planner
              </p>
              <p className="display mt-2 text-[18px] font-semibold leading-snug">
                告诉 AI 几天、多少预算，
                <br />
                它替你排好整条路线。
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-stone">
                基于高德的站点顺序、通勤时间与沿途景点，一键生成可编辑的多日攻略。
              </p>
              <Link to="/ai" className="btn-primary btn-sm mt-3 w-full">
                生成我的攻略
                <ArrowRight size={13} />
              </Link>
            </section>

            <div className="space-y-1.5 px-1 text-[10px] leading-relaxed text-stone">
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Link to="/explore" className="hover:text-ink">目的地</Link>
                <Link to="/routes" className="hover:text-ink">路线规划</Link>
                <Link to="/ai" className="hover:text-ink">AI 攻略</Link>
                <Link to="/create" className="hover:text-ink">发布</Link>
              </div>
              <p>© 2026 行迹 TRAILOG</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CityStory({ city }: { city: CitySummary }) {
  return (
    <Link
      to={`/search?q=${encodeURIComponent(city.name)}`}
      className="group flex w-[66px] shrink-0 flex-col items-center gap-1.5"
    >
      <span className="block rounded-full bg-brand p-[2px]">
        <span className="block rounded-full border-2 border-paper">
          <SmartImage
            src={city.coverUrl}
            alt={city.name}
            seed={`feed-story-${city.name}`}
            className="h-[58px] w-[58px] rounded-full"
            imgClassName="transition duration-500 group-hover:scale-105"
          />
        </span>
      </span>
      <span className="w-full truncate text-center text-[11px] text-ink-soft">{city.name}</span>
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
