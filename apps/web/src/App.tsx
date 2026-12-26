import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { Compass } from "lucide-react";
import { useLocale } from "@/i18n/LocaleContext";
import { Layout } from "@/components/Layout";
import { SharePostProvider } from "@/components/SharePost";
import { FeedPage } from "@/pages/FeedPage";
import { ExplorePage } from "@/pages/ExplorePage";
import { POIPage } from "@/pages/POIPage";
import { PostDetailPage } from "@/pages/PostDetailPage";
import { CreatePage } from "@/pages/CreatePage";
import { GuideStudioPage } from "@/pages/GuideStudioPage";
import { GuideDetailPage } from "@/pages/GuideDetailPage";
import { RouteStudioPage } from "@/pages/RouteStudioPage";
import { RouteDetailPage } from "@/pages/RouteDetailPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { FootprintsPage } from "@/pages/FootprintsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { AuthPage } from "@/pages/AuthPage";
import { SearchPage } from "@/pages/SearchPage";
import { MessagesPage } from "@/pages/MessagesPage";
import { AssistantPage } from "@/pages/AssistantPage";
import { AssistantSharePage } from "@/pages/AssistantSharePage";

/**
 * 滚动位置恢复：
 * - 前进（PUSH/REPLACE）新页面时回到顶部；
 * - 后退（POP）时回到该条历史记录上次离开时的位置，
 *   例如从首页列表点进帖子详情再返回，列表仍停在之前滚动到的地方。
 */
function ScrollRestoration() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positions = useRef<Record<string, number>>({});
  // 当前真正激活的历史记录 key。导航提交时立刻更新（早于浏览器派发滚动事件），
  // 这样晚到的滚动事件——新页面的 scrollTo(0)、首页被 display:none 后高度塌陷
  // 导致的滚动钳制——就不会把已经离开的那一页的位置覆盖成 0。
  const activeKey = useRef(location.key);

  // 交给下面的历史记录位置表统一接管，避免浏览器自带的恢复逻辑互相覆盖。
  useEffect(() => {
    if (!("scrollRestoration" in window.history)) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  // 持续记录当前这条历史记录的滚动位置。不要在离开时才读，
  // 因为那时 新页面 已经渲染，window.scrollY 已经不是旧页面的值了。
  useEffect(() => {
    const key = location.key;
    const save = () => {
      // 只写当前激活的那一条；旧 key 的监听器可能还没被清理掉。
      if (activeKey.current !== key) return;
      positions.current[key] = window.scrollY;
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [location.key]);

  useLayoutEffect(() => {
    // 先切换 activeKey，再滚动：后续滚动事件不会写错 key。
    activeKey.current = location.key;
    const saved =
      navigationType === "POP" ? positions.current[location.key] : undefined;
    const target = saved ?? 0;
    window.scrollTo({ top: target, behavior: "instant" as ScrollBehavior });

    if (saved === undefined) return;
    // 首帧列表可能还没撑满（缓存/图片尚未渲染），下一帧再校准一次。
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - saved) > 1) {
          window.scrollTo({ top: saved, behavior: "instant" as ScrollBehavior });
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [location.key, navigationType]);

  return null;
}

export function App() {
  const { pathname } = useLocation();
  // 首页常驻挂载：从列表点进详情再返回时不再重新挂载 FeedPage，
  // 列表、滚动位置和已加载的图片都保持原样，不会闪加载动画。
  const [feedVisited, setFeedVisited] = useState(pathname === "/");
  const feedMounted = feedVisited || pathname === "/";
  // 首页被隐藏过之后再显示时，不再播放列表的入场动画。
  const [feedLeft, setFeedLeft] = useState(false);
  useEffect(() => {
    if (pathname === "/") {
      setFeedVisited(true);
      return;
    }
    if (feedVisited) setFeedLeft(true);
  }, [pathname, feedVisited]);

  // 元素只创建一次：路由变化让 App 重渲染时，复用同一个 element，
  // React 会直接跳过 FeedPage 子树，列表不会跟着重新渲染。
  const feed = useMemo(() => <FeedPage />, []);

  return (
    <SharePostProvider>
      <ScrollRestoration />
      <Layout>
        {feedMounted && (
          <div
            className={feedLeft ? "feed-static" : undefined}
            style={{ display: pathname === "/" ? undefined : "none" }}
          >
            {feed}
          </div>
        )}
        {pathname !== "/" && (
          <Routes>
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/messages/:conversationId" element={<MessagesPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/assistant/share/:token" element={<AssistantSharePage />} />
            <Route path="/assistant/:conversationId" element={<AssistantPage />} />
            <Route path="/pois/:id" element={<POIPage />} />
            <Route path="/posts/:id" element={<PostDetailPage />} />
            <Route path="/create" element={<CreatePage />} />
            <Route path="/ai" element={<GuideStudioPage />} />
            <Route path="/guides/:id" element={<GuideDetailPage />} />
            <Route path="/routes" element={<RouteStudioPage />} />
            <Route path="/routes/:id" element={<RouteDetailPage />} />
            <Route path="/u/:username" element={<ProfilePage />} />
            <Route path="/u/:username/footprints" element={<FootprintsPage />} />
            <Route path="/footprints" element={<FootprintsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        )}
      </Layout>
    </SharePostProvider>
  );
}

function NotFound() {
  const { t } = useLocale();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-5 py-28 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-mist text-ink-soft">
        <Compass size={28} />
      </span>
      <p className="display mt-6 text-5xl font-medium">404</p>
      <p className="display mt-2 text-xl">{t("shell.notFound.title")}</p>
      <p className="mt-2 text-xs text-stone">{t("shell.notFound.description")}</p>
      <Link to="/" className="btn-primary btn-sm mt-6">{t("shell.notFound.backHome")}</Link>
    </div>
  );
}
