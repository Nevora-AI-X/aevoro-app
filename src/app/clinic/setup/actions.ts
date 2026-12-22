"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { beginTotp, finishTotp, type Enrollment } from "@/lib/two-step";
import type { FormState } from "@/lib/validation";

export async function startStaffTotp(): Promise<Enrollment> {
  await requireStaff({ setup: true });
  return beginTotp();
}

export async function confirmStaffTotp(_prev: FormState, form: FormData): Promise<FormState> {
  const { staff } = await requireStaff({ setup: true });
  const result = await finishTotp(form);
  if (result.errors) return result;
  redirect(staff.role === "super_admin" ? "/admin" : "/clinic");
}
