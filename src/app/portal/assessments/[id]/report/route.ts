import { downloadReport } from "@/lib/report/download";

/** The customer's own PDF report. */
export async function GET(_request: Request, ctx: RouteContext<"/portal/assessments/[id]/report">) {
  const { id } = await ctx.params;
  return downloadReport(id);
}
