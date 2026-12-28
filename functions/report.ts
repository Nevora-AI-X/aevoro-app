import "./pdf-font"; // first: the PDF library needs it while it loads
import { downloadReport } from "@/lib/report/download";
import { insightsPdf } from "@/lib/report/insights";
import { callerOf, json, serve } from "./shared";

serve(async (req) => {
  const caller = await callerOf(req);
  if (!caller) return json(401, { error: "sign_in" });
  const input = (await req.json().catch(() => ({}))) as { id?: unknown; kind?: unknown; mode?: unknown };
  const id = String(input.id ?? "");
  if (input.kind === "insights") return insightsPdf(caller.db, caller.id, id, input.mode === "client" ? "client" : "therapist");
  if (input.kind === "report" || input.kind === "prepare") return downloadReport(caller.db, caller.id, id, input.kind === "prepare");
  return json(400, { error: "kind" });
});
