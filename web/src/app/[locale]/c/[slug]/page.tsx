import { AlertTriangle, CalendarRange, ExternalLink, Globe, MapPin, Navigation, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";

import { Agenda, Avatar } from "@/components/conference/agenda";
import { CategoryChip, LiveBadge } from "@/components/conference/conference-card";
import { AddToCalendar, CopyLink, VenueMapLazy } from "@/components/conference/client-widgets";
import { Cover } from "@/components/conference/cover-art";
import { RegisterPanel } from "@/components/conference/register-panel";
import { graphql } from "@/graphql/generated";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatRange, formatTime, joinPlace, localized } from "@/lib/format";
import { query } from "@/lib/graphql/server";
import { alternates } from "@/lib/seo";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
const ConferencePageQuery = graphql(`
  query ConferencePage($slug: String!) {
    conference(slug: $slug) {
      id
      slug
      status
      title { en si ta }
      summary { en si ta }
      description { en si ta }
      category
      tags
      coverUrl
      venue { name address city location { latitude longitude } }
      onlineUrl
      timezone
      startsAt
      endsAt
      ended
      live
      capacity
      seatsLeft
      waitlistEnabled
      counters { waitlisted }
      organizer { name organization }
      days { date label { en si ta } }
      speakers { id name jobTitle organization photoUrl bio { en si ta } links }
      sessions {
        id
        day
        kind
        title { en si ta }
        description { en si ta }
        startsAt
        endsAt
        room
        track { name { en si ta } color }
        speakers { id name photoUrl }
      }
    }
  }
`);

const ConferenceMetaQuery = graphql(`
  query ConferenceMeta($slug: String!) {
    conference(slug: $slug) {
      title { en si ta }
      summary { en si ta }
    }
  }
`);

const load = cache((slug: string) => query(ConferencePageQuery, { slug }));

/**
 * Title and summary only, cached for a minute. With Cache Components, metadata built from an
 * uncached fetch is deferred and streams into the body, where search engines may miss it; cached,
 * it goes in the <head>. Seat counts on the page itself stay live.
 */
async function loadMeta(slug: string) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
  return query(ConferenceMetaQuery, { slug });
}

export async function generateMetadata({ params }: PageProps<"/[locale]/c/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const locale = (await getLocale()) as Locale;
  const { conference } = await loadMeta(slug);
  if (!conference) return {};
  const title = localized(conference.title, locale);
  const description = localized(conference.summary, locale) || title;
  return { title, description, alternates: alternates(locale, `/c/${slug}`), openGraph: { title, description, type: "website", siteName: "ConferenceHub" } };
}

export default function ConferencePage({ params }: PageProps<"/[locale]/c/[slug]">) {
  return (
    <Suspense fallback={<ConferenceSkeleton />}>
      <ConferenceView params={params} />
    </Suspense>
  );
}

async function ConferenceView({ params }: { params: PageProps<"/[locale]/c/[slug]">["params"] }) {
  const { slug } = await params;
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const { conference: c } = await load(slug);
  if (!c) notFound();

  const title = localized(c.title, locale);
  const cancelled = c.status === "CANCELLED";
  const ended = c.ended;
  const location = c.venue.location;
  const place = joinPlace([c.venue.name, c.venue.address, c.venue.city]);

  return (
    <article>
      <header className="border-b bg-band">
        <div className="mx-auto grid max-w-page grid-cols-[minmax(0,1fr)] items-center gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
        <div className="order-first h-44 overflow-hidden rounded-3xl border shadow-lg sm:h-60 lg:order-last lg:h-72">
          <Cover conference={c} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryChip category={c.category} className="bg-background/80" />
            {c.live && <LiveBadge />}
            {cancelled && <Badge tone="plain" className="bg-destructive px-3 font-bold text-white">{t("badge_cancelled")}</Badge>}
            {c.tags.map((tag) => (
              <span key={tag} className="rounded-full bg-background/70 px-2.5 py-0.5 text-xs font-medium">
                #{tag}
              </span>
            ))}
          </div>
          <h1 className={`mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl ${cancelled ? "line-through decoration-destructive/70" : ""}`}>
            {title}
          </h1>
          {c.summary && <p className="mt-3 text-muted-foreground">{localized(c.summary, locale)}</p>}
          <dl className="mt-5 grid gap-2.5 text-sm">
            <div className="flex items-center gap-2">
              <CalendarRange className="size-5 text-primary" aria-hidden />
              <dt className="sr-only">{t("field_date")}</dt>
              <dd className="font-semibold">
                {formatRange(c.startsAt, c.endsAt, locale, c.timezone)} · {formatTime(c.startsAt, locale, c.timezone)}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              {c.venue.city ? <MapPin className="size-5 text-primary" aria-hidden /> : <Globe className="size-5 text-primary" aria-hidden />}
              <dt className="sr-only">{t("venue")}</dt>
              <dd className="font-semibold">{place || t("online_event")}</dd>
            </div>
            {c.organizer && (
              <div className="flex items-center gap-2">
                <UserRound className="size-5 text-primary" aria-hidden />
                <dt className="sr-only">{t("organized_by")}</dt>
                <dd className="font-semibold">
                  {c.organizer.name}
                  {c.organizer.organization && <span className="font-normal text-muted-foreground"> · {c.organizer.organization}</span>}
                </dd>
              </div>
            )}
          </dl>
        </div>
        </div>
      </header>

      {cancelled && (
        <div role="status" className="border-b bg-destructive/10">
          <p className="mx-auto flex max-w-page items-center gap-2 px-4 py-3 font-semibold text-destructive sm:px-6">
            <AlertTriangle className="size-5" aria-hidden /> {t("conference_cancelled_banner")}
          </p>
        </div>
      )}

      <div className="mx-auto grid max-w-page gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-12">
          {c.description && (
            <section aria-labelledby="about">
              <h2 id="about" className="mb-4 text-2xl font-extrabold">
                {t("about_this_conference")}
              </h2>
              <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{localized(c.description, locale)}</p>
            </section>
          )}

          <section aria-labelledby="agenda" data-tour="cd-agenda">
            <h2 id="agenda" className="mb-4 text-2xl font-extrabold">
              {t("agenda")}
            </h2>
            <Agenda data={{ timezone: c.timezone, days: c.days, sessions: c.sessions }} />
          </section>

          {c.speakers.length > 0 && (
            <section aria-labelledby="speakers">
              <h2 id="speakers" className="mb-4 text-2xl font-extrabold">
                {t("speakers")}
              </h2>
              <Card className="grid gap-x-6 px-4 sm:grid-cols-2">
                {c.speakers.map((s) => (
                  <div key={s.id} id={`speaker-${s.id}`} className="flex scroll-mt-24 gap-3 py-3">
                    <Avatar name={s.name} photoUrl={s.photoUrl} size="size-12" />
                    <div className="min-w-0">
                      <h3 className="font-bold">{s.name}</h3>
                      <p className="text-sm text-muted-foreground">{[s.jobTitle, s.organization].filter(Boolean).join(" · ")}</p>
                      {s.bio && <p className="mt-1 text-sm">{localized(s.bio, locale)}</p>}
                      {s.links.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {s.links.map((link) => (
                            <li key={link}>
                              <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline">
                                <ExternalLink className="size-3" aria-hidden />
                                {new URL(link).hostname}
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          )}

          <section aria-labelledby="venue" data-tour="cd-map">
            <h2 id="venue" className="mb-4 text-2xl font-extrabold">
              {t("venue")}
            </h2>
            <Card className="overflow-hidden">
              {location ? <VenueMapLazy latitude={location.latitude} longitude={location.longitude} /> : null}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <p className="flex items-center gap-2 font-semibold">
                  <MapPin className="size-5 text-primary" aria-hidden />
                  {place || (c.onlineUrl ? t("online_event") : t("venue_tba"))}
                </p>
                {location && (
                  <a
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                    href={`https://www.openstreetmap.org/directions?to=${location.latitude},${location.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Navigation className="size-4" aria-hidden /> {t("directions")}
                  </a>
                )}
              </div>
              {!location && c.venue.city && <p className="border-t px-4 py-3 text-sm text-muted-foreground">{t("venue_no_map")}</p>}
            </Card>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="space-y-4 rounded-3xl border bg-card p-5 shadow-xl shadow-primary/5" data-tour="cd-register">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-primary">{t("register_to_attend")}</p>
              <p className="mt-1 text-lg font-bold">{formatDate(c.startsAt, locale, "long", c.timezone)}</p>
            </div>
            <RegisterPanel
              slug={c.slug}
              timezone={c.timezone}
              capacity={c.capacity}
              seatsLeft={c.seatsLeft}
              waitlisted={c.counters.waitlisted}
              waitlistEnabled={c.waitlistEnabled}
              closedReason={cancelled ? t("conference_cancelled_banner") : ended ? t("conference_ended") : null}
            />
            <div className="grid gap-2 border-t pt-4" data-tour="cd-calendar">
              <AddToCalendar
                slug={c.slug}
                title={title}
                details={localized(c.summary, locale)}
                location={place}
                startsAt={c.startsAt}
                endsAt={c.endsAt}
              />
              <CopyLink />
            </div>
          </div>
        </aside>
      </div>
    </article>
  );
}

function ConferenceSkeleton() {
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-28 sm:px-6">
      <div className="h-6 w-32 animate-pulse rounded-full bg-muted" />
      <div className="h-12 w-2/3 animate-pulse rounded-xl bg-muted" />
      <div className="h-5 w-1/2 animate-pulse rounded bg-muted" />
      <div className="grid gap-10 pt-10 lg:grid-cols-[1fr_380px]">
        <div className="h-96 animate-pulse rounded-2xl bg-muted" />
        <div className="h-96 animate-pulse rounded-3xl bg-muted" />
      </div>
    </div>
  );
}
