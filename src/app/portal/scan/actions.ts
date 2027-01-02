import type { ScanRefusal,ScanResult } from "@/lib/assessments/scan-result";
import { sendScan } from "@/lib/assessments/send-scan";
import { requireCustomer } from "@/lib/auth";

const MESSAGES: Record<ScanRefusal, string> = {
  no_consent: "Photo processing consent is switched off. Turn it on in your privacy choices to analyse your skin.",
  no_transfer_consent: "Please accept the new privacy notice first. You'll find it on your dashboard.",
  no_storage_consent: "Saving photos is switched off. Turn it on in your privacy choices first.",
  deleting: "Your account is being deleted, so new analyses can't be started.",
  limit: "You've reached today's limit for skin analyses. Please try again tomorrow.",
  bad_image: "We couldn't read that photo. Please take a new one.",
  too_small: "That photo is too small. Please use the camera or a larger photo.",
  too_dark: "That photo is too dark. Face a window or a soft light and try again.",
  too_bright: "That photo has too much light. Move away from direct sun or strong lamps.",
  engine_unavailable: "The skin analysis isn't responding right now. Nothing was saved. Please try again in a few minutes.",
  photo_unsuitable:
    "The analysis couldn't see one clear, real face in this photo. Nothing was saved. Please take a new photo of your face only, facing the camera in even light.",
  monthly_limit: "You've used all your skin analyses for this month. You can run a new one from the 1st of next month.",
  ai_paused: "New skin analyses are paused for the moment. Nothing was saved. Please try again later.",
  save_failed: "We couldn't save your analysis. Nothing was saved. Please try again.",
  visit_closed: "This treatment record is closed, so no photo can be added to it.",
  not_shared: "This account doesn't share its record with a clinic.",
  age: "Enter your age in whole years, 18 or over.",
  visit: "This visit can't be found.",
  capture: "The photo didn't pass the checks. Please take it again.",
};

export async function submitScan(form: FormData): Promise<ScanResult> {
  await requireCustomer();
  return sendScan(form, MESSAGES, (id) => `/portal/assessments?id=${id}&new=1`);
}
