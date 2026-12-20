import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComparePicker } from "@/components/compare-page";
import { Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Compare analyses" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pick = (v: string | string[] | undefined) => (typeof v === "string" && UUID.test(v) ? v : undefined);

async function StaffCompare({ params, searchParams }: PageProps<"/clinic/customers/[id]/compare">) {
  const [, { id }, query] = await Promise.all([requireStaff(), params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: id, p_page: "compare" });
  if (denied) notFound();
  const { data: profile } = await supabase.from("current_profiles").select("full_name").eq("customer_id", id).maybeSingle();
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Compare analyses</Eyebrow>
        <PageTitle>{profile?.full_name ?? "Client"}</PageTitle>
        <Link href={`/clinic/customers/${id}`} className="inline-block text-action underline-offset-4 hover:underline">
          Back to the client record
        </Link>
      </div>
      <ComparePicker
        customerId={id}
        a={pick(query.a)}
        b={pick(query.b)}
        formAction={`/clinic/customers/${id}/compare`}
        hrefFor={(x) => `/clinic/assessments/${x}`}
      />
    </div>
  );
}

export default function StaffComparePage(props: PageProps<"/clinic/customers/[id]/compare">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <StaffCompare {...props} />
    </Suspense>
  );
}
