import { useEffect, useState } from "react";
import { cn, gradientFor, initials } from "@/lib/utils";

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
  className?: string;
  /** 关闭自带的白色描边，交给外层自定义外环 */
  ring?: boolean;
}

const SIZES = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-lg",
  xl: "h-24 w-24 text-3xl",
  "2xl": "h-24 w-24 text-3xl sm:h-[150px] sm:w-[150px] sm:text-4xl",
};

export function Avatar({ name, src, size = "md", className, ring = true }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full",
        ring && "ring-2 ring-paper",
        SIZES[size],
        className,
      )}
      style={{ background: showImage ? undefined : gradientFor(name || "traveler") }}
    >
      {showImage ? (
        <img
          src={src ?? undefined}
          alt={name}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="display font-semibold text-white">{initials(name)}</span>
      )}
    </span>
  );
}
