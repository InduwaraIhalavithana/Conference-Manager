import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

const load = (lang: string) => JSON.parse(readFileSync(join(__dirname, "..", "..", "messages", `${lang}.json`), "utf8")) as Record<string, string>;

describe("counts in English", () => {
  const t = createTranslator({ locale: "en", messages: load("en") });

  it("says '1 conference', not '1 conferences', and '0 conferences'", () => {
    expect(t("n_conferences", { count: 1 })).toBe("1 conference");
    expect(t("n_conferences", { count: 0 })).toBe("0 conferences");
    expect(t("n_conferences", { count: 2 })).toBe("2 conferences");
  });
});
