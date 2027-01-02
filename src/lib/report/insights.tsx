import { pdf } from "@react-pdf/renderer";
import { interpretAssessment } from "@/lib/interpret/load";
import { buildPlan, insightsAreDraft } from "@/lib/plan/build";
import { topicsFrom } from "@/lib/questionnaire/select";
import { safeName } from "@/lib/report/file-name";
import { createClient } from "@/lib/supabase/client";
import { DermDocument, type DermMode } from "./derm-document";
import { readyFonts } from "./font-cache";

/**
 * The "skin & lifestyle insights" PDF for one assessment. It isn't sealed or kept, so the viewer's own
 * browser makes it, from what row-level security lets them read: the stored findings, the client's
 * answers and the professional's saved Top 5. That also keeps this long document out of the server
 * functions, whose computing time is limited. Staff may download either mode, drafts included,
 * marked DRAFT. Clients get the client mode only once every block it uses is approved.
 */
export async function insightsPdf(id: string, requested: DermMode) {
  const supabase = createClient();
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  const { data: a } = await supabase
    .from("skin_assessments")
    .select("id, customer_id, status, report_number, full_name_at_assessment, age_at_assessment, assessed_at, is_demo")
    .eq("id", id)
    .maybeSingle();
  if (!a || a.status !== "completed") throw new Error("Not found");
  const viewer = a.customer_id === userId ? "customer" : "staff";
  const mode: DermMode = viewer === "staff" ? requested : "client";
  if (viewer === "staff") {
    // Every record a professional opens is audited; refused if the client no longer shares it.
    const { error } = await supabase.rpc("log_customer_view", { p_customer: a.customer_id, p_page: `insights-${mode}` });
    if (error) throw new Error("Not found");
  }

  const [{ answers, result }, { data: customer }, { data: saved }] = await Promise.all([
    interpretAssessment(supabase, id),
    supabase.from("customers").select("customer_code").eq("id", a.customer_id).maybeSingle(),
    supabase.from("action_plans").select("items, created_at").eq("assessment_id", id).order("version", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const plan = buildPlan({ result, answers, topics: topicsFrom(answers) });
  if (viewer === "customer" && insightsAreDraft(result, plan)) throw new Error("Not found");

  await readyFonts();
  const blob = await pdf(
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
  ).toBlob();
  const kind = mode === "therapist" ? "therapist sheet" : "skin insights";
  return new File([blob], `AEVORO ${kind} - ${safeName(a.full_name_at_assessment)} - ${a.report_number}.pdf`, { type: "application/pdf" });
}
