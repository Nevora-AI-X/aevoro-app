import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssessmentDetail } from "@/components/assessment-detail";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Skin analysis" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function AssessmentContent({ params, searchParams }: PageProps<"/portal/assessments/[id]">) {
  const [{ customer }, { id }, query] = await Promise.all([requireCustomer(), params, searchParams]);
  if (!UUID.test(id)) notFound();
  // Row-level security returns nothing unless this assessment is the signed-in customer's.
  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a || a.customer_id !== customer.id) notFound();
  return <AssessmentDetail id={id} viewer="customer" customerCode={customer.customer_code} isNew={query.new === "1"} answered={query.answered === "1"} />;
}

export default function AssessmentPage(props: PageProps<"/portal/assessments/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your analysis…</p>}>
      <AssessmentContent {...props} />
    </Suspense>
  );
}
