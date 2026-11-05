import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Footprints, Loader2, Mail, Lock, UserRound, Sparkles } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { cn } from "@/lib/utils";

export function AuthPage() {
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
        toast("欢迎回来，继续出发吧");
      } else {
        await register({ email, password, username, displayName: displayName || username });
        toast("账号已创建，开始记录你的行迹");
      }
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  function fillDemo() {
    setMode("login");
    setEmail("traveler@trailog.app");
    setPassword("demo1234");
    setError("");
  }

  return (
    <div className="mx-auto grid w-full max-w-[935px] items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_400px] lg:py-16">
      {/* 视觉 */}
      <div className="relative hidden h-[560px] lg:block">
        <div className="absolute left-0 top-4 h-[470px] w-[330px] overflow-hidden rounded-lg border border-line">
          <SmartImage
            src="https://picsum.photos/seed/trailog-auth-xihu/650/820"
            alt="旅行照片"
            seed="auth-1"
            className="h-full w-full"
            eager
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
          <p className="absolute bottom-4 left-4 text-[11px] text-white/90">杭州 · 西湖</p>
        </div>

        <div className="absolute right-0 top-24 h-[280px] w-[210px] overflow-hidden rounded-lg border border-line">
          <SmartImage
            src="https://picsum.photos/seed/trailog-auth-mountain/600/760"
            alt="山野照片"
            seed="auth-2"
            className="h-full w-full"
            eager
          />
        </div>

        <div className="absolute bottom-2 right-4 w-[270px] rounded-lg border border-line bg-paper p-4">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-coral">
            <Sparkles size={11} /> AI 已为你排好
          </p>
          <p className="display mt-2 text-[18px] font-semibold leading-snug">
            杭州 · 三天两夜，湖山与茶。
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-stone">
            Day 1 西湖日落 · Day 2 龙井茶园 · Day 3 良渚博物院。共 9 站，预算 ¥2,400。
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
            <p className="display mt-3 text-[28px] font-semibold tracking-tight">行迹</p>
            <p className="mt-1 text-[12px] leading-relaxed text-stone">
              {mode === "login"
                ? "登录后收藏旅记、关注旅行者，并选择照片水印。"
                : "注册账号，解锁 AI 攻略、路线规划与影像分享。"}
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
                {m === "login" ? "登录" : "注册"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-5 space-y-3.5">
            {mode === "register" && (
              <>
                <div>
                  <label className="label" htmlFor="username">用户名</label>
                  <div className="relative">
                    <UserRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                    <input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                      placeholder="3–20 位字母、数字或下划线"
                      autoComplete="username"
                      className="field bg-paper pl-10"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="displayName">昵称</label>
                  <input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="展示在旅记上的名字（可选）"
                    maxLength={24}
                    className="field bg-paper"
                  />
                </div>
              </>
            )}

            <div>
              <label className="label" htmlFor="email">邮箱</label>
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
              <label className="label" htmlFor="password">密码</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "至少 6 位" : "输入密码"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  className="field bg-paper pl-10"
                  required
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-coral-soft px-3 py-2.5 text-[11px] leading-relaxed text-coral-dark">
                {error}
              </p>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-[13px]">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
              {busy ? "请稍候…" : mode === "login" ? "登录" : "创建账号"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-stone">或者</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <button
            type="button"
            onClick={fillDemo}
            className="w-full text-center text-[11px] leading-relaxed text-stone transition hover:text-ink"
          >
            没有账号？使用演示账号
            <span className="font-semibold text-coral"> traveler@trailog.app / demo1234</span>
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-paper py-3.5 text-center text-[12px] text-ink-soft">
          <Link to="/" className="font-semibold text-coral hover:opacity-70">
            先随便逛逛 →
          </Link>
        </div>
      </div>
    </div>
  );
}
