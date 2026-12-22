import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SkinCoach } from "@/components/skin-coach";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Skin Coach" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function Content({ params, searchParams }: PageProps<"/portal/assessments/[id]/coach">) {
  const [{ customer }, { id }, query] = await Promise.all([requireCustomer(), params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a || a.customer_id !== customer.id) notFound();
  return <SkinCoach id={id} staff={false} question={typeof query.q === "string" ? query.q : ""} base={`/portal/assessments/${id}/coach`} />;
}

export default function CoachPage(props: PageProps<"/portal/assessments/[id]/coach">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
