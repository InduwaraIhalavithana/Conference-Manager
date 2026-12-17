import { type Page, expect, test } from "@playwright/test";

// The overflow checks elsewhere only look at the window, and anything inside an `overflow: hidden` card is
// invisible to them: the ticket page was cut off on phones for that reason (audit C2-H1). This test measures
// every element against the hidden-overflow box that surrounds it. Accounts come from api/scripts/e2e_account.py.
const EMAIL = process.env.E2E_ORGANIZER_EMAIL ?? "e2e.organizer@example.com";
const PASSWORD = process.env.E2E_ORGANIZER_PASSWORD ?? "";
const LOCALES = ["en", "si", "ta"] as const;

/** Elements whose right or left edge lies outside an ancestor that clips them (and that are not in a scroll strip). */
async function clippedElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const clips = (v: string) => v === "hidden" || v === "clip";
    const scrolls = (v: string) => v === "auto" || v === "scroll";
    const found: string[] = [];
    for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
      if (el.closest("[aria-hidden='true'], .leaflet-container")) continue; // decorative pictures, and map tiles that run past the map by design
      if (!el.checkVisibility()) continue;
      const own = getComputedStyle(el);
      if (own.position === "fixed" || own.display === "contents") continue;
      const rect = el.getBoundingClientRect();
      // Text can run past its own box (a long address in a paragraph) without the box itself moving.
      const spill = own.display === "inline" || own.textOverflow === "ellipsis" || scrolls(own.overflowX) ? 0 : Math.max(0, el.scrollWidth - el.clientWidth);
      const box = { left: rect.left, right: rect.right + spill, width: rect.width, height: rect.height };
      if (box.width === 0 || box.height === 0) continue;
      if (box.width <= 1 || box.height <= 1) continue; // sr-only text
      let parent = el.parentElement;
      while (parent && parent !== document.documentElement) {
        const style = getComputedStyle(parent);
        if (style.position === "fixed") break;
        if (scrolls(style.overflowX)) break; // a strip meant to be scrolled sideways
        if (clips(style.overflowX)) {
          const edge = parent.getBoundingClientRect();
          // An element that is clipped on purpose (a truncated line) fits its own box; only the box is compared.
          if (box.right > edge.right + 1 || box.left < edge.left - 1) {
            const name = (e: Element) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : ""}`;
            found.push(`${name(el)} "${(el.textContent ?? "").trim().slice(0, 24)}" ${Math.round(box.left)}-${Math.round(box.right)} in ${name(parent)} ${Math.round(edge.left)}-${Math.round(edge.right)}`);
            break;
          }
        }
        parent = parent.parentElement;
      }
    }
    return found.slice(0, 8);
  });
}

async function gql<T>(page: Page, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  return page.evaluate(
    async ({ query, variables }) => {
      const csrf = document.cookie.split("; ").find((c) => c.startsWith("cm_csrf="))?.split("=")[1] ?? "";
      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ query, variables }),
      });
      return (await res.json()).data;
    },
    { query, variables },
  );
}

async function settle(page: Page) {
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

test.describe("nothing is cut off inside a clipping card at 390 px", () => {
  test.skip(!PASSWORD, "Set E2E_ORGANIZER_PASSWORD (see scripts/e2e_account.py)");
  test.use({ viewport: { width: 390, height: 844 } });
  test.slow();

  test("guest and organizer pages in en, si and ta", async ({ page }) => {
    await page.goto("/en/login");
    await page.getByRole("textbox", { name: "Email address" }).fill(EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(PASSWORD);
    await page.locator("main").getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/en\/dashboard$/);

    // A conference with a long address and a long venue, the case that broke the ticket page.
    const created = await gql<{ createConference: { id: string; slug: string } }>(
      page,
      `mutation($i: ConferenceInput!) { createConference(input: $i) { ... on Conference { id slug } } }`,
      {
        i: {
          title: { en: `E2E Clip ${Date.now()}` },
          startsAt: "2030-07-01T09:00:00+05:30",
          endsAt: "2030-07-01T17:00:00+05:30",
          city: "Galle",
          venueName: "The Grand Convention Centre and Exhibition Grounds, Galle Face Green",
          capacity: 20,
        },
      },
    );
    const conf = created.createConference;
    await gql(page, `mutation($id: ID!) { publishConference(id: $id) { __typename } }`, { id: conf.id });
    const ticket = (
      await gql<{ registerForConference: { ticketCode: string } }>(
        page,
        `mutation($s: String!, $i: AttendeeInput!) { registerForConference(slug: $s, input: $i) { ... on Registered { ticketCode } } }`,
        { s: conf.slug, i: { name: "Clip Person", email: `e2e-clip-${Date.now()}.with.a.rather.long.address@example.com`, lang: "EN" } },
      )
    ).registerForConference.ticketCode;

    const guest = ["", "/conferences", `/c/${conf.slug}`, "/about", "/help", "/contact", "/privacy", "/terms", "/login", "/register", "/forgot", `/ticket/${ticket}`, "/ticket/NO-SUCH-TICKET"];
    const organizer = [
      "/dashboard",
      "/dashboard/conferences",
      "/dashboard/conferences/new",
      `/dashboard/conferences/${conf.id}`,
      `/dashboard/conferences/${conf.id}/attendees`,
      `/dashboard/conferences/${conf.id}/check-in`,
      `/dashboard/conferences/${conf.id}/qa`,
      "/dashboard/analytics",
      "/dashboard/check-in",
      "/dashboard/settings",
      "/dashboard/help",
    ];

    const failures: string[] = [];
    for (const locale of LOCALES) {
      for (const path of [...guest, ...organizer]) {
        await page.goto(`/${locale}${path}`);
        await settle(page);
        for (const item of await clippedElements(page)) failures.push(`${locale}${path.replace(conf.id, "ID").replace(ticket, "CODE")}: ${item}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the check can fail: a box wider than its clipping card is reported", async ({ page }) => {
    await page.goto("/en/about");
    await page.evaluate(() => {
      document.body.insertAdjacentHTML("beforeend", `<div style="overflow:hidden;width:200px"><p style="width:500px">too wide</p></div>`);
    });
    expect((await clippedElements(page)).join()).toContain("too wide");
  });
});
