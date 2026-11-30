"use client";

import { Search, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Input } from "@/components/ui/input";

export type SupportGroup = { id: string; title: string; items: { q: string; a: string }[] };

/** Every answer, filtered as you type. */
export function SupportAnswers({ groups }: { groups: SupportGroup[] }) {
  const t = useTranslations();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, items: needle ? g.items.filter((f) => `${f.q} ${f.a}`.toLowerCase().includes(needle)) : g.items }))
    .filter((g) => g.items.length > 0);
  const count = shown.reduce((n, g) => n + g.items.length, 0);

  return (
    <div className="space-y-8">
      <div className="relative max-w-3xl">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_help")} aria-label={t("search_help")} className="h-14 rounded-2xl bg-card pl-12 text-base shadow-lg" />
      </div>
      <p role="status" className="sr-only">
        {needle ? t("help_found", { count }) : ""}
      </p>
      {count === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-14 text-center">
          <SearchX className="size-10 text-muted-foreground" aria-hidden />
          <p className="text-muted-foreground">{t("help_none")}</p>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {shown.map((g) => (
            <section key={g.id} id={g.id} aria-labelledby={`${g.id}-h`} className="scroll-mt-24 rounded-3xl border bg-card p-6 shadow-sm">
              <h2 id={`${g.id}-h`} className="text-2xl font-extrabold tracking-tight">
                {g.title}
              </h2>
              <div className="mt-3 divide-y">
                {g.items.map((f) => (
                  <details key={f.q} className="group py-3.5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold transition-colors marker:hidden hover:text-primary">
                      {f.q}
                      <span className="text-xl text-primary transition-transform duration-200 group-open:rotate-45" aria-hidden>
                        +
                      </span>
                    </summary>
                    <p className="mt-2 leading-relaxed text-muted-foreground">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
