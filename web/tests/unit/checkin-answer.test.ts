import { describe, expect, it } from "vitest";

import { verdict } from "@/lib/checkin-answer";

const error = (code: string) => ({ __typename: "UserError" as const, code });

describe("check-in answers", () => {
  it("keeps a scan when nothing was decided about the ticket", () => {
    expect(verdict(undefined)).toBe("keep");
    for (const code of ["NOT_AUTHENTICATED", "SESSION_EXPIRED", "RATE_LIMITED", "CSRF_FAILED", "FORBIDDEN", "SOMETHING_NEW"]) {
      expect(verdict(error(code)), code).toBe("keep");
    }
  });

  it("drops a scan only when the server decided about it", () => {
    expect(verdict({ __typename: "CheckedIn", attendee: { name: "A" } })).toBe("sent");
    expect(verdict({ __typename: "AlreadyCheckedIn", checkedInAt: "2030-01-01T00:00:00Z", attendee: { name: "A" } })).toBe("sent");
    for (const code of ["NOT_FOUND", "REGISTRATION_INACTIVE", "CHECKIN_WAITLISTED", "CHECKIN_UNCONFIRMED"]) {
      expect(verdict(error(code)), code).toBe("refused");
    }
  });
});
