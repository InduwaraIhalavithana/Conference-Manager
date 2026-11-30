import { describe, expect, it } from "vitest";

import { tourFor } from "@/components/tour/page-tours";

import en from "../../messages/en.json";

describe("which guide a page has", () => {
  it.each([
    ["/", "home"], ["/conferences", "browse"], ["/c/some-slug", "conference"], ["/ticket/ABC", "ticket"], ["/ticket/ABC/qa", "qa"],
    ["/dashboard", "dashboard"], ["/dashboard/conferences", "myConferences"], ["/dashboard/conferences/new", "editor"],
    ["/dashboard/conferences/1", "editor"], ["/dashboard/conferences/1/attendees", "attendees"], ["/dashboard/conferences/1/qa", "qaModeration"],
    ["/dashboard/conferences/1/check-in", "checkIn"], ["/dashboard/check-in", "checkIn"], ["/dashboard/analytics", "analytics"],
    ["/dashboard/settings", "settings"], ["/admin", "admin"], ["/admin/organizers", "adminOrganizers"], ["/admin/conferences", "adminConferences"],
    ["/admin/inbox", "adminInbox"], ["/admin/activity", "adminActivity"], ["/admin/system", "adminSystem"],
  ])("%s", (path, tour) => {
    expect(tourFor(path)).toBe(tour);
    expect(en).toHaveProperty(`tour_${tour}_1_title`);
  });

  it.each(["/about", "/help", "/contact", "/login", "/admin/login", "/dashboard/help", "/privacy", "/c"])("%s has none", (path) => {
    expect(tourFor(path)).toBeNull();
  });
});
