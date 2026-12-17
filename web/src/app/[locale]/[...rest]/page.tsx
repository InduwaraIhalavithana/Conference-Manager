import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

// The title of the 404 page: metadata exported by not-found.tsx alone does not reach the tab.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("not_found_title") };
}

// Any address no other page claims: without this, Next shows its own bare English 404 instead of ours.
export default function UnknownPage() {
  notFound();
}
