"use client";

import { notFound } from "next/navigation";
import { AssessmentDetail } from "@/components/assessment-detail";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const StaffAssessment = live(async (query) => {
  await requireStaff();
  const id = query.id ?? "";
  if (!UUID.test(id)) notFound();
  const supabase = createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a) notFound();
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: a.customer_id, p_page: "analysis" });
  if (denied) notFound();
  const { data: customer } = await supabase.from("customers").select("customer_code").eq("id", a.customer_id).maybeSingle();
  return <AssessmentDetail id={id} viewer="staff" customerCode={customer?.customer_code ?? ""} />;
}, "Loading the analysis…");
