"use client";

import { redirect } from "next/navigation";
import { getCustomer, requireCompletedSignIn } from "@/lib/auth";
import { RegisterForm } from "./register-form";
import { live } from "@/components/live";

export const RegisterContent = live(async () => {
  await requireCompletedSignIn();
  const { user, customer } = await getCustomer();
  if (customer) redirect("/portal");
  return <RegisterForm email={user.email} />;
}, "Loading your account…");
