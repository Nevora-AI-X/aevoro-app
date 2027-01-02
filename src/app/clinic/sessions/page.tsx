import type { Metadata } from "next";
import { VisitContent } from "./content";

export const metadata: Metadata = { title: "Treatment visit" };

export default function VisitPage() {
  return <VisitContent />;
}
