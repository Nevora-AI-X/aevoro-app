import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { uv: "sunscreen_aging_rct_2013", pih: "pih_statpearls", photo: "photoaging_review_2001", dry: "dry_skin_barrier_2018", tint: "tinted_sunscreen_review" };

export const tone: KnowledgeModule = {
  key: "tone",
  version: 1,
  title: "Uneven tone and dullness",
  signs: ["evenness"],
  status: "draft",
  statements: [
    client("ton_f_blotchy", "visible_features", "a blotchy, uneven tone", "reference_text", [R.photo]),
    client("ton_f_darker", "visible_features", "areas darker than the surrounding skin", "reference_text", [R.pih]),
    client("ton_f_lighter", "visible_features", "areas lighter than the surrounding skin", "reference_text", [R.pih]),

    client("ton_mech", "mechanism", "In skin generally, an even tone depends on pigment being spread evenly and on a smooth surface that reflects light well. Sun exposure, past irritation and a rough or dry surface can all make tone look less even or duller.", "reference_text", [R.photo, R.pih]),

    client("ton_day_makeup", "daily_impact", "Uneven tone on {where} may lead to using more coverage to even it out.", "expert_opinion", [R.tint], { slot: "makeup" }),
    client("ton_day_maint", "daily_impact", "Tone can look different in different light, so comparing photos taken in similar light is the fairest way to follow change.", "expert_opinion", [R.photo], { slot: "maintenance" }),

    client("ton_x_uv", "factors", "Sun exposure over time is commonly linked with uneven tone. Daily sunscreen is worth reviewing.", "rct", [R.uv, R.photo], { topic: "uv" }),
    client("ton_x_irritation", "factors", "Past irritation or blemishes can leave areas darker or lighter for a while.", "reference_text", [R.pih], { topic: "past_blemishes" }),
    client("ton_x_surface", "factors", "A dry or rough surface reflects light less evenly, which can make skin look duller.", "reference_text", [R.dry], { topic: "moisturising" }),

    client("ton_q_sun", "questions", "Do you use sunscreen every day, including on cloudy days and indoors near windows?", "rct", [R.uv], { topic: "sunscreen" }),
    client("ton_q_change", "questions", "Have any lighter or darker areas appeared recently or changed?", "reference_text", [R.pih]),

    client("ton_care", "home_care", "Daily sun protection and a steady moisturising routine are the base for a more even look. Your therapist can advise on gentle exfoliation if it suits your skin.", "rct", [R.uv, R.dry]),
    staff("ton_ref", "referral", "Refer for medical assessment: new white or very light patches, or any area that is changing, itchy or scaly.", "reference_text", [R.pih], { when: { features: ["lighter_than_surrounding"] } }),
  ],
};
