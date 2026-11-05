import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { cn, gradientFor } from "@/lib/utils";

interface SmartImageProps {
  src?: string | null;
  alt: string;
  seed: string;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
}

/**
 * 带渐变兜底的图片组件：网络图加载失败时呈现与内容相关的渐变，
 * 保证离线 / 图片源不可达时界面依然完整。
 */
export function SmartImage({ src, alt, seed, className, imgClassName, eager }: SmartImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = imgRef.current;
    // 缓存命中时 load 事件可能在 effect 之前（甚至早于 React 挂载监听器）就触发，
    // 若这里直接重置为 false，图片会永远停留在骨架屏。用 complete 状态兜底。
    const done = Boolean(img?.complete);
    setLoaded(done && (img?.naturalWidth ?? 0) > 0);
    setFailed(done && (img?.naturalWidth ?? 0) === 0 && Boolean(src));
  }, [src]);

  const showImage = Boolean(src) && !failed;

  return (
    <div
      className={cn("relative overflow-hidden bg-mist", className)}
      style={{ background: showImage ? undefined : gradientFor(seed) }}
    >
      {!loaded && showImage && <div className="skeleton absolute inset-0" />}
      {showImage && (
        <img
          ref={imgRef}
          src={src ?? undefined}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={eager ? "high" : "auto"}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            "h-full w-full object-cover transition-opacity duration-500",
            loaded ? "opacity-100" : "opacity-0",
            imgClassName,
          )}
        />
      )}
      {!showImage && (
        <div className="absolute inset-0 flex items-center justify-center text-white/70">
          <div className="flex flex-col items-center gap-2">
            <ImageOff size={20} />
            <span className="max-w-[80%] truncate text-[11px] tracking-wide">{alt}</span>
          </div>
        </div>
      )}
    </div>
  );
}
