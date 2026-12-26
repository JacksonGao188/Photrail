import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bot,
  ChevronDown,
  Compass,
  Footprints,
  Home,
  LogIn,
  Map as MapIcon,
  PlusSquare,
  Route as RouteIcon,
  Search,
  Send,
  Settings,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { AssistantCompletions } from "@/components/AssistantCompletions";
import { Avatar } from "@/components/Avatar";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { useUnreadCount } from "@/lib/chatHooks";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  labelKey: MessageKey;
  icon: typeof Home;
  end?: boolean;
}

// AI 攻略 / 助手 / 路线收进桌面侧栏的「AI」子菜单；发布放在子菜单之后，保持原有顺序。
const NAV_TOP: NavItem[] = [
  { to: "/", labelKey: "nav.home", icon: Home, end: true },
  { to: "/explore", labelKey: "nav.explore", icon: Compass },
  { to: "/search", labelKey: "nav.search", icon: Search },
  { to: "/messages", labelKey: "nav.messages", icon: Send },
];

const AI_NAV: NavItem[] = [
  { to: "/ai", labelKey: "nav.aiGuide", icon: MapIcon },
  { to: "/assistant", labelKey: "nav.aiAssistant", icon: Bot },
  { to: "/routes", labelKey: "nav.aiRoute", icon: RouteIcon },
];

const NAV_BOTTOM: NavItem[] = [{ to: "/create", labelKey: "nav.create", icon: PlusSquare }];

const MOBILE_NAV: NavItem[] = [
  { to: "/", labelKey: "nav.home", icon: Home, end: true },
  { to: "/explore", labelKey: "nav.explore", icon: Compass },
  { to: "/messages", labelKey: "nav.messages", icon: Send },
  { to: "/create", labelKey: "nav.create", icon: PlusSquare },
];

/** 当前是否位于 AI 分组下的任一页面（含 /assistant/:id、/routes/:id 等子路由）。 */
function isAiRoute(pathname: string) {
  return ["/ai", "/assistant", "/routes"].some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
}

function Wordmark({ compact = false }: { compact?: boolean }) {
  const { t } = useLocale();
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-paper">
        <Footprints size={16} strokeWidth={1.5} />
      </span>
      {!compact && <span className="display text-[21px] font-medium">{t("brand.wordmark")}</span>}
    </span>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const unread = useUnreadCount();
  const aiActive = isAiRoute(pathname);
  const [aiOpen, setAiOpen] = useState(true);
  const [mobileAiOpen, setMobileAiOpen] = useState(false);

  // 进入任一 AI 页面时自动展开子菜单，避免当前页藏在折叠项里。
  useEffect(() => {
    if (aiActive) setAiOpen(true);
  }, [aiActive]);

  // 路由变化时收起移动端 AI 弹层。
  useEffect(() => {
    setMobileAiOpen(false);
  }, [pathname]);

  // 移动端 AI 弹层：Esc 关闭 + 锁定背景滚动。
  useEffect(() => {
    if (!mobileAiOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileAiOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileAiOpen]);

  const sidebarItemClass = (isActive: boolean) =>
    cn(
      "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
      isActive
        ? "bg-mist font-medium text-ink"
        : "text-ink-soft hover:bg-cream hover:text-ink",
    );

  const renderSidebarItem = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={({ isActive }) => sidebarItemClass(isActive)}
      >
        {({ isActive }) => (
          <>
            <Icon size={18} strokeWidth={1.5} />
            <span>{t(item.labelKey)}</span>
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
  };

  const mobileProfile = user
    ? { to: `/u/${user.username}`, labelKey: "nav.mine" as MessageKey, icon: UserRound, end: false }
    : { to: "/auth", labelKey: "nav.login" as MessageKey, icon: LogIn, end: false };

  const renderMobileItem = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={({ isActive }) =>
          cn(
            "flex flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-150",
            isActive ? "font-medium text-ink" : "text-stone hover:text-ink",
          )
        }
      >
        {() => (
          <>
            <span className="relative">
              <Icon size={20} strokeWidth={1.5} />
              {item.to === "/messages" && unread > 0 && (
                <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-like ring-2 ring-paper" />
              )}
            </span>
            {t(item.labelKey)}
          </>
        )}
      </NavLink>
    );
  };

  const hideFooter =
    pathname === "/auth" ||
    pathname === "/create" ||
    pathname.startsWith("/messages") ||
    pathname.startsWith("/assistant");

  return (
    <div className="min-h-screen bg-cream">
      {/* -------------------------- 桌面端左侧导航（Instagram Web 布局） -------------------------- */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[244px] flex-col border-r border-line bg-paper px-3 py-6 lg:flex">
        <Link to="/" className="mb-8 px-3">
          <Wordmark />
        </Link>

        <nav className="flex flex-col gap-0.5">
          {NAV_TOP.map(renderSidebarItem)}

          {/* AI 子菜单：父级 + 左侧连接线 + 缩进子项，展开时箭头朝上 */}
          <div>
            <button
              type="button"
              onClick={() => setAiOpen((open) => !open)}
              aria-expanded={aiOpen}
              aria-controls={aiOpen ? "desktop-ai-submenu" : undefined}
              className={cn(
                "flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
                aiActive
                  ? "font-medium text-ink"
                  : "text-ink-soft hover:bg-cream hover:text-ink",
                aiOpen && !aiActive && "text-ink",
              )}
            >
              <Sparkles size={18} strokeWidth={1.5} />
              <span>AI</span>
              <ChevronDown
                size={16}
                strokeWidth={1.5}
                className={cn(
                  "ml-auto transition-transform duration-150",
                  aiOpen && "rotate-180",
                )}
              />
            </button>

            {aiOpen && (
              <div id="desktop-ai-submenu" className="relative mt-0.5 flex flex-col gap-0.5 pl-8">
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-[21px] top-1 h-[calc(100%-24px)] w-3 rounded-bl-[10px] border-b border-l border-line"
                />
                {AI_NAV.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) => sidebarItemClass(isActive)}
                    >
                      {({ isActive }) => (
                        <>
                          <Icon size={16} strokeWidth={1.5} />
                          <span>{t(item.labelKey)}</span>
                          {isActive && (
                            <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral" />
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>

          {NAV_BOTTOM.map(renderSidebarItem)}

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
                <span>{t("nav.footprints")}</span>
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
                <span>{t("nav.profile")}</span>
                {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral" />}
              </>
            )}
          </NavLink>
        </nav>

        <div className="mt-auto flex flex-col gap-0.5">
          {user ? (
            <div className="relative mt-3 rounded-lg transition-colors duration-150 hover:bg-cream">
              <Link
                to={`/u/${user.username}`}
                className="flex items-center gap-3 rounded-lg px-3 py-2 pr-10"
              >
                <Avatar name={user.displayName} src={user.avatarUrl} size="sm" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[13px] font-medium">{user.displayName}</span>
                  <span className="block truncate text-xs text-stone">@{user.username}</span>
                </span>
              </Link>
              <NavLink
                to="/settings"
                aria-label={t("nav.settingsAria")}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-mist hover:text-ink"
              >
                <Settings size={16} strokeWidth={1.5} />
              </NavLink>
            </div>
          ) : (
            <Link to="/auth" className="btn-primary btn-sm mt-2">
              <LogIn size={14} strokeWidth={1.5} />
              {t("nav.loginOrRegister")}
            </Link>
          )}

          <p className="px-3 pt-4 text-[11px] leading-relaxed text-stone">
            {t("footer.links")}
            <br />© 2026 Photrail
          </p>
        </div>
      </aside>

      {/* -------------------------- 移动端顶部栏 -------------------------- */}
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur lg:hidden">
        <Link to="/" aria-label={t("nav.homeAria")}>
          <Wordmark />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => navigate("/search")}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-cream"
            aria-label={t("nav.search")}
          >
            <Search size={18} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      <div className="lg:pl-[244px]">
        <main className="min-h-[calc(100vh-3.5rem)] pb-20 lg:min-h-screen lg:pb-0">{children}</main>

        {!hideFooter && (
          <footer className="border-t border-line px-5 py-8">
            <div className="mx-auto flex w-full max-w-[975px] flex-col gap-3 text-[11px] text-stone sm:flex-row sm:items-center sm:justify-between">
              <span>{t("footer.tagline")}</span>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <Link to="/ai" className="hover:text-ink">{t("nav.aiGuide")}</Link>
                <Link to="/routes" className="hover:text-ink">{t("nav.aiRoute")}</Link>
                <Link to="/explore" className="hover:text-ink">{t("footer.destinations")}</Link>
                <span>React · Go · PostgreSQL · Redis</span>
              </div>
            </div>
          </footer>
        )}
      </div>

      {/* -------------------------- 移动端底部导航 -------------------------- */}
      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="mx-auto grid h-16 max-w-md grid-cols-6">
          {MOBILE_NAV.map(renderMobileItem)}

          <button
            type="button"
            onClick={() => setMobileAiOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={mobileAiOpen}
            className={cn(
              "flex flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-150",
              aiActive || mobileAiOpen ? "font-medium text-ink" : "text-stone hover:text-ink",
            )}
          >
            <Sparkles size={20} strokeWidth={1.5} />
            AI
          </button>

          {renderMobileItem(mobileProfile)}
        </div>
      </nav>

      {/* 移动端 AI 菜单：底部弹层，收纳攻略 / 助手 / 路线 */}
      {mobileAiOpen && (
        <div
          className="fixed inset-0 z-[60] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t("layout.aiMenuAria")}
        >
          <button
            type="button"
            aria-label={t("layout.closeAiMenu")}
            onClick={() => setMobileAiOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-ink/40 backdrop-blur-sm"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-paper px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 shadow-lift">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-line" />
            <div className="flex items-center justify-between px-1 pb-2">
              <span className="flex items-center gap-2 text-sm font-medium text-ink">
                <Sparkles size={16} strokeWidth={1.5} />
                AI
              </span>
              <button
                type="button"
                onClick={() => setMobileAiOpen(false)}
                aria-label={t("layout.close")}
                className="flex h-8 w-8 items-center justify-center rounded-full text-stone transition-colors duration-150 hover:bg-cream hover:text-ink"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
            <div className="flex flex-col gap-1">
              {AI_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileAiOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex h-12 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150",
                        isActive
                          ? "bg-mist font-medium text-ink"
                          : "text-ink-soft hover:bg-cream hover:text-ink",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={18} strokeWidth={1.5} />
                        <span>{t(item.labelKey)}</span>
                        {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral" />}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* AI 长任务完成提醒：用户不在对应对话时从右下角弹出 */}
      <AssistantCompletions />
    </div>
  );
}
