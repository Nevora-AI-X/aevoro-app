"use client";

import { notFound } from "next/navigation";
import { SkinCoach } from "@/components/skin-coach";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const Content = live(async (query) => {
  const { customer } = await requireCustomer();
  const id = query.id ?? "";
  if (!UUID.test(id)) notFound();
  const supabase = createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a || a.customer_id !== customer.id) notFound();
  return <SkinCoach id={id} staff={false} question={typeof query.q === "string" ? query.q : ""} base={`/portal/assessments/coach`} />;
}, "Loading…");
