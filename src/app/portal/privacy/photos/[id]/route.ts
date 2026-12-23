import { requireCustomer } from "@/lib/auth";
import { attachmentHeader } from "@/lib/report/file-name";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One of the customer's own photos, as a download. */
export async function GET(_request: Request, ctx: RouteContext<"/portal/privacy/photos/[id]">) {
  const [{ customer }, { id }] = await Promise.all([requireCustomer(), ctx.params]);
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const { data: image } = await (await createClient())
    .from("assessment_images")
    .select("storage_path, created_at")
    .eq("id", id)
    .eq("customer_id", customer.id)
    .maybeSingle();
  if (!image) return new Response("Not found", { status: 404 });
  const { data: file, error } = await createAdminClient().storage.from("assessment-images").download(image.storage_path);
  if (error) return new Response("We couldn't open this photo. Please try again.", { status: 503 });
  return new Response(file, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": attachmentHeader(`${customer.customer_code}-photo-${String(image.created_at).slice(0, 10)}.jpg`),
      "Cache-Control": "private, no-store",
    },
  });
}
