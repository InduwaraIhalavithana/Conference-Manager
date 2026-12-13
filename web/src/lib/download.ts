"use client";

import { fetchSignedIn } from "@/lib/graphql/client";

/** Saves a signed-in download, renewing an expired sign-in first (a plain link would save the error instead).
 *  The server's own file name is used when it sends one. False when it could not be fetched. */
export async function downloadFile(url: string, fallbackName: string): Promise<boolean> {
  const res = await fetchSignedIn(url).catch(() => null);
  if (!res?.ok) return false;
  const name = res.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/)?.[1] ?? fallbackName;
  const href = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  // Later, not now: some browsers read the file after the click has returned.
  window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
  return true;
}
