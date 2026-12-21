import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { xer: "xeroderma_statpearls", dry: "dry_skin_barrier_2018", sens: "sensitive_skin_2017" };

export const dryness: KnowledgeModule = {
  key: "dryness",
  version: 1,
  title: "Flaking and dry-looking skin",
  signs: ["flaking"],
  status: "draft",
  statements: [
    client("dry_f_flakes", "visible_features", "fine flakes on the surface", "reference_text", [R.xer]),
    client("dry_f_patches", "visible_features", "dry-looking patches", "reference_text", [R.xer]),

    client("dry_mech", "mechanism", "In skin generally, the outer layer works like a wall of cells held together by natural fats, which keeps water in and irritants out. When this layer is disrupted, skin can lose water faster and look flaky or feel tight. This scan sees flakes on the surface; it does not measure hydration or the skin barrier.", "reference_text", [R.xer, R.dry]),

    client("dry_day_morning", "daily_impact", "Flaky areas on {where} may feel tight after washing in the morning.", "reference_text", [R.xer], { slot: "morning" }),
    client("dry_day_makeup", "daily_impact", "Make-up may cling to dry patches on {where} and look uneven.", "expert_opinion", [R.xer], { slot: "makeup" }),
    client("dry_day_env", "daily_impact", "Air-conditioned rooms and long, hot showers may leave the skin feeling drier by the end of the day.", "reference_text", [R.xer], { slot: "day" }),

    client("dry_x_cleansing", "factors", "Harsh or foaming cleansers, very hot water and washing often can strip the skin's natural fats. Your cleansing routine is worth reviewing.", "reference_text", [R.xer, R.dry], { topic: "cleansing" }),
    client("dry_x_moisturise", "factors", "Skipping moisturiser, or using one that doesn't suit your skin, may leave dry areas without support.", "reference_text", [R.xer], { topic: "moisturising" }),
    client("dry_x_env", "factors", "Low humidity, air conditioning, wind and cold can all draw water from the skin.", "reference_text", [R.xer], { topic: "environment" }),
    client("dry_x_actives", "factors", "Exfoliating acids and retinoids can cause flaking when started or used too often. This may be worth reviewing if you use them.", "expert_opinion", [R.sens], { topic: "irritation" }),

    client("dry_q_tight", "questions", "Does your skin feel tight or itchy after cleansing?", "reference_text", [R.xer], { topic: "cleansing" }),
    client("dry_q_moist", "questions", "Do you use a moisturiser every day, and what kind?", "reference_text", [R.xer], { topic: "moisturising" }),
    client("dry_q_actives", "questions", "Are you using retinol, exfoliating acids or acne products at the moment?", "expert_opinion", [R.sens], { topic: "irritation" }),

    client("dry_care", "home_care", "A gentle, non-foaming cleanser, lukewarm water and a moisturiser applied while the skin is still slightly damp may help. Strong exfoliants are best paused until flaking settles, with your therapist's advice.", "reference_text", [R.xer, R.dry]),
    staff("dry_tx", "treatment_considerations", "Flaking or compromised skin is a reason to postpone resurfacing and microneedling. Restore comfort first; reassess at the next visit.", "reference_text", [R.dry]),
    staff("dry_ref", "referral", "Refer for medical assessment: scaly, itchy or red patches that persist despite gentle care, or flaking with cracks or weeping.", "reference_text", [R.xer], { when: { minGrade: 3 } }),
  ],
};
