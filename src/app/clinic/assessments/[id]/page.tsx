import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssessmentDetail } from "@/components/assessment-detail";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Skin analysis" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function StaffAssessment({ params }: { params: PageProps<"/clinic/assessments/[id]">["params"] }) {
  const [, { id }] = await Promise.all([requireStaff(), params]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a) notFound();
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: a.customer_id, p_page: "analysis" });
  if (denied) notFound();
  const { data: customer } = await supabase.from("customers").select("customer_code").eq("id", a.customer_id).maybeSingle();
  return <AssessmentDetail id={id} viewer="staff" customerCode={customer?.customer_code ?? ""} />;
}

export default function StaffAssessmentPage(props: PageProps<"/clinic/assessments/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading the analysis…</p>}>
      <StaffAssessment params={props.params} />
    </Suspense>
  );
}
