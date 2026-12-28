import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { ClientList } from "./content";

export const metadata: Metadata = { title: "Clients" };

export default function ClinicHome() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Clinic</Eyebrow>
        <PageTitle>Clients</PageTitle>
      </div>
      <ClientList />
    </div>
  );
}
