import { requireCustomer } from "@/lib/auth";
import { customerExport } from "@/lib/data-export";
import { attachmentHeader } from "@/lib/report/file-name";
import { createClient } from "@/lib/supabase/server";

/** The customer's own copy of their data, as a JSON file. */
export async function GET() {
  const { user, customer } = await requireCustomer();
  let copy;
  try {
    copy = await customerExport(await createClient(), customer, user.email);
  } catch (error) {
    console.error("Data copy could not be made", error instanceof Error ? error.message : "unknown error");
    return new Response("We couldn't prepare your data. Please try again in a minute.", { status: 503 });
  }
  return new Response(JSON.stringify(copy, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": attachmentHeader(`${customer.customer_code}-data.json`),
      "Cache-Control": "private, no-store",
    },
  });
}
