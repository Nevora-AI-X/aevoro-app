import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SkinCoach } from "@/components/skin-coach";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Skin Coach preview" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function Content({ params, searchParams }: PageProps<"/clinic/assessments/[id]/coach">) {
  const [, { id }, query] = await Promise.all([requireStaff(), params, searchParams]);
  if (!UUID.test(id)) notFound();
  // Every record a professional opens is audited; nothing shows if the client stopped sharing.
  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a) notFound();
  const { error } = await supabase.rpc("log_customer_view", { p_customer: a.customer_id, p_page: "coach" });
  if (error) notFound();
  return <SkinCoach id={id} staff question={typeof query.q === "string" ? query.q : ""} base={`/clinic/assessments/${id}/coach`} />;
}

export default function CoachPreviewPage(props: PageProps<"/clinic/assessments/[id]/coach">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
