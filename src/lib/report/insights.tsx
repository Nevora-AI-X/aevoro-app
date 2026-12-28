import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { interpretAssessment } from "@/lib/interpret/load";
import { buildPlan, insightsAreDraft } from "@/lib/plan/build";
import { topicsFrom } from "@/lib/questionnaire/select";
import { attachmentHeader } from "@/lib/report/file-name";
import { DermDocument, type DermMode } from "./derm-document";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;


/**
 * The "skin & lifestyle insights" PDF for one assessment, made on request from stored findings,
 * the client's answers and the professional's saved Top 5 (read with the viewer's row-level
 * security). Staff may download either mode, drafts included, marked DRAFT. Clients get the
 * client mode only once every block it uses is approved.
 */
export async function insightsPdf(supabase: SupabaseClient, userId: string, id: string, requested: DermMode) {
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const { data: a } = await supabase
    .from("skin_assessments")
    .select("id, customer_id, status, report_number, full_name_at_assessment, age_at_assessment, assessed_at, is_demo")
    .eq("id", id)
    .maybeSingle();
  if (!a || a.status !== "completed") return new Response("Not found", { status: 404 });
  const viewer = a.customer_id === userId ? "customer" : "staff";
  const mode: DermMode = viewer === "staff" ? requested : "client";
  if (viewer === "staff") {
    // Every record a professional opens is audited; refused if the client no longer shares it.
    const { error } = await supabase.rpc("log_customer_view", { p_customer: a.customer_id, p_page: `insights-${mode}` });
    if (error) return new Response("Not found", { status: 404 });
  }

  const [{ answers, result }, { data: customer }, { data: saved }] = await Promise.all([
    interpretAssessment(supabase, id),
    supabase.from("customers").select("customer_code").eq("id", a.customer_id).maybeSingle(),
    supabase.from("action_plans").select("items, created_at").eq("assessment_id", id).order("version", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const plan = buildPlan({ result, answers, topics: topicsFrom(answers) });
  if (viewer === "customer" && insightsAreDraft(result, plan)) return new Response("Not found", { status: 404 });

  const pdf = await renderToBuffer(
    <DermDocument
      mode={mode}
      meta={{
        fullName: a.full_name_at_assessment,
        age: a.age_at_assessment,
        customerCode: customer?.customer_code ?? "",
        reportNumber: a.report_number,
        assessedAt: a.assessed_at,
        isDemo: a.is_demo,
      }}
      interpretation={result}
      plan={plan}
      savedTop5={saved ? { items: saved.items as string[], savedAt: saved.created_at } : null}
    />,
  );
  const name = `AEVORO ${mode === "therapist" ? "therapist sheet" : "skin insights"} - ${a.full_name_at_assessment} - ${a.report_number}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(name),
      "Cache-Control": "private, no-store",
    },
  });
}
