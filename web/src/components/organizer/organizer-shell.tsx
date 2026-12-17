"use client";

import { BarChart3, CalendarDays, CircleHelp, LayoutDashboard, Loader2, ScanLine, Settings } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, createContext, use, useEffect } from "react";
import { useQuery } from "urql";

import { MeQuery } from "@/components/organizer/queries";
import { Avatar } from "@/components/site/account-menu";
import { ScrollStrip } from "@/components/ui/scroll-strip";
import type { MeQuery as MeQueryResult } from "@/graphql/generated/graphql";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useWho } from "@/lib/session";
import { cn } from "@/lib/utils";

import { Card } from "@/components/ui/card";
export type OrganizerMe = Extract<NonNullable<MeQueryResult["me"]>, { __typename: "Organizer" }>;

const OrganizerContext = createContext<OrganizerMe | null>(null);

/** The signed-in organizer, inside the organizer area. */
export function useOrganizer(): OrganizerMe {
  const me = use(OrganizerContext);
  if (!me) throw new Error("useOrganizer outside OrganizerShell");
  return me;
}

const DESK = /^\/dashboard\/conferences\/[^/]+\/check-in$/;
// The desk that is open. Kept outside the component: a sign-in that ends rebuilds everything under the provider.
let openDesk: string | null = null;

const NAV = [
  { href: "/dashboard", key: "nav_my_dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/conferences", key: "nav_my_conferences", icon: CalendarDays, exact: false },
  { href: "/dashboard/check-in", key: "nav_check_in", icon: ScanLine, exact: false },
  { href: "/dashboard/analytics", key: "nav_analytics", icon: BarChart3, exact: false },
  { href: "/dashboard/settings", key: "nav_settings", icon: Settings, exact: false },
  { href: "/dashboard/help", key: "nav_help", icon: CircleHelp, exact: false },
] as const;

/** The sidebar item for a path; a conference's check-in desk counts as Check-in, not My conferences. */
function activeItem(pathname: string): string | undefined {
  if (pathname.endsWith("/check-in")) return "/dashboard/check-in";
  return NAV.find((item) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)))?.href;
}

/** Sidebar and account check for every /dashboard page. Signed-out visitors go to sign in, admins to /admin. */
export function OrganizerShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const [{ data, fetching, error }, askAgain] = useQuery({ query: MeQuery });
  const me = data?.me;
  const who = useWho();
  const unreachable = !data && Boolean(error?.networkError);
  // With no connection the account cannot be checked, but the check-in desk still has to open and take scans.
  // It holds no account data of its own, and the API checks every scan when it is sent.
  const isDesk = DESK.test(pathname);
  const offlineDesk = unreachable && who === "organizer" && isDesk;
  // An open desk stays open even if the sign-in ends (or the connection returns to find it ended): the desk says so
  // itself and keeps taking scans, instead of jumping to the sign-in page in the middle of a queue.
  const keepDesk = isDesk && me?.__typename !== "Admin" && (offlineDesk || openDesk === pathname);
  const shown = offlineDesk || (isDesk && me?.__typename === "Organizer");

  useEffect(() => {
    if (!isDesk) openDesk = null;
    else if (shown) openDesk = pathname;
  }, [isDesk, shown, pathname]);

  useEffect(() => {
    if (!unreachable) return;
    const retry = () => askAgain({ requestPolicy: "network-only" });
    window.addEventListener("online", retry);
    const timer = window.setInterval(retry, 30_000);
    return () => {
      window.removeEventListener("online", retry);
      window.clearInterval(timer);
    };
  }, [unreachable, askAgain]);

  useEffect(() => {
    if (fetching || data === undefined || keepDesk) return;
    if (!me) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (me.__typename === "Admin") router.replace("/admin");
  }, [me, data, fetching, keepDesk, pathname, router]);

  const organizer = me?.__typename === "Organizer" ? me : null;
  if (!organizer && !keepDesk) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" role="status">
        <Loader2 className="size-8 animate-spin text-primary" aria-label={t("loading")} />
      </div>
    );
  }

  const current = activeItem(pathname);

  return (
    <OrganizerContext value={organizer}>
      <div className="mx-auto grid max-w-page gap-6 px-4 py-8 sm:px-6 grid-cols-[minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          {organizer && (
            <Card className="mb-4 hidden items-center gap-3 p-3 lg:flex">
              <Avatar name={`${organizer.firstName} ${organizer.lastName}`} url={organizer.avatarUrl} className="size-10 text-sm" />
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {organizer.firstName} {organizer.lastName}
                </p>
                <p className="truncate text-xs text-muted-foreground">{organizer.organization ?? organizer.email}</p>
              </div>
            </Card>
          )}
          <ScrollStrip aria-label={t("nav_my_dashboard")} className="flex gap-1 lg:flex-col">
            {NAV.map((item) => {
              const active = item.href === current;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground",
                    active && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
                  )}
                >
                  <item.icon className="size-4" aria-hidden /> {t(item.key)}
                </Link>
              );
            })}
          </ScrollStrip>
        </aside>
        <div className="min-w-0">
          {children}
        </div>
      </div>
    </OrganizerContext>
  );
}
