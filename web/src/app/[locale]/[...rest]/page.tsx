import { notFound } from "next/navigation";

// Any address no other page claims: without this, Next shows its own bare English 404 instead of ours.
export default function UnknownPage() {
  notFound();
}
