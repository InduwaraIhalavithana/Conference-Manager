import { ArrowRight, CalendarPlus, CalendarRange, MapPin, Search } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, cache } from "react";

import { ConferenceCard, ConferenceRow } from "@/components/conference/conference-card";
import { Countdown } from "@/components/conference/countdown";
import { Cover } from "@/components/conference/cover-art";
import { CountUp } from "@/components/site/count-up";
import { Section } from "@/components/site/section";
import { Button } from "@/components/ui/button";
import { graphql } from "@/graphql/generated";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CATEGORIES, CATEGORY_ORDER } from "@/lib/categories";
import { formatDate, formatNumber, localized } from "@/lib/format";
import { query } from "@/lib/graphql/server";
import { alternates } from "@/lib/seo";

import { Card } from "@/components/ui/card";
const HomeData = graphql(`
  query HomeData {
    platformStats {
      upcomingConferences
      heldConferences
      registeredAttendees
      checkedIn
      speakers
      organizers
    }
    upcomingCategories { category count }
    upcomingCities(first: 10) { city count }
    happeningNow(first: 8) { ...ConferenceCardFields }
    conferences(first: 20) {
      edges { node { ...ConferenceCardFields } }
    }
  }
`);

// One request for the whole page, shared by every section below (React's per-request memoization).
const homeData = cache(() => query(HomeData));

/** Not started yet: a running conference is shown under "Happening now", not as "next up". */
const notStarted = cache(async () => (await homeData()).conferences.edges.map((e) => e.node).filter((c) => !c.live));

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations();
  return {
    // The tab reads like the headline, after the site name.
    title: { absolute: `ConferenceHub · ${t("home_title")}` },
    alternates: alternates(locale, "/"),
  };
}

export default async function HomePage() {
  const t = await getTranslations();
  const locale = await getLocale();
  return (
    <>
      <section className="border-b bg-hero">
        <div className="mx-auto grid max-w-page grid-cols-[minmax(0,1fr)] items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
          <div className="animate-lift space-y-5">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">{t("home_title")}</h1>
            <p className="max-w-xl text-muted-foreground">{t("home_subtitle")}</p>
            <Card as="form" action={`/${locale}/conferences`} method="get" role="search" data-tour="hm-search" className="flex max-w-xl gap-2 p-2 shadow-sm focus-within:ring-4 focus-within:ring-ring/50">
              <label htmlFor="home-search" className="sr-only">
                {t("search")}
              </label>
              <div className="flex min-w-0 flex-1 items-center gap-2 px-2">
                <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <input
                  id="home-search"
                  name="q"
                  type="search"
                  placeholder={t("search_placeholder")}
                  className="h-11 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
                />
              </div>
              <Button type="submit" size="lg" className="h-11 rounded-xl px-5">
                {t("search")}
              </Button>
            </Card>
            <Suspense fallback={<div className="h-20 animate-pulse rounded-2xl bg-muted" />}>
              <Topics />
            </Suspense>
          </div>
          <Suspense fallback={<div className="h-80 animate-pulse rounded-3xl border bg-card" />}>
            <NextUp />
          </Suspense>
        </div>
        <Suspense fallback={<div className="h-20 border-t" />}>
          <Stats />
        </Suspense>
      </section>

      <Suspense fallback={null}>
        <HappeningNow />
      </Suspense>

      <Section className="py-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-extrabold tracking-tight">{t("home_upcoming_title")}</h2>
              <Button asChild variant="ghost">
                <Link href="/conferences">
                  {t("browse_conferences")} <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
            </div>
            <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" />}>
              <Upcoming />
            </Suspense>
          </div>
          <div data-tour="hm-cities">
            <h2 className="mb-4 flex min-h-9 items-center text-2xl font-extrabold tracking-tight">{t("home_cities_title")}</h2>
            <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted" />}>
              <Cities />
            </Suspense>
          </div>
        </div>
      </Section>

      <OrganizerBand />
    </>
  );
}

/** Only there while something is running: the first thing a visitor should know. */
async function HappeningNow() {
  const t = await getTranslations();
  const { happeningNow } = await homeData();
  if (happeningNow.length === 0) return null;
  return (
    <section aria-labelledby="now-h" data-tour="hm-now" className="relative overflow-hidden border-b bg-band">
      <div className="mx-auto max-w-page px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <span className="relative flex size-3" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-70" />
            <span className="relative inline-flex size-3 rounded-full bg-red-600" />
          </span>
          <h2 id="now-h" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t("home_now_title")}
          </h2>
          <span className="text-muted-foreground">{t("home_now_sub", { count: happeningNow.length })}</span>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {happeningNow.map((c, i) => (
            <ConferenceCard key={c.id} conference={c} index={i} />
          ))}
        </div>
      </div>
    </section>
  );
}

async function NextUp() {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const [next] = await notStarted();
  if (!next) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-3xl border bg-card p-8 text-center shadow-xl">
        <CalendarPlus className="size-10 text-primary" aria-hidden />
        <p className="font-semibold">{t("home_no_upcoming")}</p>
      </div>
    );
  }
  return (
    <Link
      href={`/c/${next.slug}`}
      className="group block animate-lift overflow-hidden rounded-3xl border bg-card shadow-lg transition hover:border-primary/50"
    >
      <div className="relative h-40 overflow-hidden sm:h-48">
        <Cover conference={next} />
        <span className="absolute left-4 top-4 rounded-full bg-background/90 px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary">
          {t("home_next_up")}
        </span>
      </div>
      <div className="space-y-3 p-5">
        <div>
          <h2 className="text-2xl font-extrabold leading-tight group-hover:text-primary">{localized(next.title, locale)}</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarRange className="size-4 text-primary" aria-hidden />
            {formatDate(next.startsAt, locale, "long", next.timezone)}
            {next.city && (
              <>
                <MapPin className="ml-2 size-4 text-primary" aria-hidden /> {next.city}
              </>
            )}
          </p>
        </div>
        <Countdown startsAt={next.startsAt} />
      </div>
    </Link>
  );
}

const STATS = [
  { key: "upcomingConferences", label: "stat_upcoming" },
  { key: "heldConferences", label: "stat_held" },
  { key: "registeredAttendees", label: "stat_attendees" },
  { key: "checkedIn", label: "stat_checked_in" },
  { key: "speakers", label: "stat_speakers" },
  { key: "organizers", label: "stat_organizers" },
] as const;

/** One thin line of real figures under the search, instead of a row of boxes. */
async function Stats() {
  const t = await getTranslations();
  const { platformStats } = await homeData();
  return (
    <div className="border-t">
      <dl className="mx-auto grid max-w-page grid-cols-3 gap-x-4 gap-y-3 px-4 py-4 sm:px-6 xl:flex xl:justify-between" data-tour="hm-stats">
        {STATS.map(({ key, label }) => (
          <div key={key} className="flex min-w-0 flex-col-reverse justify-end xl:flex-row-reverse xl:items-baseline xl:gap-2">
            <dt className="text-xs text-muted-foreground sm:text-sm">{t(label)}</dt>
            <dd className="text-2xl font-extrabold tabular-nums text-primary">
              <CountUp value={platformStats[key]} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

async function Upcoming() {
  const t = await getTranslations();
  const list = (await notStarted()).slice(1, 11);
  if (list.length === 0) {
    return <p className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">{t("home_no_upcoming")}</p>;
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
      {list.map((c) => (
        <ConferenceRow key={c.id} conference={c} />
      ))}
    </div>
  );
}

async function Topics() {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const { upcomingCategories } = await homeData();
  const counts = new Map(upcomingCategories.map((c) => [c.category, c.count]));
  return (
    <ul className="flex max-w-2xl flex-wrap gap-2" data-tour="hm-topics">
      {CATEGORY_ORDER.map((category) => {
        const style = CATEGORIES[category];
        const Icon = style.icon;
        return (
          <li key={category}>
            <Link
              href={{ pathname: "/conferences", query: { category: style.slug } }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition hover:-translate-y-0.5 hover:shadow ${style.chip}`}
            >
              <Icon className="size-4" aria-hidden />
              <span className="font-semibold text-foreground">{t(style.label)}</span>
              <span className="tabular-nums">{formatNumber(counts.get(category) ?? 0, locale)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

async function Cities() {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const { upcomingCities } = await homeData();
  if (upcomingCities.length === 0) {
    return <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">{t("home_no_cities")}</p>;
  }
  const max = Math.max(...upcomingCities.map((c) => c.count));
  return (
    <Card as="ul" className="divide-y overflow-hidden">
      {upcomingCities.map((c) => (
        <li key={c.city}>
          <Link href={{ pathname: "/conferences", query: { city: c.city } }} className="group flex items-center gap-3 px-4 py-2.5 transition hover:bg-accent">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="w-28 truncate font-semibold group-hover:text-primary">{c.city}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(8, (c.count / max) * 100)}%` }} />
            </span>
            <span className="w-6 text-right text-sm tabular-nums text-muted-foreground">{formatNumber(c.count, locale)}</span>
          </Link>
        </li>
      ))}
    </Card>
  );
}

async function OrganizerBand() {
  const t = await getTranslations();
  return (
    <section className="-mb-16 border-t bg-band">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-6 sm:px-6">
        <h2 className="text-xl font-extrabold">{t("home_org_title")}</h2>
        <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
          {([1, 2, 3, 4] as const).map((n) => (
            <li key={n} className="flex items-center gap-2">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>
              {t(`step_${n}_title`)}
            </li>
          ))}
        </ol>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/about">
            {t("start_organizing")} <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </div>
    </section>
  );
}
