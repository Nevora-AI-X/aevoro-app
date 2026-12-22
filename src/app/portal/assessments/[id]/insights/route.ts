import { requireCustomer } from "@/lib/auth";
import { insightsPdf } from "@/lib/report/insights";

/** The customer's own skin & lifestyle insights (only once the wording is approved). */
export async function GET(_request: Request, ctx: RouteContext<"/portal/assessments/[id]/insights">) {
  await requireCustomer();
  const { id } = await ctx.params;
  return insightsPdf(id, "customer", "client");
}
