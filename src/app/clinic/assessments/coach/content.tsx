"use client";

import { notFound } from "next/navigation";
import { SkinCoach } from "@/components/skin-coach";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const Content = live(async (query) => {
  await requireStaff();
  const id = query.id ?? "";
  if (!UUID.test(id)) notFound();
  // Every record a professional opens is audited; nothing shows if the client stopped sharing.
  const supabase = createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a) notFound();
  const { error } = await supabase.rpc("log_customer_view", { p_customer: a.customer_id, p_page: "coach" });
  if (error) notFound();
  return <SkinCoach id={id} staff question={typeof query.q === "string" ? query.q : ""} base={`/clinic/assessments/coach`} />;
}, "Loading…");
