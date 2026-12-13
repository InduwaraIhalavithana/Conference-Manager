"use client";

import { CircleHelp, Compass, LifeBuoy, Mail, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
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

/** Help in the top bar of every page, so it never covers the page: this page's guide, Help & Support, and who to write to. */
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
    <div className="print:hidden">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button ref={trigger} variant="ghost" size="icon" className="rounded-full" aria-label={t("tour_help")} title={t("tour_help")}>
            <CircleHelp className="size-5 text-primary" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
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
      {/* In the body: the blurred header would otherwise trap the guide's fixed layers inside itself. */}
      {tour && openOn === pathname && createPortal(<Tour key={tour} tour={tour} onClose={close} />, document.body)}
    </div>
  );
}
