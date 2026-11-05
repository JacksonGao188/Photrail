import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

interface OverlayScrollProps {
  children: ReactNode;
  /** 作用于滚动视口的类名，例如控制最大高度（max-h-*）。 */
  className?: string;
}

interface DragState {
  pointerId: number;
  startY: number;
  startScrollTop: number;
}

/**
 * 隐藏原生滚动条、改用绝对定位细滚动条的滚动容器。
 * 原生滚动条会占据布局宽度，导致同栏内容与其他区块对不齐；
 * 悬浮滚动条不占位，只在滚动时沿内容右缘显示，且支持拖动。
 */
export function OverlayScroll({ children, className }: OverlayScrollProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const syncThumb = useCallback(() => {
    const viewport = viewportRef.current;
    const thumb = thumbRef.current;
    if (!viewport || !thumb) return;
    const { clientHeight, scrollHeight, scrollTop } = viewport;
    const scrollableDistance = scrollHeight - clientHeight;
    if (scrollableDistance <= 1) {
      thumb.style.display = "none";
      return;
    }
    const thumbHeight = Math.max(24, (clientHeight / scrollHeight) * clientHeight);
    const travel = clientHeight - thumbHeight;
    thumb.style.display = "";
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${(scrollTop / scrollableDistance) * travel}px)`;
  }, []);

  // 内容或视口尺寸变化（切换用户、筛选、字体加载）时重新计算滑块比例。
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    syncThumb();
    const observer = new ResizeObserver(syncThumb);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    return () => observer.disconnect();
  }, [syncThumb]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: viewport.scrollTop,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    const thumb = thumbRef.current;
    const drag = dragRef.current;
    if (!viewport || !thumb || !drag || drag.pointerId !== event.pointerId) return;
    const scrollableDistance = viewport.scrollHeight - viewport.clientHeight;
    const travel = viewport.clientHeight - thumb.offsetHeight;
    if (scrollableDistance <= 0 || travel <= 0) return;
    const delta = event.clientY - drag.startY;
    viewport.scrollTop = drag.startScrollTop + (delta / travel) * scrollableDistance;
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div className="relative">
      <div
        ref={viewportRef}
        onScroll={syncThumb}
        className={cn("hide-scrollbar overflow-y-auto overscroll-contain", className)}
      >
        {children}
      </div>
      <div className="pointer-events-none absolute inset-y-0 -right-2 w-2" aria-hidden="true">
        <div
          ref={thumbRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          style={{ display: "none" }}
          className="pointer-events-auto absolute right-0 top-0 w-1.5 cursor-default rounded-full bg-ink/25 opacity-70 transition-opacity duration-150 hover:opacity-100 active:opacity-100"
        />
      </div>
    </div>
  );
}
