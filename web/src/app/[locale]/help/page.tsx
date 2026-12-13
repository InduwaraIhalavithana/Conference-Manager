import { CalendarPlus, Compass, Mail, Ticket } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { SupportAnswers } from "@/components/site/support-answers";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { alternates } from "@/lib/seo";
import { CONTACT_EMAIL } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  return { title: t("support_title"), description: t("support_lead"), alternates: alternates(locale, "/help") };
}

const CHIP = "inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-semibold transition hover:border-primary/50 hover:shadow";

export default async function SupportPage() {
  const t = await getTranslations();
  const attending = [
    ...[1, 3, 4].map((n) => ({ q: t(`contact_faq_${n}_q`), a: t(`contact_faq_${n}_a`) })),
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ q: t(`support_${n}_q`), a: t(`support_${n}_a`) })),
  ];
  const organizing = [
    { q: t("contact_faq_2_q"), a: t("contact_faq_2_a") },
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ q: t(`faq_${n}_q`), a: t(`faq_${n}_a`) })),
  ];
  const cards = [
    { href: "#attending", icon: Ticket, title: t("support_attending"), body: t("support_attending_body") },
    { href: "#organizing", icon: CalendarPlus, title: t("support_organizing"), body: t("support_organizing_body") },
  ];

  return (
    <>
      <section className="border-b bg-hero">
        <div className="mx-auto max-w-page animate-lift px-4 py-10 sm:px-6">
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{t("support_heading")}</h1>
          <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("support_lead")}</p>
        </div>
      </section>
      <div className="mx-auto max-w-page space-y-10 px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {cards.map((c) => (
            <a key={c.href} href={c.href} className={CHIP}>
              <c.icon className="size-4 text-primary" aria-hidden /> {c.title}
            </a>
          ))}
          <Link href="/contact" className={CHIP}>
            <Mail className="size-4 text-primary" aria-hidden /> {t("support_contact")}
          </Link>
          <p className="flex items-center gap-2 text-sm text-muted-foreground sm:ml-2">
            <Compass className="size-4 shrink-0 text-primary" aria-hidden /> {t("support_guides_body")}
          </p>
        </div>

        <SupportAnswers
          groups={[
            { id: "attending", title: t("support_attending"), items: attending },
            { id: "organizing", title: t("support_organizing"), items: organizing },
          ]}
        />

        <section aria-labelledby="still-h" className="flex flex-wrap items-center justify-between gap-5 rounded-3xl border bg-band p-6 sm:p-8">
          <div>
            <h2 id="still-h" className="text-2xl font-extrabold tracking-tight">
              {t("support_still")}
            </h2>
            <p className="mt-1 text-muted-foreground">
              {t("contact_email_body")} {t("contact_hours_body")}
            </p>
            <a href={`mailto:${CONTACT_EMAIL}`} className="mt-1 inline-block break-all font-semibold text-primary underline-offset-4 hover:underline">
              {CONTACT_EMAIL}
            </a>
          </div>
          <Button asChild size="lg" className="rounded-xl">
            <Link href="/contact">
              <Mail className="size-4" aria-hidden /> {t("support_contact")}
            </Link>
          </Button>
        </section>
      </div>
    </>
  );
}
