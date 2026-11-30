"use client";

import { Compass, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

import { startGuide } from "./help-dock";

const NEW_FOR_MS = 14 * 86_400_000;
const listeners = new Set<() => void>();
const key = (id: string) => `cm_tour_invite_${id}`;

function answer(id: string): void {
  try {
    localStorage.setItem(key(id), "done");
  } catch {
    // Blocked storage: the invitation is not shown at all then.
  }
  listeners.forEach((notify) => notify());
}

/** Asks a new organizer once whether they want a tour; either answer is remembered in this browser. */
export function TourInvite({ organizerId, createdAt }: { organizerId: string; createdAt: string }) {
  const t = useTranslations();
  const show = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => {
      try {
        return Date.now() - new Date(createdAt).getTime() < NEW_FOR_MS && localStorage.getItem(key(organizerId)) === null;
      } catch {
        return false;
      }
    },
    () => false,
  );
  if (!show) return null;
  return (
    <section aria-labelledby="invite-h" className="flex animate-rise flex-wrap items-center gap-4 rounded-2xl border border-primary/40 bg-primary/10 p-4 sm:p-5">
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Compass className="size-6" aria-hidden />
      </span>
      <div className="min-w-48 flex-1">
        <h2 id="invite-h" className="font-bold">
          {t("tour_invite_title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("tour_invite_body")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="rounded-xl"
          onClick={() => {
            answer(organizerId);
            startGuide();
          }}
        >
          {t("tour_invite_start")}
        </Button>
        <Button type="button" variant="outline" className="rounded-xl" onClick={() => answer(organizerId)}>
          <X className="size-4" aria-hidden /> {t("tour_invite_no")}
        </Button>
      </div>
    </section>
  );
}
