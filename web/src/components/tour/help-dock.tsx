"use client";

import { CircleHelp, Compass, LifeBuoy, Mail, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Link, usePathname } from "@/i18n/navigation";
import { useWho } from "@/lib/session";

import { tourFor } from "./page-tours";
import { Tour } from "./tour";

const START = "cm:start-guide";

/** Opens the current page's guide from anywhere on it. */
export function startGuide(): void {
  window.dispatchEvent(new Event(START));
}

/** Help in the same corner of every page: this page's guide, Help & Support, and who to write to. */
export function HelpDock() {
  const t = useTranslations();
  const pathname = usePathname();
  const who = useWho();
  const tour = tourFor(pathname);
  // Remembers which page the guide was opened on, so moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const startAfterMenu = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const start = () => setOpenOn(pathname);
    window.addEventListener(START, start);
    return () => window.removeEventListener(START, start);
  }, [pathname]);

  const close = useCallback(() => {
    setOpenOn(null);
    trigger.current?.focus();
  }, []);

  const item = "gap-3 rounded-xl px-3 py-2.5 text-sm font-medium";
  return (
    <div className="fixed bottom-4 right-4 z-40 print:hidden sm:bottom-6 sm:right-6">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            ref={trigger}
            type="button"
            className="group inline-flex size-12 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground shadow-xl shadow-primary/30 outline-none transition duration-300 hover:-translate-y-0.5 hover:shadow-2xl focus-visible:ring-4 focus-visible:ring-ring/50 sm:w-auto sm:px-5"
          >
            <CircleHelp className="size-5 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110" aria-hidden />
            <span className="sr-only sm:not-sr-only">{t("tour_help")}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          side="top"
          sideOffset={10}
          className="w-64 rounded-2xl p-2"
          onCloseAutoFocus={(event) => {
            if (!startAfterMenu.current) return;
            event.preventDefault();
            startAfterMenu.current = false;
            setOpenOn(pathname);
          }}
        >
          {tour && (
            <DropdownMenuItem className={item} onSelect={() => (startAfterMenu.current = true)}>
              <Compass className="size-4 text-primary" aria-hidden /> {t("tour_help_aria")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild className={item}>
            <Link href="/help">
              <LifeBuoy className="size-4 text-primary" aria-hidden /> {t("help_title")}
            </Link>
          </DropdownMenuItem>
          {who === "organizer" && (
            <DropdownMenuItem asChild className={item}>
              <Link href="/dashboard/help">
                <MessageSquare className="size-4 text-primary" aria-hidden /> {t("help_message_admin")}
              </Link>
            </DropdownMenuItem>
          )}
          {who === null && (
            <DropdownMenuItem asChild className={item}>
              <Link href="/contact">
                <Mail className="size-4 text-primary" aria-hidden /> {t("nav_contact")}
              </Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {tour && openOn === pathname && <Tour key={tour} tour={tour} onClose={close} />}
    </div>
  );
}
