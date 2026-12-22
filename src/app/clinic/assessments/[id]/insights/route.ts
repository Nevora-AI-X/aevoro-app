import { requireStaff } from "@/lib/auth";
import { insightsPdf } from "@/lib/report/insights";

/** Skin & lifestyle insights for clinic staff: ?mode=client previews what the client will get. */
export async function GET(request: Request, ctx: RouteContext<"/clinic/assessments/[id]/insights">) {
  await requireStaff();
  const { id } = await ctx.params;
  const mode = new URL(request.url).searchParams.get("mode") === "client" ? "client" : "therapist";
  return insightsPdf(id, "staff", mode);
}
