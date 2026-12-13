// What a check-in answer means for a scan waiting on the desk.

export type CheckInAnswer =
  | { __typename: "CheckedIn"; attendee: { name: string } }
  | { __typename: "AlreadyCheckedIn"; checkedInAt: string; attendee: { name: string } }
  | { __typename: "UserError"; code: string }
  | null
  | undefined;

/** Answers that are about the ticket itself, so sending the scan again would not change them. */
const ABOUT_THE_TICKET = new Set(["NOT_FOUND", "REGISTRATION_INACTIVE", "CHECKIN_WAITLISTED", "CHECKIN_UNCONFIRMED"]);

/** "sent": checked in. "refused": the ticket is not accepted. "keep": nothing was decided (no connection, signed
 *  out, too many requests, anything unexpected), so the scan has to stay on the device. */
export function verdict(answer: CheckInAnswer): "sent" | "refused" | "keep" {
  if (!answer) return "keep";
  if (answer.__typename !== "UserError") return "sent";
  return ABOUT_THE_TICKET.has(answer.code) ? "refused" : "keep";
}
