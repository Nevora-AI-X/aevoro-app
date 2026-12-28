import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { BackupStatus } from "./backup-status";
import { Clinics } from "./content";

export const metadata: Metadata = { title: "Clinics" };

export default function AdminHome() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Admin</Eyebrow>
        <PageTitle>Clinics</PageTitle>
        <p className="max-w-2xl text-muted">
          Add a clinic after it has bought. Only the clinics on this list can use the professional side of AEVORO.
        </p>
      </div>
        <BackupStatus />
      <Clinics />
    </div>
  );
}
