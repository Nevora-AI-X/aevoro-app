import type { Metadata } from "next";
import { ClientRecord } from "./content";

export const metadata: Metadata = { title: "Client record" };

export default function ClientRecordPage() {
  return <ClientRecord />;
}
