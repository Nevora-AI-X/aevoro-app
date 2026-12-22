"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (form: FormData, name: string) => {
  const v = String(form.get(name) ?? "");
  return UUID.test(v) ? v : null;
};

/** Starts a draft quotation for a client, optionally tied to one analysis. */
export async function createQuote(form: FormData) {
  const { user } = await requireStaff();
  const customerId = id(form, "customer_id");
  if (!customerId) redirect("/clinic");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotations")
    .insert({ customer_id: customerId, assessment_id: id(form, "assessment_id"), prepared_by: user.id, quote_number: "pending" })
    .select("id")
    .single();
  if (error || !data) redirect(`/clinic/customers/${customerId}?quote=failed`);
  redirect(`/clinic/quotes/${data.id}`);
}

/** Adds a line from the clinic price list, at its current price. */
export async function addLine(form: FormData) {
  await requireStaff();
  const quoteId = id(form, "quotation_id");
  const priceId = id(form, "price_item_id");
  const quantity = Number(form.get("quantity"));
  if (!quoteId || !priceId || !(quantity > 0 && quantity <= 100)) return;
  const supabase = await createClient();
  const [{ data: price }, { data: last }] = await Promise.all([
    supabase.from("price_items").select("name, unit_price").eq("id", priceId).eq("active", true).maybeSingle(),
    supabase.from("quotation_items").select("line_no").eq("quotation_id", quoteId).order("line_no", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!price) return;
  await supabase.from("quotation_items").insert({
    quotation_id: quoteId,
    line_no: (last?.line_no ?? 0) + 1,
    price_item_id: priceId,
    description: price.name,
    quantity,
    unit_price: price.unit_price,
    suitability_confirmed: form.get("suitability_confirmed") === "on",
  });
  refresh();
}

/** The therapist confirms (or un-confirms) that a line suits this client. */
export async function setSuitability(form: FormData) {
  await requireStaff();
  const lineId = id(form, "line_id");
  if (!lineId) return;
  const supabase = await createClient();
  await supabase.from("quotation_items").update({ suitability_confirmed: form.get("confirmed") === "true" }).eq("id", lineId);
  refresh();
}

export async function removeLine(form: FormData) {
  await requireStaff();
  const lineId = id(form, "line_id");
  if (!lineId) return;
  const supabase = await createClient();
  await supabase.from("quotation_items").delete().eq("id", lineId);
  refresh();
}

export type IssueState = { message?: string };

/** Saves the draft's discount, validity and notes, then issues it. The database checks every rule. */
export async function issueQuote(_prev: IssueState, form: FormData): Promise<IssueState> {
  await requireStaff();
  const quoteId = id(form, "quotation_id");
  if (!quoteId) return { message: "We couldn't find this quotation." };
  const discount = Number(form.get("discount") || 0);
  const validUntil = String(form.get("valid_until") ?? "");
  const notes = String(form.get("notes") ?? "").trim().slice(0, 2000) || null;
  if (!(discount >= 0)) return { message: "The discount can't be negative." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return { message: "Set the date the quotation is valid until." };
  const supabase = await createClient();
  const saved = await supabase.from("quotations").update({ discount, valid_until: validUntil, notes }).eq("id", quoteId).eq("status", "draft");
  if (saved.error) return { message: "We couldn't save the quotation. Please try again." };
  const { error } = await supabase.from("quotations").update({ status: "issued" }).eq("id", quoteId);
  // The database explains what is missing (a current price, a confirmed item, the validity date).
  if (error) return { message: error.code === "P0001" ? error.message : "We couldn't issue the quotation. Please try again." };
  refresh();
  return {};
}
