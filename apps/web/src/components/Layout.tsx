import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import {
  Bot,
  Compass,
  Footprints,
  Flower2,
  Home,
  LogIn,
  Map as MapIcon,
  Moon,
  PlusSquare,
  Route as RouteIcon,
  Search,
  Send,
  Settings,
  Sun,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { AssistantCompletions } from "@/components/AssistantCompletions";
import { Avatar } from "@/components/Avatar";
import { useUnreadCount } from "@/lib/chatHooks";
import { cn } from "@/lib/utils";
import { useTheme } from "@/theme/ThemeContext";

const NAV = [
  { to: "/", label: "首页", icon: Home, end: true },
  { to: "/explore", label: "发现", icon: Compass },
  { to: "/search", label: "搜索", icon: Search },
  { to: "/messages", label: "消息", icon: Send },
  { to: "/ai", label: "AI 攻略", icon: MapIcon },
  { to: "/assistant", label: "AI 助手", icon: Bot },
  { to: "/routes", label: "AI 路线", icon: RouteIcon },
  { to: "/create", label: "发布", icon: PlusSquare },
];

const MOBILE_NAV = [
  { to: "/", label: "首页", icon: Home, end: true },
  { to: "/explore", label: "发现", icon: Compass },
  { to: "/messages", label: "消息", icon: Send },
  { to: "/create", label: "发布", icon: PlusSquare },
  { to: "/ai", label: "攻略", icon: MapIcon },
  { to: "/assistant", label: "助手", icon: Bot },
];

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-paper">
        <Footprints size={16} strokeWidth={1.5} />
      </span>
      {!compact && <span className="display text-[21px] font-medium">行迹</span>}
    </span>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { theme, toggle, themeLabel } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const unread = useUnreadCount();

  const hideFooter =
    pathname === "/auth" ||
    pathname === "/create" ||
    pathname.startsWith("/messages") ||
    pathname.startsWith("/assistant");
  // 图标表示「点一下会切到哪个主题」：暗夜 → 太阳，粉色 → 月亮，浅色 → 花瓣
  const ThemeIcon = theme === "dark" ? Sun : theme === "pink" ? Moon : Flower2;

  return (
    <div className="min-h-screen bg-cream">
      {/* -------------------------- 桌面端左侧导航（Instagram Web 布局） -------------------------- */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[244px] flex-col border-r border-line bg-paper px-3 py-6 lg:flex">
        <Link to="/" className="mb-8 px-3">
          <Wordmark />
        </Link>

        <nav className="flex flex-col gap-0.5">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
                    isActive
                      ? "bg-mist font-medium text-ink"
                      : "text-ink-soft hover:bg-cream hover:text-ink",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={18} strokeWidth={1.5} />
                    <span>{item.label}</span>
                    {item.to === "/messages" && unread > 0 && (
                      <span className="ml-auto min-w-4 rounded-full bg-ink px-1.5 text-center text-[11px] font-medium tabular-nums text-paper">
                        {unread > 9 ? "9+" : unread}
                      </span>
                    )}
                    {isActive && item.to !== "/messages" && (
                      <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}

          <NavLink
            to="/footprints"
            className={({ isActive }) =>
              cn(
                "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
                isActive
                  ? "bg-mist font-medium text-ink"
                  : "text-ink-soft hover:bg-cream hover:text-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                <Footprints size={18} strokeWidth={1.5} />
                <span>我的足迹</span>
                {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral" />}
              </>
            )}
          </NavLink>

          <NavLink
            to={user ? `/u/${user.username}` : "/auth"}
            className={({ isActive }) =>
              cn(
                "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
                isActive
                  ? "bg-mist font-medium text-ink"
                  : "text-ink-soft hover:bg-cream hover:text-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                <UserRound size={18} strokeWidth={1.5} />
                <span>我的主页</span>
                {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral" />}
              </>
            )}
          </NavLink>
        </nav>

        <div className="mt-auto flex flex-col gap-0.5">
          <button
            type="button"
            onClick={toggle}
            className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-ink-soft transition-colors duration-150 hover:bg-cream hover:text-ink"
          >
            <ThemeIcon size={18} strokeWidth={1.5} />
            <span>{themeLabel}</span>
          </button>

          {user && (
            <Link
              to="/settings"
              className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-ink-soft transition-colors duration-150 hover:bg-cream hover:text-ink"
            >
              <Settings size={18} strokeWidth={1.5} />
              <span>设置</span>
            </Link>
          )}

          {user ? (
            <Link
              to={`/u/${user.username}`}
              className="mt-3 flex items-center gap-3 rounded-lg px-3 py-2 transition hover:bg-cream"
            >
              <Avatar name={user.displayName} src={user.avatarUrl} size="sm" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[13px] font-medium">{user.displayName}</span>
                <span className="block truncate text-xs text-stone">@{user.username}</span>
              </span>
            </Link>
          ) : (
            <Link to="/auth" className="btn-primary btn-sm mt-2">
              <LogIn size={14} strokeWidth={1.5} />
              登录 / 注册
            </Link>
          )}

          <p className="px-3 pt-4 text-[11px] leading-relaxed text-stone">
            关于 · 帮助 · 隐私 · 条款
            <br />© 2026 Trailog
          </p>
        </div>
      </aside>

      {/* -------------------------- 移动端顶部栏 -------------------------- */}
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur lg:hidden">
        <Link to="/" aria-label="行迹首页">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => navigate("/search")}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-cream"
            aria-label="搜索"
          >
            <Search size={18} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={toggle}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-cream"
            aria-label={`切换到${themeLabel}`}
          >
            <ThemeIcon size={18} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      <div className="lg:pl-[244px]">
        <main className="min-h-[calc(100vh-3.5rem)] pb-20 lg:min-h-screen lg:pb-0">{children}</main>

        {!hideFooter && (
          <footer className="border-t border-line px-5 py-8">
            <div className="mx-auto flex w-full max-w-[975px] flex-col gap-3 text-[11px] text-stone sm:flex-row sm:items-center sm:justify-between">
              <span>行迹 Trailog · AI 旅行攻略 × 路线规划 × 影像社交</span>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <Link to="/ai" className="hover:text-ink">AI 攻略</Link>
                <Link to="/routes" className="hover:text-ink">AI 路线</Link>
                <Link to="/explore" className="hover:text-ink">目的地</Link>
                <span>React · Go · PostgreSQL · Redis</span>
              </div>
            </div>
          </footer>
        )}
      </div>

      {/* -------------------------- 移动端底部导航 -------------------------- */}
      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="mx-auto grid h-16 max-w-md grid-cols-7">
          {[
            ...MOBILE_NAV,
            user
              ? { to: `/u/${user.username}`, label: "我的", icon: UserRound }
              : { to: "/auth", label: "登录", icon: LogIn },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={"end" in item ? Boolean(item.end) : false}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-150",
                    isActive ? "font-medium text-ink" : "text-stone hover:text-ink",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="relative">
                      <Icon size={20} strokeWidth={1.5} />
                      {item.to === "/messages" && unread > 0 && (
                        <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-like ring-2 ring-paper" />
                      )}
                    </span>
                    {item.label}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* AI 长任务完成提醒：用户不在对应对话时从右下角弹出 */}
      <AssistantCompletions />
    </div>
  );
}
