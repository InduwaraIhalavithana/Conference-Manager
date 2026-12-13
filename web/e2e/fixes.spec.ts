import { readFileSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, type Page, expect, test } from "@playwright/test";

// One test per fault found by the audit and the walkthrough. Accounts come from api/scripts/e2e_account.py.
const EMAIL = process.env.E2E_ORGANIZER_EMAIL ?? "e2e.organizer@example.com";
const PASSWORD = process.env.E2E_ORGANIZER_PASSWORD ?? "";
const PHONE = { width: 390, height: 844 };

async function fillSignIn(page: Page) {
  await page.getByRole("textbox", { name: "Email address" }).fill(EMAIL);
  await page.getByRole("textbox", { name: "Password" }).fill(PASSWORD);
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
}

async function signIn(page: Page) {
  await page.goto("/en/login");
  await fillSignIn(page);
  await expect(page).toHaveURL(/\/en\/dashboard$/);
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

async function publishedConference(page: Page, extra: Record<string, unknown> = {}): Promise<{ id: string; slug: string }> {
  const created = await gql<{ createConference: { id: string; slug: string } }>(
    page,
    `mutation($i: ConferenceInput!) { createConference(input: $i) { ... on Conference { id slug } } }`,
    { i: { title: { en: `E2E Fix ${Date.now()}` }, startsAt: "2030-07-01T09:00:00+05:30", endsAt: "2030-07-01T17:00:00+05:30", city: "Galle", capacity: 20, ...extra } },
  );
  await gql(page, `mutation($id: ID!) { publishConference(id: $id) { __typename } }`, { id: created.createConference.id });
  return created.createConference;
}

async function register(page: Page, slug: string): Promise<string> {
  const data = await gql<{ registerForConference: { ticketCode: string } }>(
    page,
    `mutation($s: String!, $i: AttendeeInput!) { registerForConference(slug: $s, input: $i) { ... on Registered { ticketCode } } }`,
    { s: slug, i: { name: "Fix Person", email: `e2e-fix-${Date.now()}@example.com`, lang: "EN" } },
  );
  return data.registerForConference.ticketCode;
}

/** The access token lasts 15 minutes; this is what a browser holds after that. */
async function expireAccess(context: BrowserContext) {
  await context.clearCookies({ name: "cm_access" });
}

async function openDesk(page: Page) {
  await signIn(page);
  const conf = await publishedConference(page);
  const ticket = await register(page, conf.slug);
  await page.goto(`/en/dashboard/conferences/${conf.id}/check-in`);
  await expect(page.locator('[data-tour="ci-progress"]')).toContainText("0 / 0");
  return { conf, ticket, field: page.getByRole("textbox", { name: "Type a ticket code" }) };
}

test.describe("fixes", () => {
  test.skip(!PASSWORD, "Set E2E_ORGANIZER_PASSWORD (see scripts/e2e_account.py)");
  test.slow();

  // Each open live page holds one connection from the website to the API.
  test("hundreds of open live pages do not block other requests", async ({ page, baseURL }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    const close = new AbortController();
    try {
      let open = 0;
      for (let i = 0; i < 300; i++) {
        // Keep reading: Node closes a response nobody reads once it is garbage collected, which would free room.
        void fetch(`${baseURL}/api/conferences/${conf.id}/qa-live`, { signal: close.signal })
          .then(async (res) => {
            open += res.ok ? 1 : 0;
            const reader = res.body!.getReader();
            while (!(await reader.read()).done);
          })
          .catch(() => undefined);
      }
      await expect.poll(() => open, { timeout: 30_000 }).toBe(300);
      const other = await fetch(`${baseURL}/api/health`, { signal: AbortSignal.timeout(5000) });
      expect(other.ok).toBe(true);
    } finally {
      close.abort();
    }
  });

  test("a published conference says which of its seat limit or city is missing", async ({ page }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    await page.goto(`/en/dashboard/conferences/${conf.id}`);
    const seats = page.getByRole("spinbutton", { name: "Seat limit" });
    await seats.fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("needs a seat limit");
    await seats.fill("20");
    await page.getByRole("textbox", { name: "City" }).fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("needs a city or an online link");
  });

  test("the last-30-days chart says there is no data when every day is empty", async ({ page }) => {
    await signIn(page);
    await page.route("**/api/graphql", async (route) => {
      if (!route.request().postData()?.includes("query AnalyticsOverview")) return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      for (const day of json.data.analyticsOverview.byDay) Object.assign(day, { registered: 0, left: 0 });
      return route.fulfill({ response, json });
    });
    await page.goto("/en/dashboard/analytics");
    await expect(page.locator('[data-tour="an-chart"]')).toContainText("No data yet");
  });

  test("an image uploads after the access token has expired", async ({ page, context }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    await page.goto(`/en/dashboard/conferences/${conf.id}`);
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
    await expireAccess(context);
    await page.locator('input[type="file"]').setInputFiles("public/apple-touch-icon.png");
    await expect(page.getByText("Image saved")).toBeVisible();
  });

  test("the attendee list downloads after the access token has expired", async ({ page, context }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    await register(page, conf.slug);
    await page.goto(`/en/dashboard/conferences/${conf.id}/attendees`);
    await expect(page.getByRole("cell", { name: /^Fix Person/ })).toBeVisible();
    await expireAccess(context);
    const download = page.waitForEvent("download");
    await page.locator('[data-tour="at-tools"]').getByText("Export CSV").click();
    const file = await (await download).path();
    expect(readFileSync(file, "utf8")).toContain("Fix Person");
  });

  test("nothing on the Tamil About and Contact pages runs off a phone screen", async ({ page }) => {
    await page.setViewportSize(PHONE);
    for (const path of ["/ta/about", "/ta/contact"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      const off = await page.locator("main :is(h1, h2, h3, p, li, a, button, label)").evaluateAll((all) =>
        all.filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => e.textContent?.slice(0, 40)),
      );
      expect(off, path).toEqual([]);
    }
  });

  // A heading can sit inside the screen and still be cut: its box is narrow enough, the long word in it is not.
  test("no Tamil heading or card label spills out of its box", async ({ page }) => {
    for (const [width, path] of [[390, "/ta/about"], [390, "/ta/contact"], [768, "/ta"], [768, "/ta/about"], [1024, "/ta/about"], [1280, "/ta/about"], [1024, "/ta"], [1280, "/ta/help"]] as const) {
      await page.setViewportSize({ width, height: 860 });
      await page.goto(path);
      await expect(page.locator("main h1")).toBeVisible();
      const spilling = await page.locator("main :is(h1, h2, h3, a)").evaluateAll((all) =>
        all
          .filter((e) => getComputedStyle(e).display !== "inline" && e.checkVisibility() && e.scrollWidth > e.clientWidth + 4)
          .map((e) => e.textContent?.slice(0, 30)),
      );
      expect(spilling, `${path} at ${width}`).toEqual([]);
    }
  });

  test("the unconfirmed ticket's status badge is readable in both themes", async ({ page }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    const ticket = await register(page, conf.slug);
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => localStorage.setItem("cm_theme", t), theme);
      await page.goto(`/en/ticket/${ticket}`);
      await expect(page.locator("main").getByText("Waiting for email confirmation").filter({ visible: true }).first()).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))), theme).toEqual([]);
    }
  });

  test("the home page search shows where the keyboard is", async ({ page }) => {
    await page.goto("/en");
    const form = page.getByRole("search");
    const look = () => form.evaluate((e) => getComputedStyle(e).boxShadow);
    const before = await look();
    await form.getByRole("searchbox").focus();
    await expect.poll(look).not.toBe(before);
  });

  test("a guide step taller than the phone screen starts at its top", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/en/conferences");
    await expect(page.locator('[data-tour="br-results"]')).toBeVisible();
    await page.getByRole("button", { name: "Need help?" }).click();
    await page.getByRole("menuitem", { name: "Guide to this page" }).click();
    const guide = page.getByRole("dialog");
    for (let i = 0; i < 3; i++) await guide.getByRole("button", { name: "Next" }).click();
    await expect.poll(async () => (await page.locator('[data-tour="br-results"]').boundingBox())?.y ?? -999).toBeGreaterThanOrEqual(0);
  });

  // With scripts off, the header's loading placeholders stay on screen, as they do for a moment on a slow phone.
  test("no header button is without a name while the page is loading", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: PHONE, baseURL });
    const page = await context.newPage();
    await page.goto("/en");
    const unnamed = await page
      .locator("header button")
      .evaluateAll((all) =>
        all
          .filter((b) => b.checkVisibility() && !b.closest("[aria-hidden]") && !b.textContent?.trim() && !b.getAttribute("aria-label"))
          .map((b) => b.outerHTML.slice(0, 120)),
      );
    expect(unnamed).toEqual([]);
    await context.close();
  });

  // The focused chip is always the chosen one, filled in the ring's own colour: the ring needs a gap to be seen.
  test("the chosen contact topic shows keyboard focus around it", async ({ page }) => {
    await page.goto("/en/contact");
    const chip = page.locator("label", { has: page.locator('input[name="topic"]:checked') });
    await page.getByLabel("Your email").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator('input[name="topic"]:checked')).toBeFocused();
    await expect.poll(() => chip.evaluate((e) => getComputedStyle(e).boxShadow)).toContain("0px 0px 0px 4px");
  });

  test("an unknown address shows the site's own page in the reader's language", async ({ page }) => {
    for (const [path, home] of [["/en/no-such-page", "Home"], ["/ta/no/such/page", "முகப்பு"]]) {
      await page.goto(path);
      await expect(page.locator("header"), path).toBeVisible();
      await expect(page.locator("main").getByRole("link", { name: home }), path).toBeVisible();
    }
  });

  test("the empty cover box stays small on a wide screen", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await signIn(page);
    await page.goto("/en/dashboard/conferences/new");
    const box = page.locator('input[type="file"]').locator("xpath=preceding-sibling::div[1]");
    await expect(box).toBeVisible();
    expect((await box.boundingBox())?.height).toBeLessThanOrEqual(320);
  });

  test("every editor tab is on screen on a phone, in every language", async ({ page }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    await page.setViewportSize(PHONE);
    for (const locale of ["en", "si", "ta"]) {
      await page.goto(`/${locale}/dashboard/conferences/${conf.id}`);
      const tabs = page.getByRole("tab");
      await expect(tabs).toHaveCount(4);
      for (const tab of await tabs.all()) {
        const box = await tab.boundingBox();
        expect((box?.x ?? 999) + (box?.width ?? 0), `${locale} ${await tab.textContent()}`).toBeLessThanOrEqual(PHONE.width);
      }
    }
  });

  test("the public page names the city once", async ({ page }) => {
    await signIn(page);
    const conf = await publishedConference(page, { venueName: "Beach Hall", venueAddress: "Ethukala, Negombo", city: "Negombo" });
    await page.goto(`/en/c/${conf.slug}`);
    // By role: while the page streams in, a hidden copy of the section exists for a moment.
    const venue = page.getByRole("region", { name: "Venue" });
    await expect(venue).toContainText("Beach Hall, Ethukala, Negombo");
    await expect(venue).not.toContainText("Negombo, Negombo");
  });

  test("a conference with registrations cannot be sent back to draft, and says why", async ({ page }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    await register(page, conf.slug);
    await page.goto(`/en/dashboard/conferences/${conf.id}`);
    await page.getByRole("tab", { name: /Publish/ }).click();
    await expect(page.getByRole("button", { name: "Move back to draft" })).toBeDisabled();
    await expect(page.getByText("People have registered, so this conference cannot go back to draft.")).toBeVisible();
  });

  test("a desk opened offline stays open when its sign-in has ended", async ({ page, context }) => {
    const { conf } = await openDesk(page);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const files = [location.pathname, ...performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("/_next/static/"))];
            return (await Promise.all(files.map((f) => caches.match(f, { ignoreVary: true })))).every(Boolean);
          }),
        { timeout: 15_000 },
      )
      .toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('[data-tour="ci-typed"]')).toBeVisible();
    await context.clearCookies({ name: "cm_access" });
    await context.clearCookies({ name: "cm_refresh" });
    await context.setOffline(false);
    await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toBeVisible({ timeout: 40_000 });
    await expect(page).toHaveURL(new RegExp(`/conferences/${conf.id}/check-in$`));
  });

  test("the desk's live numbers return after signing in again in another tab", async ({ page, context }) => {
    await openDesk(page);
    let tries = 0;
    await page.route("**/api/conferences/*/live", async (route) => {
      if (tries++ > 0) return route.continue();
      await context.clearCookies({ name: "cm_access" });
      await context.clearCookies({ name: "cm_refresh" });
      return route.fulfill({ status: 401, json: { code: "NOT_AUTHENTICATED" } });
    });
    await page.reload();
    await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toBeVisible({ timeout: 15_000 });
    const other = await context.newPage();
    await context.clearCookies({ name: "cm_who" });
    await signIn(other);
    await other.close();
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.locator('[data-tour="ci-progress"]')).toContainText("0 / 0", { timeout: 40_000 });
  });

  test("signing out warns about scans not sent yet, and keeps them", async ({ page }) => {
    const { ticket, field } = await openDesk(page);
    await page.route("**/api/graphql", (route) =>
      route.request().postData()?.includes("mutation CheckIn")
        ? route.fulfill({ json: { data: { checkIn: { __typename: "UserError", code: "RATE_LIMITED" } } } })
        : route.continue(),
    );
    await field.fill(ticket);
    await field.press("Enter");
    await expect(page.getByText("1 waiting to sync")).toBeVisible();

    const openSignOut = async () => {
      await page.locator('[data-tour="nav-account"]').click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
    };
    await openSignOut();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("1 ticket scan");
    await dialog.getByRole("button", { name: "Close" }).first().click();
    await expect(page.getByText("1 waiting to sync")).toBeVisible();

    await openSignOut();
    await dialog.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/en$/);
    const left = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const open = indexedDB.open("cm-checkin");
          open.onsuccess = () => {
            const count = open.result.transaction("queue").objectStore("queue").count();
            count.onsuccess = () => resolve(count.result);
          };
        }),
    );
    expect(left).toBeGreaterThan(0);
  });
});
