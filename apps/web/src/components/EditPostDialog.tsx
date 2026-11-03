import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Globe2, Loader2, Lock, Pencil, X } from "lucide-react";
import { CITY_OPTIONS } from "@trailog/shared";
import type { Post } from "@trailog/shared";
import { useToast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import * as api from "@/lib/api";

interface EditPostDialogProps {
  post: Post | null;
  onClose: () => void;
  onSaved: (post: Post) => void;
}

/** 编辑旅记的标题、正文与可见性；媒体文件保持不变。 */
export function EditPostDialog({ post, onClose, onSaved }: EditPostDialogProps) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [city, setCity] = useState("");
  const [locationName, setLocationName] = useState("");
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!post) return;
    setTitle(post.title);
    setContent(post.content);
    setCity(post.city);
    setLocationName(post.locationName);
    setTags(post.tags.join(" "));
    setVisibility(post.visibility);
    setSaving(false);
  }, [post]);

  useEffect(() => {
    if (!post) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [post, saving, onClose]);

  const cityOptions = useMemo(
    () => Array.from(new Set([post?.city, ...CITY_OPTIONS].filter((value): value is string => Boolean(value)))),
    [post?.city],
  );

  if (!post) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!post) return;
    const nextTitle = title.trim();
    const nextContent = content.trim();
    if (!nextTitle && !nextContent) {
      toast("标题和正文至少保留一项", "error");
      return;
    }
    if (post.type === "text" && !nextContent) {
      toast("随笔不能删空正文", "error");
      return;
    }
    if (post.type === "guide" && !nextTitle) {
      toast("AI 作品需要保留标题", "error");
      return;
    }

    setSaving(true);
    try {
      const tagList = tags
        .split(/[\s,，#]+/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 8);
      const { post: updated } = await api.updatePost(post.id, {
        title: nextTitle,
        content: nextContent,
        city: city.trim(),
        locationName: locationName.trim(),
        tags: tagList,
        visibility,
      });
      toast("修改已保存");
      onSaved(updated);
    } catch (err) {
      toast(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/45 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-post-title"
        className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-paper p-5 shadow-2xl sm:rounded-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="kicker flex items-center gap-1.5">
              <Pencil size={11} /> Edit Entry
            </p>
            <h2 id="edit-post-title" className="display mt-2 text-lg font-semibold">
              编辑这篇旅记
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="btn-ghost -mr-2 -mt-1 p-2 disabled:opacity-50"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(event) => void submit(event)} className="mt-5">
          <label className="label" htmlFor="edit-post-heading">
            标题
          </label>
          <input
            id="edit-post-heading"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder="给这段旅程起个标题"
            className="field"
          />

          <label className="label mt-4" htmlFor="edit-post-content">
            正文
          </label>
          <textarea
            id="edit-post-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={3000}
            rows={7}
            placeholder="写下此刻的风、光线和心情…"
            className="field resize-none leading-relaxed"
          />
          <div className="mt-1.5 text-right text-[10px] text-stone">{content.length} / 3000</div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">城市</span>
              <select value={city} onChange={(event) => setCity(event.target.value)} className="field">
                {cityOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
                <option value="">不填写</option>
              </select>
            </label>
            <label className="block">
              <span className="label">地点描述</span>
              <input
                value={locationName}
                onChange={(event) => setLocationName(event.target.value)}
                maxLength={80}
                placeholder="例如：断桥东侧"
                className="field"
              />
            </label>
          </div>

          <label className="label mt-4" htmlFor="edit-post-tags">
            标签
          </label>
          <input
            id="edit-post-tags"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="日落 骑行 西湖（空格分隔，最多 8 个）"
            className="field"
          />

          <p className="label mt-4">可见性</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setVisibility("public")}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs transition",
                visibility === "public" ? "border-ink bg-ink text-paper" : "border-line text-stone hover:border-ink/40",
              )}
            >
              <Globe2 size={15} />
              <span>
                <span className="block font-medium">公开</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "public" ? "text-paper/60" : "text-stone/70")}>
                  所有人可见
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setVisibility("private")}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs transition",
                visibility === "private" ? "border-ink bg-ink text-paper" : "border-line text-stone hover:border-ink/40",
              )}
            >
              <Lock size={15} />
              <span>
                <span className="block font-medium">仅自己</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "private" ? "text-paper/60" : "text-stone/70")}>
                  私人手记
                </span>
              </span>
            </button>
          </div>

          <p className="mt-4 rounded-lg border border-line bg-cream/50 px-3 py-2.5 text-[10px] leading-relaxed text-stone">
            {post.type === "guide"
              ? "标题、城市与摘要会同步到对应的 AI 攻略 / 路线，照片与视频保持不变。"
              : "照片、视频、滤镜与 EXIF 不会被修改。"}
          </p>

          <div className="mt-5 flex gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="btn-outline flex-1">
              取消
            </button>
            <button type="submit" disabled={saving} className="btn-coral flex-1">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Pencil size={15} />}
              {saving ? "保存中…" : "保存修改"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
