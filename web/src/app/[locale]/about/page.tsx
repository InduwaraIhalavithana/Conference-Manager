import { Accessibility, Check, Code2, Compass, Languages, Lock, Mail, ShieldCheck, UserCog, Users, Zap } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";

import { Section } from "@/components/site/section";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CONTACT_EMAIL, CREATOR } from "@/lib/site";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  return { title: t("nav_about"), description: t("about_lead"), alternates: alternates(locale, "/about") };
}

export default async function AboutPage() {
  const t = await getTranslations();
  const roles = [
    { icon: UserCog, title: t("about_role_org"), points: [1, 2, 3, 4].map((n) => t(`about_role_org_${n}`)) },
    { icon: Users, title: t("about_role_att"), points: [1, 2, 3, 4].map((n) => t(`about_role_att_${n}`)) },
    { icon: ShieldCheck, title: t("about_role_admin"), points: [1, 2, 3, 4].map((n) => t(`about_role_admin_${n}`)) },
  ];
  const values = [
    { icon: Languages, title: t("about_value_lang"), body: t("about_value_lang_body") },
    { icon: Lock, title: t("about_value_privacy"), body: t("about_value_privacy_body") },
    { icon: Accessibility, title: t("about_value_access"), body: t("about_value_access_body") },
    { icon: Zap, title: t("about_value_speed"), body: t("about_value_speed_body") },
  ];

  return (
    <>
      <section className="border-b bg-hero">
        <div className="mx-auto grid max-w-page grid-cols-[minmax(0,1fr)] items-center gap-8 px-4 py-10 sm:px-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
          <div className="animate-lift">
            <h1 className="break-words text-3xl font-extrabold tracking-tight sm:text-4xl">{t("about_title")}</h1>
            <p className="mt-4 text-muted-foreground">{t("about_lead")}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="lg" className="rounded-xl">
                <Link href="/conferences">
                  <Compass className="size-4" aria-hidden /> {t("browse_conferences")}
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-xl">
                <Link href="/contact">
                  <Mail className="size-4" aria-hidden /> {t("nav_contact")}
                </Link>
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] divide-y rounded-3xl border bg-card md:grid-cols-[repeat(3,minmax(0,1fr))] md:divide-x md:divide-y-0">
            {roles.map((r) => (
              <article key={r.title} className="p-5">
                <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
                  <r.icon className="size-5 shrink-0 text-primary" aria-hidden /> {r.title}
                </h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {r.points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {p}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
        <dl className="mx-auto grid max-w-page grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 border-t px-4 py-5 sm:grid-cols-[repeat(2,minmax(0,1fr))] sm:px-6 xl:grid-cols-[repeat(4,minmax(0,1fr))]">
          {values.map((v) => (
            <div key={v.title}>
              <dt className="flex items-center gap-3 font-bold">
                <v.icon className="size-5 shrink-0 text-primary" aria-hidden /> {v.title}
              </dt>
              <dd className="pl-8 text-sm text-muted-foreground">{v.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Section>
        <div id="creator" className="grid scroll-mt-24 items-center gap-8 rounded-3xl border bg-card p-6 md:grid-cols-[280px_1fr] md:p-10">
          <Image
            src={CREATOR.photo}
            alt={CREATOR.name}
            width={320}
            height={320}
            className="mx-auto aspect-square w-full max-w-[280px] rounded-3xl object-cover shadow-xl ring-4 ring-primary/20"
          />
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-primary">{t("about_creator_eyebrow")}</p>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight">{CREATOR.name}</h2>
            <p className="mt-2 flex items-center gap-2 font-semibold text-muted-foreground">
              <Code2 className="size-4" aria-hidden /> {t("about_creator_role")}
            </p>
            <p className="mt-4 leading-relaxed">{t("about_creator_body")}</p>
            <ul className="mt-4 flex flex-wrap gap-2" aria-label={t("about_stack")}>
              {["FastAPI", "GraphQL", "MongoDB", "Redis", "Next.js", "EN · SI · TA"].map((s) => (
                <li key={s} className="rounded-full border bg-background px-3 py-1 text-xs font-semibold">
                  {s}
                </li>
              ))}
            </ul>
            <Button asChild className="mt-6 rounded-xl">
              <a href={CREATOR.github} target="_blank" rel="noopener noreferrer">
                <GithubMark /> {t("about_creator_github")}
              </a>
            </Button>
          </div>
        </div>
      </Section>

      <section className="-mb-16 border-t bg-band">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <div>
            <h2 className="text-xl font-extrabold">{t("about_contact_title")}</h2>
            <p className="text-sm text-muted-foreground">{t("about_contact_body")}</p>
          </div>
          <Button asChild variant="outline" className="h-auto max-w-full whitespace-normal break-all rounded-xl py-2">
            <a href={`mailto:${CONTACT_EMAIL}`}>
              <Mail className="size-4" aria-hidden /> {CONTACT_EMAIL}
            </a>
          </Button>
        </div>
      </section>
    </>
  );
}

function GithubMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}
