import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Camera, Clock, MapPin, Sparkles, Star, Ticket, Trees } from "lucide-react";
import { CITY_OPTIONS_EN } from "@photrail/shared";
import { MapView } from "@/components/MapView";
import { PostCard } from "@/components/PostCard";
import { SmartImage } from "@/components/SmartImage";
import { useLocale, type Locale } from "@/i18n/LocaleContext";
import * as api from "@/api";

function localizeCity(locale: Locale, name: string): string {
  return locale === "en" ? CITY_OPTIONS_EN[name] ?? name : name;
}

export function POIPage() {
  const { id = "" } = useParams();
  const { locale, t } = useLocale();
  const poiQuery = useQuery({ queryKey: ["poi", id], queryFn: () => api.fetchPOI(id), enabled: Boolean(id) });
  const posts = useQuery({
    queryKey: ["poi-posts", id],
    queryFn: () => api.fetchPosts({ poiId: id, limit: 12 }),
    enabled: Boolean(id),
  });

  if (poiQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-[935px] px-4 py-8">
        <div className="skeleton h-[420px] rounded-lg" />
      </div>
    );
  }

  if (poiQuery.isError || !poiQuery.data) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-3xl">{t("feed.poi.notFound")}</p>
        <p className="mt-2 text-sm text-stone">{t("feed.poi.notFoundDesc")}</p>
        <Link to="/explore" className="btn-primary btn-sm mt-6">
          {t("feed.poi.backExplore")}
        </Link>
      </div>
    );
  }

  const poi = poiQuery.data.poi;
  const related = posts.data?.items ?? [];
  const cityLabel = localizeCity(locale, poi.city);

  return (
    <div>
      <div className="mx-auto w-full max-w-[935px] px-4 pb-14 pt-4 sm:px-6 sm:pt-6">
        <button type="button" onClick={() => history.back()} className="btn-ghost btn-sm -ml-2">
          <ArrowLeft size={14} />
          {t("feed.action.back")}
        </button>

        <div className="relative mt-4 overflow-hidden rounded-lg border border-line">
          <SmartImage
            src={poi.coverUrl}
            alt={poi.name}
            seed={poi.id}
            className="aspect-[16/9] max-h-[480px] w-full sm:aspect-[21/9]"
            eager
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/5" />
          <div className="absolute inset-x-5 bottom-5 flex flex-wrap items-end justify-between gap-4 text-white sm:inset-x-8 sm:bottom-7">
            <div>
              <p className="flex items-center gap-1.5 text-[11px] tracking-[0.02em] text-white/75">
                <MapPin size={12} />
                {cityLabel} · {poi.district} · {poi.category}
              </p>
              <h1 className="display mt-2 text-3xl font-medium sm:text-4xl">{poi.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/85">
                <span className="flex items-center gap-1 text-[#f4d28c]">
                  <Star size={13} fill="currentColor" />
                  {poi.rating.toFixed(1)}
                </span>
                <span className="flex items-center gap-1">
                  <Ticket size={13} /> {poi.ticketPrice}
                </span>
                <span className="flex items-center gap-1">
                  <Clock size={13} /> {poi.openingHours}
                </span>
                <span className="flex items-center gap-1">
                  <Trees size={13} /> {t("feed.poi.bestSeason", { season: poi.bestSeason })}
                </span>
              </div>
            </div>
            <Link to={`/create?poiId=${poi.id}`} className="btn bg-paper text-ink hover:bg-ink hover:text-paper">
              <Camera size={15} />
              {t("feed.poi.postHere")}
            </Link>
          </div>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
          <div>
            <p className="kicker">{t("feed.poi.locationInfo")}</p>
            <h2 className="display mt-2 text-2xl font-medium">{t("feed.poi.about")}</h2>
            <p className="mt-4 max-w-2xl text-[15px] leading-[1.9] text-ink-soft/90">{poi.description}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {poi.tags.map((tag) => (
                <Link key={tag} to={`/search?q=${encodeURIComponent(tag)}`} className="tag hover:bg-mist hover:text-ink-soft">
                  #{tag}
                </Link>
              ))}
            </div>

            <div className="mt-10 flex items-end justify-between">
              <div>
                <p className="kicker">{t("feed.poi.lens")}</p>
                <h2 className="display mt-2 text-2xl font-medium">{t("feed.poi.takenHere")}</h2>
              </div>
              <span className="text-[11px] text-stone">
                {t("feed.postCountUnit", { count: related.length })}
              </span>
            </div>

            {posts.isLoading ? (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="skeleton aspect-[4/5] rounded-lg" />
                ))}
              </div>
            ) : related.length > 0 ? (
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {related.map((post, i) => (
                  <PostCard key={post.id} post={post} index={i} />
                ))}
              </div>
            ) : (
              <div className="surface mt-5 px-6 py-12 text-center">
                <p className="display text-lg">{t("feed.poi.empty")}</p>
                <Link to={`/create?poiId=${poi.id}`} className="btn-coral btn-sm mt-3">
                  {t("feed.poi.firstPhoto")}
                </Link>
              </div>
            )}
          </div>

          <aside className="space-y-4">
            <MapView
              points={[{ lng: poi.lng, lat: poi.lat, label: poi.name }]}
              className="h-[260px] w-full"
              zoom={14}
            />
            <div className="surface p-5">
              <p className="kicker">{t("feed.poi.aiItinerary")}</p>
              <p className="display mt-2 text-lg leading-snug">
                {t("feed.poi.addToTrip", { poi: poi.name, city: cityLabel })}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-stone">
                {t("feed.poi.aiNote")}
              </p>
              <Link to={`/ai?city=${encodeURIComponent(poi.city)}`} className="btn-primary btn-sm mt-4 w-full">
                <Sparkles size={13} />
                {t("feed.poi.generateCityGuide", { city: cityLabel })}
              </Link>
              <Link to={`/routes?city=${encodeURIComponent(poi.city)}`} className="btn-outline btn-sm mt-2 w-full">
                {t("feed.poi.planRoute")}
              </Link>
            </div>
            <div className="surface p-5 text-xs leading-relaxed text-stone">
              <p className="mb-2 font-medium text-ink">{t("feed.poi.coordinates")}</p>
              <p className="font-mono">{poi.lat.toFixed(5)}, {poi.lng.toFixed(5)}</p>
              <p className="mt-3">{t("feed.poi.gpsNote")}</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
