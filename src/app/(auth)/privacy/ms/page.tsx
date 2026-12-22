import type { Metadata } from "next";
import { PrivacyNotice } from "@/components/notice";

export const metadata: Metadata = { title: "Notis privasi" };

export default function PrivacyPageMalay() {
  return <PrivacyNotice lang="ms" />;
}
