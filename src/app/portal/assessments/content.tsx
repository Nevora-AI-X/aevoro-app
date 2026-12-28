"use client";

import { notFound } from "next/navigation";
import { AssessmentDetail } from "@/components/assessment-detail";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const AssessmentContent = live(async (query) => {
  const { customer } = await requireCustomer();
  const id = query.id ?? "";
  if (!UUID.test(id)) notFound();
  // Row-level security returns nothing unless this assessment is the signed-in customer's.
  const supabase = createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a || a.customer_id !== customer.id) notFound();
  return <AssessmentDetail id={id} viewer="customer" customerCode={customer.customer_code} isNew={query.new === "1"} answered={query.answered === "1"} />;
}, "Loading your analysis…");
