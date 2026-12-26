import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Media } from "@photrail/shared";
import { useLocale } from "@/i18n/LocaleContext";
import { cn, filterClass } from "@/lib/utils";

/** 100% 为适应画布，允许进一步缩小到 50% */
const FIT_SCALE = 1;
const MIN_SCALE = 0.5;
const MAX_SCALE = 6;
const ZOOM_STEP = 1.25;

interface ImageLightboxProps {
  /** 只传图片，视频由详情页自行播放 */
  images: Media[];
  index: number;
  title?: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function distanceOf(points: { x: number; y: number }[]) {
  const [a, b] = points;
  if (!a || !b) return 1;
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
}

/**
 * 全屏图片预览：支持缩放、旋转、镜像，以及多图左右切换。
 * 通过 portal 挂在 body 上，避免被详情页的 overflow / 层叠上下文裁切。
 */
export function ImageLightbox({ images, index, title, onIndexChange, onClose }: ImageLightboxProps) {
  const { t } = useLocale();
  const total = images.length;
  const image = images[index] ?? images[0];

  const [scale, setScale] = useState(FIT_SCALE);
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ scale: number; distance: number } | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const moved = useRef(false);
  const downOnBackdrop = useRef(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const zoomBy = (factor: number) => {
    setScale((current) => clamp(current * factor, MIN_SCALE, MAX_SCALE));
  };

  const reset = () => {
    setScale(FIT_SCALE);
    setRotation(0);
    setFlipped(false);
    setOffset({ x: 0, y: 0 });
  };

  /* 切换图片时回到初始状态 */
  useEffect(() => {
    setScale(FIT_SCALE);
    setRotation(0);
    setFlipped(false);
    setOffset({ x: 0, y: 0 });
  }, [index]);

  /* 缩到适应画布及以下时把画面重新居中 */
  useEffect(() => {
    if (scale <= FIT_SCALE) setOffset({ x: 0, y: 0 });
  }, [scale]);

  /* 打开期间锁定页面滚动 */
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  /* 记录画布尺寸：旋转 90° 后需要用它交换宽高约束 */
  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const update = () => {
      setCanvasSize({ width: node.clientWidth, height: node.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /* 滚轮缩放：React 的 onWheel 是被动监听，这里手动挂非被动事件 */
  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      setScale((current) => clamp(current * factor, MIN_SCALE, MAX_SCALE));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  /* 键盘：Esc 关闭，方向键切换，加减缩放，0 重置 */
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (total > 1 && event.key === "ArrowLeft") {
        event.preventDefault();
        onIndexChange((index - 1 + total) % total);
        return;
      }
      if (total > 1 && event.key === "ArrowRight") {
        event.preventDefault();
        onIndexChange((index + 1) % total);
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setScale((current) => clamp(current * ZOOM_STEP, MIN_SCALE, MAX_SCALE));
        return;
      }
      if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        setScale((current) => clamp(current / ZOOM_STEP, MIN_SCALE, MAX_SCALE));
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        reset();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, total, onClose, onIndexChange]);

  if (!image) return null;

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    moved.current = false;
    downOnBackdrop.current = event.target === event.currentTarget;
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size === 1) {
      swipeStart.current = { x: event.clientX, y: event.clientY };
      drag.current =
        scale > FIT_SCALE
          ? { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y }
          : null;
    } else if (pointers.current.size === 2) {
      pinch.current = { scale, distance: distanceOf(Array.from(pointers.current.values())) };
      drag.current = null;
      swipeStart.current = null;
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    if (Math.hypot(event.clientX - previous.x, event.clientY - previous.y) > 3) {
      moved.current = true;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size >= 2 && pinch.current) {
      const distance = distanceOf(Array.from(pointers.current.values()));
      setScale(
        clamp(pinch.current.scale * (distance / pinch.current.distance), MIN_SCALE, MAX_SCALE),
      );
      return;
    }

    if (drag.current) {
      setOffset({
        x: drag.current.ox + (event.clientX - drag.current.x),
        y: drag.current.oy + (event.clientY - drag.current.y),
      });
    }
  }

  function onPointerEnd(event: ReactPointerEvent<HTMLDivElement>, allowClose: boolean) {
    const wasBackdrop = downOnBackdrop.current;
    const swipe = swipeStart.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      drag.current = null;
      swipeStart.current = null;
      setDragging(false);
      downOnBackdrop.current = false;
      // 未缩放时横向滑动切换图片
      if (total > 1 && swipe && scale <= FIT_SCALE) {
        const dx = event.clientX - swipe.x;
        const dy = event.clientY - swipe.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          onIndexChange(dx < 0 ? (index + 1) % total : (index - 1 + total) % total);
          return;
        }
      }
      // 点击（未拖动）画布空白处关闭预览。用 pointer 事件而不是 click，
      // 因为 setPointerCapture 会把后续 click 重定向到画布上。
      if (allowClose && wasBackdrop && !moved.current) onClose();
      return;
    }
    if (pointers.current.size === 1) {
      const [point] = Array.from(pointers.current.values());
      drag.current =
        scale > FIT_SCALE
          ? { x: point.x, y: point.y, ox: offset.x, oy: offset.y }
          : null;
    }
  }

  const transform = `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale}) scaleX(${
    flipped ? -1 : 1
  }) rotate(${rotation}deg)`;
  // 旋转 90° / 270° 后宽高互换：用容器查询单位约束原始尺寸，
  // 保证横图竖过来后仍然完整落在画布内，而不是被裁掉。
  const quarterTurn = Math.abs(rotation / 90) % 2 === 1;

  return createPortal(
    <div
      className="fixed inset-0 z-120 flex flex-col bg-black/95 text-white backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t("feed.lightbox.aria")}
    >
      {/* 顶栏：标题 / 序号 / 关闭 */}
      <header className="relative z-20 flex items-start justify-between gap-4 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
        <div className="min-w-0 pt-1">
          {title && <p className="truncate text-sm font-medium text-white/85">{title}</p>}
          <p className="mt-0.5 text-[11px] tabular-nums tracking-[0.18em] text-white/55">
            {index + 1} / {total}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("feed.lightbox.close")}
          title={t("feed.lightbox.close")}
          autoFocus
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/90 backdrop-blur transition hover:bg-white/20 active:scale-95"
        >
          <X size={18} />
        </button>
      </header>

      {/* 画布：拖动 / 双指缩放 / 空白处点击关闭 */}
      <div
        ref={canvasRef}
        className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden px-3 pb-2 sm:px-20"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => onPointerEnd(event, true)}
        onPointerCancel={(event) => onPointerEnd(event, false)}
      >
        <img
          key={image.id}
          src={image.url}
          alt={title || t("feed.photoAlt")}
          draggable={false}
          onDragStart={(event) => event.preventDefault()}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => {
            event.stopPropagation();
            setScale((current) => (current === FIT_SCALE ? 2.5 : FIT_SCALE));
          }}
          className={cn("max-h-full max-w-full object-contain", filterClass(image.filter))}
          style={{
            transform,
            maxWidth: quarterTurn && canvasSize.height ? canvasSize.height : undefined,
            maxHeight: quarterTurn && canvasSize.width ? canvasSize.width : undefined,
            transition: dragging ? "none" : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
            cursor: scale > FIT_SCALE ? "grab" : "zoom-in",
            willChange: "transform",
          }}
        />
      </div>

      {/* 多图左右切换 */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={() => onIndexChange((index - 1 + total) % total)}
            aria-label={t("feed.prevImage")}
            className="absolute left-2 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur transition hover:bg-black/70 active:scale-95 sm:left-5"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            onClick={() => onIndexChange((index + 1) % total)}
            aria-label={t("feed.nextImage")}
            className="absolute right-2 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur transition hover:bg-black/70 active:scale-95 sm:right-5"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      {/* 底部工具条 */}
      <div className="relative z-20 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1">
        <div className="flex items-center gap-0.5 rounded-full border border-white/15 bg-black/60 p-1 backdrop-blur-md">
          <ToolButton label={t("feed.lightbox.zoomOut")} onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={scale <= MIN_SCALE}>
            <ZoomOut size={17} />
          </ToolButton>
          <span className="min-w-12 text-center text-[11px] font-medium tabular-nums text-white/70">
            {Math.round(scale * 100)}%
          </span>
          <ToolButton label={t("feed.lightbox.zoomIn")} onClick={() => zoomBy(ZOOM_STEP)} disabled={scale >= MAX_SCALE}>
            <ZoomIn size={17} />
          </ToolButton>

          <span className="mx-1 h-5 w-px bg-white/15" />

          <ToolButton label={t("feed.lightbox.rotateLeft")} onClick={() => setRotation((current) => current - 90)}>
            <RotateCcw size={17} />
          </ToolButton>
          <ToolButton label={t("feed.lightbox.rotateRight")} onClick={() => setRotation((current) => current + 90)}>
            <RotateCw size={17} />
          </ToolButton>
          <ToolButton
            label={flipped ? t("feed.lightbox.unflip") : t("feed.lightbox.flip")}
            onClick={() => setFlipped((current) => !current)}
            active={flipped}
          >
            <FlipHorizontal2 size={17} />
          </ToolButton>

          <span className="mx-1 h-5 w-px bg-white/15" />

          <ToolButton label={t("feed.lightbox.reset")} onClick={reset}>
            <RefreshCw size={16} />
          </ToolButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ToolButton({
  label,
  onClick,
  children,
  active = false,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent",
        active && "bg-white/20 text-white",
      )}
    >
      {children}
    </button>
  );
}
