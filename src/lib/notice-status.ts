import { NOTICE_VERSION } from "./options";
import { createClient } from "./supabase/client";

/** Whether the customer has read the current privacy notice and agreed to the overseas transfer. Needed for a new analysis. */
export async function noticeAccepted(customerId: string) {
  const supabase = createClient();
  const [read, transfer] = await Promise.all([
    supabase.from("notice_acknowledgements").select("id").eq("customer_id", customerId).eq("notice_version", NOTICE_VERSION).maybeSingle(),
    supabase.from("current_consents").select("granted").eq("customer_id", customerId).eq("consent_type", "overseas_transfer").maybeSingle(),
  ]);
  return Boolean(read.data) && transfer.data?.granted === true;
}
