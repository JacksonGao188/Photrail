import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Globe2, Loader2, Lock, Pencil, X } from "lucide-react";
import { CITY_OPTIONS, CITY_OPTIONS_EN } from "@photrail/shared";
import type { Post } from "@photrail/shared";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import * as api from "@/api";

interface EditPostDialogProps {
  post: Post | null;
  onClose: () => void;
  onSaved: (post: Post) => void;
}

/** 编辑旅记的标题、正文与可见性；媒体文件保持不变。 */
export function EditPostDialog({ post, onClose, onSaved }: EditPostDialogProps) {
  const { locale, t } = useLocale();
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
      toast(t("feed.edit.titleOrContent"), "error");
      return;
    }
    if (post.type === "text" && !nextContent) {
      toast(t("feed.edit.noteNeedsContent"), "error");
      return;
    }
    if (post.type === "guide" && !nextTitle) {
      toast(t("feed.edit.aiNeedsTitle"), "error");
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
      toast(t("feed.edit.saved"));
      onSaved(updated);
    } catch (err) {
      toast(err instanceof Error ? err.message : t("feed.edit.saveFailed"), "error");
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
            <h2 id="edit-post-title" className="display mt-2 text-lg font-medium">
              {t("feed.edit.title")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="btn-ghost -mr-2 -mt-1 p-2 disabled:opacity-50"
            aria-label={t("layout.close")}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(event) => void submit(event)} className="mt-5">
          <label className="label" htmlFor="edit-post-heading">
            {t("feed.edit.titleLabel")}
          </label>
          <input
            id="edit-post-heading"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder={t("feed.edit.titlePlaceholder")}
            className="field"
          />

          <label className="label mt-4" htmlFor="edit-post-content">
            {t("feed.edit.contentLabel")}
          </label>
          <textarea
            id="edit-post-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={3000}
            rows={7}
            placeholder={t("feed.edit.contentPlaceholder")}
            className="field resize-none leading-relaxed"
          />
          <div className="mt-1.5 text-right text-[10px] text-stone">{content.length} / 3000</div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">{t("feed.edit.city")}</span>
              <select value={city} onChange={(event) => setCity(event.target.value)} className="field">
                {cityOptions.map((option) => (
                  <option key={option} value={option}>
                    {locale === "en" ? CITY_OPTIONS_EN[option] ?? option : option}
                  </option>
                ))}
                <option value="">{t("feed.edit.cityUnset")}</option>
              </select>
            </label>
            <label className="block">
              <span className="label">{t("feed.edit.locationLabel")}</span>
              <input
                value={locationName}
                onChange={(event) => setLocationName(event.target.value)}
                maxLength={80}
                placeholder={t("feed.edit.locationPlaceholder")}
                className="field"
              />
            </label>
          </div>

          <label className="label mt-4" htmlFor="edit-post-tags">
            {t("feed.edit.tagsLabel")}
          </label>
          <input
            id="edit-post-tags"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder={t("feed.edit.tagsPlaceholder")}
            className="field"
          />

          <p className="label mt-4">{t("feed.edit.visibility")}</p>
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
                <span className="block font-medium">{t("feed.edit.public")}</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "public" ? "text-paper/60" : "text-stone/70")}>
                  {t("feed.edit.publicDesc")}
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
                <span className="block font-medium">{t("feed.edit.private")}</span>
                <span className={cn("mt-0.5 block text-[10px]", visibility === "private" ? "text-paper/60" : "text-stone/70")}>
                  {t("feed.edit.privateDesc")}
                </span>
              </span>
            </button>
          </div>

          <p className="mt-4 rounded-lg border border-line bg-cream/50 px-3 py-2.5 text-[10px] leading-relaxed text-stone">
            {post.type === "guide"
              ? t("feed.edit.guideNote")
              : t("feed.edit.photoNote")}
          </p>

          <div className="mt-5 flex gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="btn-outline flex-1">
              {t("feed.edit.cancel")}
            </button>
            <button type="submit" disabled={saving} className="btn-coral flex-1">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Pencil size={15} />}
              {saving ? t("feed.edit.saving") : t("feed.edit.save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
