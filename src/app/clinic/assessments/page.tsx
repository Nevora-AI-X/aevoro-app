import type { Metadata } from "next";
import { StaffAssessment } from "./content";

export const metadata: Metadata = { title: "Skin analysis" };

export default function StaffAssessmentPage() {
  return <StaffAssessment />;
}
