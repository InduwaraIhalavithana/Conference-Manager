import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");

// client-address.cjs reaches into Node's http module and depends on how Next.js uses it (see the file).
// This is the Next.js version it was last checked against. When Dependabot or an upgrade changes it, this test
// fails on purpose: run e2e/rate-limit.spec.ts and e2e/fixes.spec.ts (300 live streams) against the new Next.js,
// then change the number here.
const NEXT_VERSION_CHECKED = "16.5.0";

describe("client-address.cjs", () => {
  it("was checked against the Next.js version in package.json", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(pkg.dependencies.next).toBe(NEXT_VERSION_CHECKED);
  });

  it("replaces a made-up X-Forwarded-For and lifts the 256-connection cap", () => {
    const probe = `
      const http = require("node:http");
      const server = http.createServer((req, res) => res.end(String(req.headers["x-forwarded-for"])));
      server.listen(0, "127.0.0.1", () => {
        const agent = new http.Agent({ keepAlive: true });
        agent.maxSockets = 256;
        http.get({ port: server.address().port, host: "127.0.0.1", agent, headers: { "x-forwarded-for": "203.0.113.9" } }, (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => {
            console.log(JSON.stringify({ seen: body, maxSockets: String(agent.maxSockets), timeout: agent.options.timeout }));
            agent.destroy();
            server.close();
          });
        });
      });`;
    const out = execFileSync(process.execPath, ["--require", join(root, "client-address.cjs"), "-e", probe], {
      encoding: "utf8",
      timeout: 20_000,
    });
    const result = JSON.parse(out) as { seen: string; maxSockets: string; timeout: number };
    expect(result.seen).toBe("127.0.0.1"); // the connection's address, not the one the visitor wrote
    expect(result.maxSockets).toBe("Infinity");
    expect(result.timeout).toBe(30_000);
  });
});
