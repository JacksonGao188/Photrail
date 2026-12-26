import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Footprints, Loader2, Mail, Lock, UserRound, Sparkles } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";

export function AuthPage() {
  const { t } = useLocale();
  const { user, loading, login, register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";
  const [mode, setMode] = useState<"login" | "register">(params.get("mode") === "register" ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!loading && user) return <Navigate to={next} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") {
        await login({ email, password });
        toast(t("profile.auth.welcome"));
      } else {
        await register({ email, password, username, displayName: displayName || username });
        toast(t("profile.auth.registered"));
      }
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("profile.auth.failed"));
    } finally {
      setBusy(false);
    }
  }

  function fillDemo() {
    setMode("login");
    setEmail("traveler@photrail.app");
    setPassword("demo1234");
    setError("");
  }

  return (
    <div className="mx-auto grid w-full max-w-[935px] items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_400px] lg:py-16">
      {/* 视觉 */}
      <div className="relative hidden h-[560px] lg:block">
        <div className="absolute left-0 top-4 h-[470px] w-[330px] overflow-hidden rounded-lg border border-line">
          <SmartImage
            src="https://picsum.photos/seed/photrail-auth-xihu/650/820"
            alt={t("profile.auth.photoAlt")}
            seed="auth-1"
            className="h-full w-full"
            eager
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
          <p className="absolute bottom-4 left-4 text-[11px] text-white/90">
            {t("profile.auth.photoCaption")}
          </p>
        </div>

        <div className="absolute right-0 top-24 h-[280px] w-[210px] overflow-hidden rounded-lg border border-line">
          <SmartImage
            src="https://picsum.photos/seed/photrail-auth-mountain/600/760"
            alt={t("profile.auth.mountainAlt")}
            seed="auth-2"
            className="h-full w-full"
            eager
          />
        </div>

        <div className="absolute bottom-2 right-4 w-[270px] rounded-lg border border-line bg-paper p-4">
          <p className="flex items-center gap-1.5 text-[10px] font-medium tracking-[0.02em] text-ink-soft">
            <Sparkles size={11} /> {t("profile.auth.aiReady")}
          </p>
          <p className="display mt-2 text-[18px] font-medium leading-snug">
            {t("profile.auth.aiTitle")}
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-stone">
            {t("profile.auth.aiDesc")}
          </p>
        </div>
      </div>

      {/* 表单 */}
      <div className="mx-auto w-full max-w-[400px]">
        <div className="rounded-lg border border-line bg-paper px-6 py-8 sm:px-8">
          <div className="flex flex-col items-center text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-ink text-paper">
              <Footprints size={27} strokeWidth={1.8} />
            </span>
            <p className="display mt-3 text-[28px] font-medium tracking-tight">{t("brand.wordmark")}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-stone">
              {mode === "login"
                ? t("profile.auth.loginTagline")
                : t("profile.auth.registerTagline")}
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 rounded-lg bg-mist p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError("");
                }}
                className={cn(
                  "rounded-md py-1.5 text-[12px] font-semibold transition",
                  mode === m ? "bg-paper text-ink shadow-sm" : "text-stone hover:text-ink-soft",
                )}
              >
                {m === "login" ? t("profile.auth.login") : t("profile.auth.registerTab")}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-5 space-y-3.5">
            {mode === "register" && (
              <>
                <div>
                  <label className="label" htmlFor="username">{t("profile.auth.username")}</label>
                  <div className="relative">
                    <UserRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                    <input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                      placeholder={t("profile.auth.usernamePlaceholder")}
                      autoComplete="username"
                      className="field bg-paper pl-10"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="displayName">{t("profile.auth.displayName")}</label>
                  <input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t("profile.auth.displayNamePlaceholder")}
                    maxLength={24}
                    className="field bg-paper"
                  />
                </div>
              </>
            )}

            <div>
              <label className="label" htmlFor="email">{t("profile.auth.email")}</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="field bg-paper pl-10"
                  required
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="password">{t("profile.auth.password")}</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "register"
                      ? t("profile.auth.passwordPlaceholderRegister")
                      : t("profile.auth.passwordPlaceholderLogin")
                  }
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  className="field bg-paper pl-10"
                  required
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-mist px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">
                {error}
              </p>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-[13px]">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
              {busy
                ? t("profile.auth.submitting")
                : mode === "login"
                  ? t("profile.auth.login")
                  : t("profile.auth.submitRegister")}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[10px] tracking-[0.04em] text-stone">{t("profile.auth.or")}</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <button
            type="button"
            onClick={fillDemo}
            className="w-full text-center text-[11px] leading-relaxed text-stone transition hover:text-ink"
          >
            {t("profile.auth.demo")}
            <span className="font-semibold text-ink-soft"> traveler@photrail.app / demo1234</span>
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-paper py-3.5 text-center text-[12px] text-ink-soft">
          <Link to="/" className="font-semibold text-ink-soft hover:opacity-70">
            {t("profile.auth.browse")}
          </Link>
        </div>
      </div>
    </div>
  );
}
