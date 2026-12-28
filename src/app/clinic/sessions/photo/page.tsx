import type { Metadata } from "next";
import { PhotoContent } from "./content";

export const metadata: Metadata = { title: "Clinic photo" };

export default function ClinicPhotoPage() {
  return <PhotoContent />;
}
