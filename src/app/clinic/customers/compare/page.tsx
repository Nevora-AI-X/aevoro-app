import type { Metadata } from "next";
import { StaffCompare } from "./content";

export const metadata: Metadata = { title: "Compare analyses" };

export default function StaffComparePage() {
  return <StaffCompare />;
}
