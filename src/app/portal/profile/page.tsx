import type { Metadata } from "next";
import { ProfileContent } from "./content";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return <ProfileContent />;
}
