import type { Metadata } from "next";
import Link from "next/link";
import { ClinicAccess } from "./content";

export const metadata: Metadata = { title: "Clinic access" };

export default function AdminClinicPage() {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin" className="self-start text-sm text-muted underline-offset-4 hover:text-ink hover:underline">
        ← All clinics
      </Link>
      <ClinicAccess />
    </div>
  );
}
