import { useEffect, useRef, type RefObject } from "react";

/**
 * 列表滚动到底部时自动加载下一页。
 *
 * 把返回的 ref 挂到列表末尾的哨兵元素上；`enabled` 为 false（没有下一页，
 * 或正在加载）时观察器会自动断开，加载完成后重新观察——如果哨兵仍在视口内，
 * 会立刻再触发一次，避免一屏还没填满就停住。
 */
export function useInfiniteScroll(
  onLoadMore: () => void,
  { enabled, rootMargin = "600px" }: { enabled: boolean; rootMargin?: string },
): RefObject<HTMLDivElement> {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  // 同一帧内的重复回调需要靠它拦一下：状态更新到重新观察之间还有时间窗。
  const canLoadRef = useRef(enabled);
  canLoadRef.current = enabled;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !enabled || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && canLoadRef.current) {
          onLoadMoreRef.current();
        }
      },
      { rootMargin },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [enabled, rootMargin]);

  return sentinelRef;
}
