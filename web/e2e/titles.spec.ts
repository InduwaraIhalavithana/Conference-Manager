import { expect, test } from "@playwright/test";

const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? "e2e.admin@example.com", password: process.env.E2E_ADMIN_PASSWORD ?? "" };

// The word each language puts in an admin page's title, and the 404 title (messages/*.json: admin_title, not_found_title).
const ADMIN_WORD = { en: "Admin", si: "පරිපාලනය", ta: "நிர்வாகம்" } as const;
const OVERVIEW_WORD = { en: "Administration", si: "පරිපාලනය", ta: "நிர்வாகம்" } as const;
const NOT_FOUND = { en: "Page not found", si: "පිටුව හමු නොවීය", ta: "பக்கம் கிடைக்கவில்லை" } as const;
const ADMIN_PAGES = ["/admin", "/admin/conferences", "/admin/organizers", "/admin/inbox", "/admin/activity", "/admin/system"];

for (const lang of ["en", "si", "ta"] as const) {
  test(`the 404 page title says it was not found (${lang})`, async ({ page }) => {
    const response = await page.goto(`/${lang}/no-such-page-at-all`);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(new RegExp(NOT_FOUND[lang]));
  });
}

test.describe("admin page titles", () => {
  test.skip(!ADMIN.password, "Set E2E_ADMIN_PASSWORD (see api/scripts/e2e_account.py).");

  test("every admin page title is marked as admin, in every language", async ({ page }) => {
    await page.goto("/en/admin/login");
    await page.getByRole("textbox", { name: "Email address" }).fill(ADMIN.email);
    await page.getByRole("textbox", { name: "Password" }).fill(ADMIN.password);
    await page.locator("main").getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/login/);
    for (const lang of ["en", "si", "ta"] as const) {
      for (const path of ADMIN_PAGES) {
        await page.goto(`/${lang}${path}`);
        await expect(page.locator("main h1").first()).toBeVisible();
        // The overview page is already titled "Administration"; the others carry the admin word after the page name.
        const expected = path === "/admin" ? OVERVIEW_WORD[lang] : ` · ${ADMIN_WORD[lang]} · `;
        await expect(page, `${lang}${path}`).toHaveTitle(new RegExp(expected));
      }
    }
  });
});
