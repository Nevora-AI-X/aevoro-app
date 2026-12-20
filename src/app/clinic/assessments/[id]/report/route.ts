import { downloadReport } from "@/lib/report/download";
import { createClient } from "@/lib/supabase/server";

/** A client's PDF report, for clinic staff. Every download is audited. */
export async function GET(_request: Request, ctx: RouteContext<"/clinic/assessments/[id]/report">) {
  const { id } = await ctx.params;
  return downloadReport(id, async (customerId) => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("log_customer_view", { p_customer: customerId, p_page: "report pdf" });
    return !error;
  });
}
