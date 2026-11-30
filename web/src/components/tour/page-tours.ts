import type { TourName } from "./tour";

const ADMIN: Record<string, TourName> = {
  organizers: "adminOrganizers",
  conferences: "adminConferences",
  inbox: "adminInbox",
  activity: "adminActivity",
  system: "adminSystem",
};

/** The guide for an address without its language prefix, or null when the page has none. */
export function tourFor(pathname: string): TourName | null {
  const [area, section, id, sub, ...rest] = pathname.split("/").filter(Boolean);
  if (rest.length) return null;
  if (!area) return "home";
  if (area === "conferences") return section ? null : "browse";
  if (area === "c") return section && !id ? "conference" : null;
  if (area === "ticket") {
    if (!section) return null;
    if (!id) return "ticket";
    return id === "qa" && !sub ? "qa" : null;
  }
  if (area === "admin") return section ? (id ? null : (ADMIN[section] ?? null)) : "admin";
  if (area !== "dashboard") return null;
  if (!section) return "dashboard";
  if (section === "check-in" || sub === "check-in") return "checkIn";
  if (section === "analytics") return "analytics";
  if (section === "settings") return "settings";
  if (section === "conferences") {
    if (!id) return "myConferences";
    if (!sub) return "editor";
    if (sub === "attendees") return "attendees";
    if (sub === "qa") return "qaModeration";
  }
  return null;
}
