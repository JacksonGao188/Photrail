import { useEffect, type RefObject } from "react";

/**
 * 让横向滚动的行支持鼠标滚轮 / 触控板上下滑。
 * 纵向滚动会转成横向滚动，滚到两端后交还给页面继续纵向滚动。
 */
export function useWheelScroll(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;

    const onWheel = (event: WheelEvent) => {
      // 横向手势与缩放交给浏览器默认处理
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const raw = event.deltaY;
      if (!raw) return;

      const step =
        event.deltaMode === 1
          ? raw * 16
          : event.deltaMode === 2
            ? raw * scroller.clientWidth
            : raw;

      const max = scroller.scrollWidth - scroller.clientWidth;
      if (max <= 1) return;

      const next = Math.max(0, Math.min(max, scroller.scrollLeft + step));
      if (next === scroller.scrollLeft) return;

      event.preventDefault();
      scroller.scrollLeft = next;
    };

    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [ref]);
}
