import { expect, test } from "@playwright/test";

// Sign-in, codes and resets are limited per visitor address. The website passes requests on to the API, so it
// must tell the API the visitor's real address, not whatever the visitor wrote in X-Forwarded-For.
// Password reset for an unknown address is used here: it sends nothing and no other test uses it.
const ALLOWED = 5 * Number(process.env.RATE_LIMIT_SCALE ?? 1);

test("a made-up X-Forwarded-For address does not get its own limit", async ({ request }) => {
  const { csrfToken } = (await (await request.get("/api/auth/csrf")).json()) as { csrfToken: string };
  const codes: string[] = [];
  for (let i = 0; i <= ALLOWED; i++) {
    const res = await request.post("/api/graphql", {
      headers: { "X-CSRF-Token": csrfToken, "X-Forwarded-For": `203.0.113.${i % 250}, 198.51.100.${i % 250}` },
      data: {
        query: `mutation { forgotPassword(email: "nobody@example.com") { __typename ... on UserError { code } } }`,
      },
    });
    codes.push(((await res.json()) as { data: { forgotPassword: { code?: string } } }).data.forgotPassword.code ?? "sent");
  }
  expect(codes).toContain("RATE_LIMITED");
});
