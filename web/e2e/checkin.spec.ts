import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

const EMAIL = process.env.E2E_ORGANIZER_EMAIL ?? "e2e.organizer@example.com";
const PASSWORD = process.env.E2E_ORGANIZER_PASSWORD ?? "";

async function signIn(page: Page) {
  await page.goto("/en/login");
  await page.getByRole("textbox", { name: "Email address" }).fill(EMAIL);
  await page.getByRole("textbox", { name: "Password" }).fill(PASSWORD);
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard$/);
}

/** GraphQL from inside the signed-in page (same cookies and CSRF header as the app). */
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

async function publishedConference(page: Page): Promise<{ id: string; slug: string }> {
  const created = await gql<{ createConference: { id: string; slug: string } }>(
    page,
    `mutation($i: ConferenceInput!) { createConference(input: $i) { ... on Conference { id slug } } }`,
    { i: { title: { en: `E2E Desk ${Date.now()}` }, startsAt: "2030-06-01T09:00:00+05:30", endsAt: "2030-06-01T17:00:00+05:30", city: "Galle", capacity: 20 } },
  );
  await gql(page, `mutation($id: ID!) { publishConference(id: $id) { __typename } }`, { id: created.createConference.id });
  return created.createConference;
}

async function register(page: Page, slug: string, name: string): Promise<string> {
  const data = await gql<{ registerForConference: { ticketCode: string } }>(
    page,
    `mutation($s: String!, $i: AttendeeInput!) { registerForConference(slug: $s, input: $i) { ... on Registered { ticketCode } } }`,
    { s: slug, i: { name, email: `e2e-desk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`, lang: "EN" } },
  );
  return data.registerForConference.ticketCode;
}

/** A published conference with one (unconfirmed) registration, with its check-in desk open. */
async function openDesk(page: Page) {
  await signIn(page);
  const conf = await publishedConference(page);
  const ticket = await register(page, conf.slug, "Offline Olivia");
  await page.goto(`/en/dashboard/conferences/${conf.id}/check-in`);
  await expect(page.locator('[data-tour="ci-progress"]')).toContainText("0 / 0");
  return { conf, ticket, field: page.getByRole("textbox", { name: "Type a ticket code" }) };
}

/** Stands in for the server's answer to check-ins only; everything else still reaches it. */
async function answerCheckIns(page: Page, answer: Record<string, unknown>) {
  await page.route("**/api/graphql", (route) =>
    route.request().postData()?.includes("mutation CheckIn")
      ? route.fulfill({ json: { data: { checkIn: answer } } })
      : route.continue(),
  );
}

test.describe("check-in desk and analytics", () => {
  test.skip(!PASSWORD, "Set E2E_ORGANIZER_PASSWORD (see scripts/e2e_account.py)");
  test.slow();

  test("the desk answers typed codes, keeps scans offline and syncs them", async ({ page, context }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    const ticket = await register(page, conf.slug, "Offline Olivia");

    await page.goto(`/en/dashboard/conferences/${conf.id}/check-in`);
    await expect(page.getByRole("heading", { name: "Scan QR tickets" })).toBeVisible();
    await expect(page.getByText("Live", { exact: true })).toBeVisible();

    // Unconfirmed tickets are refused with a warning (the code from the email was never entered).
    const field = page.getByRole("textbox", { name: "Type a ticket code" });
    await field.fill(ticket.toLowerCase().replace(/(.{4})/, "$1-"));
    await field.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Ticket not accepted" })).toContainText("confirmation email");

    await field.fill("NOSUCHTICKET");
    await field.press("Enter");
    // Wait for this code's own answer: the previous refusal is still on screen and would match too early.
    await expect(page.getByRole("status").filter({ hasText: "could not be found" })).toBeVisible();

    // Offline: the scan waits on the device, then goes through when the connection is back.
    await context.setOffline(true);
    await expect(page.getByText("Offline: scans are saved on this device")).toBeVisible();
    await field.fill(ticket);
    await field.press("Enter");
    await expect(page.getByText("1 waiting to sync")).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole("region", { name: "Not checked in" })).toContainText(ticket, { timeout: 15_000 });
    await expect(page.getByText("1 waiting to sync")).toHaveCount(0);

    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).slice(0, 3).join(" | ")}`)).toEqual([]);
  });

  test("a scan stays queued when the sign-in has ended, and is sent after signing in again", async ({ page, context }) => {
    const { conf, ticket, field } = await openDesk(page);
    await context.setOffline(true);
    await field.fill(ticket);
    await field.press("Enter");
    await expect(page.getByText("1 waiting to sync")).toBeVisible();
    await context.clearCookies();
    await context.setOffline(false);
    await page.waitForTimeout(3000);
    await expect(page.getByText("1 waiting to sync")).toBeVisible();

    await expect(page.getByRole("status").filter({ hasText: ticket })).toContainText("Sign in again");
    await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
    await page.getByRole("textbox", { name: "Email address" }).fill(EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(PASSWORD);
    await page.locator("main").getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(new RegExp(`/conferences/${conf.id}/check-in$`));
    // The unconfirmed ticket is refused by the server now, and stays listed until it is dismissed.
    const refused = page.getByRole("region", { name: "Not checked in" });
    await expect(refused).toContainText(ticket, { timeout: 15_000 });
    await expect(page.getByText("1 waiting to sync")).toHaveCount(0);
    await refused.getByRole("button", { name: "Dismiss" }).click();
    await expect(refused).toHaveCount(0);
  });

  test("a scan stays queued when the server says to slow down", async ({ page }) => {
    const { ticket, field } = await openDesk(page);
    await answerCheckIns(page, { __typename: "UserError", code: "RATE_LIMITED" });
    await field.fill(ticket);
    await field.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: ticket })).toContainText("sent again shortly");
    await page.getByRole("button", { name: "1 waiting to sync" }).click();
    await page.waitForTimeout(1500);
    await expect(page.getByText("1 waiting to sync")).toBeVisible();

    await page.unroute("**/api/graphql");
    await answerCheckIns(page, { __typename: "CheckedIn", attendee: { __typename: "Attendee", id: "1", name: "Offline Olivia", checkedInAt: new Date().toISOString() } });
    await page.getByRole("button", { name: "1 waiting to sync" }).click();
    await expect(page.getByText("1 offline scan synced")).toBeVisible();
    await expect(page.getByText("1 waiting to sync")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Welcome, Offline Olivia" })).toBeVisible();
  });

  test("the live numbers come back after the access token has expired", async ({ page, context }) => {
    await openDesk(page);
    // The first try at the stream arrives after the access token ran out; a browser never retries a 401 by itself.
    let tries = 0;
    await page.route("**/api/conferences/*/live", async (route) => {
      if (tries++ > 0) return route.continue();
      await context.clearCookies({ name: "cm_access" });
      return route.fulfill({ status: 401, json: { code: "NOT_AUTHENTICATED" } });
    });
    await page.reload();
    await expect(page.locator('[data-tour="ci-progress"]')).toContainText("0 / 0", { timeout: 15_000 });
  });

  test("the typed code box has room on a phone, in every language", async ({ page }) => {
    const { conf } = await openDesk(page);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of ["en", "si", "ta"]) {
      await page.goto(`/${locale}/dashboard/conferences/${conf.id}/check-in`);
      const form = page.locator('[data-tour="ci-typed"]');
      expect((await form.locator("input").boundingBox())?.width, locale).toBeGreaterThan(250);
      const spill = await form.locator("button").evaluate((b) => b.scrollWidth - b.clientWidth);
      expect(spill, locale).toBeLessThanOrEqual(0);
    }
  });

  test("the desk reopens offline and keeps scanning, after being opened from the dashboard", async ({ page, context }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    const ticket = await register(page, conf.slug, "Offline Olivia");
    // The usual way in: a click inside the site, not a fresh page load.
    await page.goto("/en/dashboard/check-in");
    await page.locator(`a[href$="/conferences/${conf.id}/check-in"]`).click();
    await expect(page.locator('[data-tour="ci-progress"]')).toContainText("0 / 0");
    // Wait until the worker has saved the desk and every file it loaded (a fixed wait could lose this race on CI).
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
    // Proves the service worker is offline too: otherwise this test would say nothing.
    expect(await page.evaluate(() => fetch("/_next/static/none.js").then(() => "answered", () => "offline"))).toBe("offline");
    const missing: string[] = [];
    page.on("requestfailed", (r) => r.url().includes("/_next/static/") && missing.push(r.url()));
    await page.reload();
    const field = page.getByRole("textbox", { name: "Type a ticket code" });
    await field.fill(ticket);
    await field.press("Enter");
    await expect(page.getByText("1 waiting to sync")).toBeVisible();
    expect(missing).toEqual([]);

    // Back online: nothing typed is lost, the waiting scan goes, and the sidebar returns.
    await field.fill("HALFTYPED");
    await context.setOffline(false);
    await expect(page.getByRole("region", { name: "Not checked in" })).toContainText(ticket, { timeout: 15_000 });
    await expect(page.getByRole("main").getByText("End-to-end tests")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("main").getByRole("link", { name: /E2E Desk/ })).toBeVisible();
    await expect(field).toHaveValue("HALFTYPED");
  });

  test("analytics show a conference and the overview", async ({ page }) => {
    await signIn(page);
    const conf = await publishedConference(page);
    await register(page, conf.slug, "Chart Person");
    await page.goto(`/en/dashboard/analytics?conference=${conf.id}`);
    await expect(page.getByRole("region", { name: "Registrations by day" }).locator(".recharts-wrapper")).toBeVisible();
    await expect(page.getByText("Seats filled")).toBeVisible();
    await page.getByRole("combobox", { name: "Conference" }).selectOption("");
    await expect(page.getByText("Sign-ups in the last 30 days").first()).toBeVisible();

    await page.waitForLoadState("load");
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).slice(0, 3).join(" | ")}`)).toEqual([]);
  });
});
