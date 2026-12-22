import "server-only";
import { NOTICE_VERSION } from "./options";
import { createClient } from "./supabase/server";

/** Whether the customer accepted the current privacy notice and the overseas transfer. Needed for a new analysis. */
export async function noticeAccepted(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("current_consents")
    .select("consent_type, granted, notice_version")
    .eq("customer_id", customerId)
    .in("consent_type", ["privacy_notice", "overseas_transfer"]);
  const rows = data ?? [];
  return (
    rows.some((c) => c.consent_type === "privacy_notice" && c.granted && c.notice_version === NOTICE_VERSION) &&
    rows.some((c) => c.consent_type === "overseas_transfer" && c.granted)
  );
}
