"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ComparePicker } from "@/components/compare-page";
import { Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pick = (v: string | string[] | undefined) => (typeof v === "string" && UUID.test(v) ? v : undefined);

export const StaffCompare = live(async (query) => {
  await requireStaff();
  const id = query.id ?? "";
  if (!UUID.test(id)) notFound();
  const supabase = createClient();
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: id, p_page: "compare" });
  if (denied) notFound();
  const { data: profile } = await supabase.from("current_profiles").select("full_name").eq("customer_id", id).maybeSingle();
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Compare analyses</Eyebrow>
        <PageTitle>{profile?.full_name ?? "Client"}</PageTitle>
        <Link href={`/clinic/customers?id=${id}`} className="inline-block text-action underline-offset-4 hover:underline">
          Back to the client record
        </Link>
      </div>
      <ComparePicker
        customerId={id}
        a={pick(query.a)}
        b={pick(query.b)}
        formAction="/clinic/customers/compare"
        recordId={id}
        hrefFor={(x) => `/clinic/assessments?id=${x}`}
      />
    </div>
  );
}, "Loading…");
