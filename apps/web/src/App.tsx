import { useEffect } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { Compass } from "lucide-react";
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
import { SettingsPage } from "@/pages/SettingsPage";
import { AuthPage } from "@/pages/AuthPage";
import { SearchPage } from "@/pages/SearchPage";
import { MessagesPage } from "@/pages/MessagesPage";
import { AssistantPage } from "@/pages/AssistantPage";
import { AssistantSharePage } from "@/pages/AssistantSharePage";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <SharePostProvider>
      <ScrollToTop />
      <Layout>
        <Routes>
          <Route path="/" element={<FeedPage />} />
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
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </SharePostProvider>
  );
}

function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-5 py-28 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-coral-soft text-coral">
        <Compass size={28} />
      </span>
      <p className="display mt-6 text-5xl font-medium">404</p>
      <p className="display mt-2 text-xl">这条路，还没有被走到。</p>
      <p className="mt-2 text-xs text-stone">换一条路，或者回到首页重新出发。</p>
      <Link to="/" className="btn-primary btn-sm mt-6">回到首页</Link>
    </div>
  );
}
