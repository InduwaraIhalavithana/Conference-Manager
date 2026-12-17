import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

// "label-content-name-mismatch" (WCAG 2.5.3) is tagged wcag21a and experimental, so axe skips it unless asked for by name.
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const AXE_EXTRA_RULES = { "label-content-name-mismatch": { enabled: true } };

const PAGES = [
  "/en",
  "/si",
  "/ta",
  "/en/conferences",
  "/en/conferences?view=map",
  "/en/c/spike-colombo-tech-summit",
  "/en/about",
  "/en/contact",
  "/en/help",
  "/en/privacy",
  "/ta/terms",
  "/en/ticket/NO-SUCH-TICKET",
];

for (const theme of ["light", "dark"] as const) {
  for (const path of PAGES) {
    test(`${path} has no serious accessibility problems (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("cm_theme", t), theme);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // Let entrance animations finish so colours are measured at full opacity (looping ones never end).
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).options({ rules: AXE_EXTRA_RULES }).analyze();
      const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
    });
  }
}

// Signed-in pages: the throw-away organizer and admin made by api/scripts/e2e_account.py (CI sets all four variables).
const ORG = { email: process.env.E2E_ORGANIZER_EMAIL ?? "e2e.organizer@example.com", password: process.env.E2E_ORGANIZER_PASSWORD ?? "" };
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? "e2e.admin@example.com", password: process.env.E2E_ADMIN_PASSWORD ?? "" };

const ORGANIZER_PAGES = ["/dashboard", "/dashboard/conferences", "/dashboard/conferences/new", "/dashboard/check-in", "/dashboard/analytics", "/dashboard/settings", "/dashboard/help"];
const ADMIN_PAGES = ["/admin", "/admin/conferences", "/admin/organizers", "/admin/inbox", "/admin/activity", "/admin/system"];

const AREAS = [
  { name: "organizer", login: "/en/login", account: ORG, pages: ORGANIZER_PAGES },
  { name: "admin", login: "/en/admin/login", account: ADMIN, pages: ADMIN_PAGES },
] as const;

for (const area of AREAS) {
  test.describe(`${area.name} pages (signed in)`, () => {
    test.skip(!area.account.password, "Set the E2E_*_PASSWORD variables (see api/scripts/e2e_account.py).");
    let state: Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(area.login);
      await page.getByRole("textbox", { name: "Email address" }).fill(area.account.email);
      await page.getByRole("textbox", { name: "Password" }).fill(area.account.password);
      await page.locator("main").getByRole("button", { name: "Sign in" }).click();
      await expect(page).not.toHaveURL(/login/);
      if (area.name === "organizer") await makeUnreadNotification(page);
      state = await context.storageState();
      await context.close();
    });

    for (const lang of ["en", "si", "ta"]) {
      for (const theme of ["light", "dark"] as const) {
        for (const path of area.pages) {
          test(`/${lang}${path} has no serious accessibility problems (${theme})`, async ({ browser }) => {
            const context = await browser.newContext({ storageState: state, reducedMotion: "reduce" });
            const page = await context.newPage();
            await page.addInitScript((t) => localStorage.setItem("cm_theme", t), theme);
            await page.goto(`/${lang}${path}`);
            await expect(page.locator("main h1").first()).toBeVisible();
            await page.waitForLoadState("load");
            await page.evaluate(() =>
              Promise.all(
                document
                  .getAnimations()
                  .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
                  .map((a) => a.finished.catch(() => undefined)),
              ),
            );
            const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).options({ rules: AXE_EXTRA_RULES }).analyze();
            const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
            await context.close();
            expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
          });
        }
      }
    }
  });
}

/** The bell only shows a number (the visible text its name must contain) once there is something unread: register ten attendees. */
async function makeUnreadNotification(page: Page) {
  const gql = <T>(query: string, variables: Record<string, unknown>) =>
    page.evaluate(
      async ({ query, variables }) => {
        const csrf = document.cookie.split("; ").find((c) => c.startsWith("cm_csrf="))?.split("=")[1] ?? "";
        const res = await fetch("/api/graphql", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ query, variables }) });
        return (await res.json()).data as T;
      },
      { query, variables },
    );
  const created = await gql<{ createConference: { id: string; slug: string } }>(
    `mutation($i: ConferenceInput!) { createConference(input: $i) { ... on Conference { id slug } } }`,
    { i: { title: { en: `E2E A11y ${Date.now()}` }, startsAt: "2030-09-01T09:00:00+05:30", endsAt: "2030-09-01T17:00:00+05:30", city: "Galle", capacity: 20 } },
  );
  await gql(`mutation($id: ID!) { publishConference(id: $id) { __typename } }`, { id: created.createConference.id });
  // Ten registrations, so the badge shows "9+" (the longest visible text the bell's name has to contain).
  for (let n = 0; n < 10; n++) {
    await gql(
      `mutation($s: String!, $i: AttendeeInput!) { registerForConference(slug: $s, input: $i) { __typename } }`,
      { s: created.createConference.slug, i: { name: `A11y Alice ${n}`, email: `e2e-a11y-${Date.now()}-${n}@example.com`, lang: "EN" } },
    );
  }
  await page.goto("/en/dashboard");
  await expect(page.locator('[data-tour="nav-bell"]')).toContainText("9+");
}
