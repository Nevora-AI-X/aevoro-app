import type { Metadata } from "next";
import { AssessmentContent } from "./content";

export const metadata: Metadata = { title: "Skin analysis" };

export default function AssessmentPage() {
  return <AssessmentContent />;
}
