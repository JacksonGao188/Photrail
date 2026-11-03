import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Check, Image as ImageIcon, Loader2, Save, ShieldCheck, UserRound, Wand2 } from "lucide-react";
import type { Me } from "@trailog/shared";
import { WATERMARK_TEMPLATES } from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { SmartImage } from "@/components/SmartImage";
import { Watermark } from "@/components/Watermark";
import { useToast } from "@/components/Toast";
import { cn, formatDate } from "@/lib/utils";
import * as api from "@/lib/api";

const SAMPLE = "https://picsum.photos/seed/trailog-watermark-sample/900/1120";

export function SettingsPage() {
  const { user, loading, setUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [homeCity, setHomeCity] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [template, setTemplate] = useState("classic");
  const [enabled, setEnabled] = useState(true);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!user || initialized) return;
    setDisplayName(user.displayName);
    setBio(user.bio);
    setHomeCity(user.homeCity);
    setAvatarUrl(user.avatarUrl);
    setTemplate(user.watermarkTemplate);
    setEnabled(user.watermarkEnabled);
    setInitialized(true);
  }, [user, initialized]);

  const save = useMutation({
    mutationFn: () =>
      api.updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        homeCity: homeCity.trim(),
        avatarUrl: avatarUrl.trim(),
        watermarkTemplate: template,
        watermarkEnabled: enabled,
      }),
    onSuccess: (res) => {
      setUser(res.user as Me);
      toast("资料与水印设置已保存");
    },
    onError: (err) => toast(err instanceof Error ? err.message : "保存失败", "error"),
  });

  if (loading) {
    return <div className="mx-auto max-w-3xl px-5 py-10"><div className="skeleton h-96 rounded-lg" /></div>;
  }
  if (!user) return <Navigate to="/auth?next=/settings" replace />;

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">Personal Space</p>
          <h1 className="display mt-2 text-[26px] font-semibold tracking-tight">个人空间设置</h1>
          <p className="mt-2 text-xs leading-relaxed text-stone">
            选择对外展示时使用的照片水印模版。原图与 EXIF 元数据不会被修改。
          </p>
        </div>
        <button type="button" onClick={() => void save.mutate()} disabled={save.isPending} className="btn-primary">
          {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          保存设置
        </button>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
        <div className="space-y-6">
          {/* 资料 */}
          <section className="surface p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <UserRound size={15} className="text-coral" /> 个人资料
            </h2>

            <div className="mt-5 flex items-center gap-4">
              <Avatar name={displayName || user.username} src={avatarUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <label className="label" htmlFor="avatarUrl">头像地址</label>
                <div className="relative">
                  <ImageIcon size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                  <input
                    id="avatarUrl"
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://…"
                    className="field py-2.5 pl-9 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="displayName">昵称</label>
                <input
                  id="displayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={24}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="homeCity">常驻城市</label>
                <input
                  id="homeCity"
                  value={homeCity}
                  onChange={(e) => setHomeCity(e.target.value)}
                  placeholder="例如：杭州"
                  className="field"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="label" htmlFor="bio">简介</label>
              <textarea
                id="bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={200}
                rows={3}
                placeholder="说说你喜欢的旅行方式…"
                className="field resize-none"
              />
              <p className="mt-1 text-right text-[10px] text-stone">{bio.length} / 200</p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-stone">
              <span>@{user.username}</span>
              <span>{user.email}</span>
              <span>{user.homeCity || "未设置常驻城市"}</span>
            </div>
          </section>

          {/* 水印 */}
          <section className="surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-medium">
                <Wand2 size={15} className="text-coral" /> 照片水印模版
              </h2>
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-stone">
                对外展示时启用水印
                <span className="relative">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span className="block h-6 w-10 rounded-full bg-line transition peer-checked:bg-pine" />
                  <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
                </span>
              </label>
            </div>

            <div className={cn("mt-5 grid gap-3 sm:grid-cols-2", !enabled && "opacity-50")}>
              {WATERMARK_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={!enabled}
                  onClick={() => setTemplate(t.id)}
                  className={cn(
                    "group relative overflow-hidden rounded-lg border text-left transition",
                    template === t.id ? "border-coral ring-2 ring-coral/15" : "border-line hover:border-ink/30",
                  )}
                >
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <SmartImage src={SAMPLE} alt={t.name} seed={`wm-${t.id}`} className="h-full w-full" />
                    <Watermark
                      template={t.id}
                      enabled
                      username={user.username}
                      displayName={displayName}
                      city={homeCity || "在路上"}
                      date={formatDate(new Date().toISOString())}
                      compact
                    />
                    {template === t.id && enabled && (
                      <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-coral text-paper shadow">
                        <Check size={13} />
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-paper px-3 py-2.5">
                    <div>
                      <p className="text-xs font-medium">{t.name}</p>
                      <p className="mt-0.5 text-[10px] text-stone">{t.description}</p>
                    </div>
                    <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: t.accent }} />
                  </div>
                </button>
              ))}
            </div>

            <p className="mt-4 flex items-start gap-1.5 rounded-xl bg-cream/70 px-3 py-2.5 text-[10px] leading-relaxed text-stone">
              <ShieldCheck size={13} className="mt-0.5 shrink-0 text-pine" />
              水印只影响平台内的展示效果与导出图片；服务器始终保留未加水印的原图与完整 EXIF。
            </p>
          </section>
        </div>

        {/* 实时预览 */}
        <aside className="lg:sticky lg:top-6">
          <div className="surface overflow-hidden">
            <div className="border-b border-line/70 px-4 py-3">
              <p className="text-xs font-medium">对外展示预览</p>
              <p className="mt-0.5 text-[10px] text-stone">其他旅行者看到的照片样式</p>
            </div>
            <div className="relative aspect-[4/5] overflow-hidden bg-mist">
              <SmartImage src={SAMPLE} alt="水印效果预览" seed="settings-preview" className="h-full w-full" eager />
              <Watermark
                template={template}
                enabled={enabled}
                username={user.username}
                displayName={displayName || user.displayName}
                city={homeCity || "在路上"}
                date={formatDate(new Date().toISOString())}
                exif={{ camera: "FUJIFILM X-T5", lens: "XF 23mm F1.4", iso: "200", aperture: "f/2.8", shutter: "1/500s" }}
              />
            </div>
            <div className="p-4">
              <p className="display text-lg font-medium">{displayName || user.displayName}</p>
              <p className="mt-0.5 text-[11px] text-stone">@{user.username} · {homeCity || "在路上"}</p>
              <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-stone/80">{bio || "还没有写简介。"}</p>
              <button type="button" onClick={() => navigate(`/u/${user.username}`)} className="btn-outline btn-sm mt-4 w-full">
                查看我的主页
              </button>
            </div>
          </div>
          <p className="mt-3 text-center text-[10px] text-stone">
            保存后，新发布的照片会立即使用该模版。
          </p>
        </aside>
      </div>
    </div>
  );
}
