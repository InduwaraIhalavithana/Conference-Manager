import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The pieces of the look that must live in ONE place (src/components/ui): the card surface, the progress bar,
 * the native select and the status pill. A copy pasted into a page makes the pages drift apart, so this test
 * fails when the same markup is written out again.
 */
const SRC = join(__dirname, "..", "..", "src");
const UI = join(SRC, "components", "ui") + sep;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}
const outsideUi = files(SRC).filter((f) => !f.startsWith(UI));
const read = (f: string) => readFileSync(f, "utf8");
const where = (re: RegExp) =>
  outsideUi.flatMap((f) =>
    read(f)
      .split("\n")
      .flatMap((line, i) => (re.test(line) ? [`${relative(SRC, f)}:${i + 1}`] : [])),
  );

describe("shared UI pieces", () => {
  it("has Card, Progress, Select and Badge in components/ui", () => {
    for (const name of ["card", "progress", "select", "badge"]) {
      expect(() => statSync(join(UI, `${name}.tsx`)), `ui/${name}.tsx`).not.toThrow();
    }
  });

  it("writes the card surface once (Card), not as 'rounded-2xl border bg-card'", () => {
    expect(where(/rounded-2xl border bg-card/)).toEqual([]);
  });

  it("draws progress bars with Progress, not a hand-written gradient bar", () => {
    expect(where(/bg-gradient-to-r from-(brand|emerald-500)/)).toEqual([]);
  });

  it("uses Select, not a native <select> styled in the page", () => {
    expect(where(/<select[\s>]/)).toEqual([]);
  });

  it("draws status pills with Badge, not a hand-written 'rounded-full ... py-0.5 text-xs font-semibold' span", () => {
    expect(where(/rounded-full[^"]*py-0\.5[^"]*text-xs[^"]*font-(semibold|bold)/)).toEqual([]);
  });
});
