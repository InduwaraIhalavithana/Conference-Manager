import { CheckCircle2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CoverArt } from "@/components/conference/cover-art";
import { cn } from "@/lib/utils";

/* Six of the drawn covers, so the panel shows what the site is about. */
const ART = ["TECH", "ARTS", "BUSINESS", "SCIENCE", "EDUCATION", "HEALTH"] as const;

/** Two panels: why to sign in on one side, the form on the other. */
export function AuthShell({
  icon: Icon,
  title,
  subtitle,
  sideTitle,
  points,
  admin = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  sideTitle: string;
  points: string[];
  admin?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid max-w-page grid-cols-[minmax(0,1fr)] px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:py-16">
      <aside className={cn("hidden flex-col overflow-hidden rounded-l-3xl text-white lg:flex", admin ? "bg-slate-900" : "bg-indigo-950")}>
        <div className="p-10 pb-8">
          <h2 className="text-3xl font-extrabold leading-tight">{sideTitle}</h2>
          <ul className="mt-6 space-y-3">
            {points.map((point) => (
              <li key={point} className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-sky-300" aria-hidden /> {point}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid min-h-48 flex-1 grid-cols-3 grid-rows-2" aria-hidden>
          {ART.map((category) => (
            <div key={category} className="relative overflow-hidden">
              <CoverArt category={category} seed={`side-${category}`} className="absolute inset-0" />
            </div>
          ))}
        </div>
      </aside>
      <section className="rounded-3xl border bg-card p-6 shadow-xl shadow-primary/5 sm:p-10 lg:rounded-l-none xl:px-16 2xl:px-24">
        <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Icon className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 break-words text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-1 text-muted-foreground">{subtitle}</p>
        <div className="mt-7">{children}</div>
      </section>
    </div>
  );
}
