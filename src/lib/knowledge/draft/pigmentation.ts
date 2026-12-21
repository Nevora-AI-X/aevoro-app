import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { uv: "sunscreen_aging_rct_2013", pih: "pih_statpearls", mel: "melasma_statpearls", tint: "tinted_sunscreen_review", photo: "photoaging_review_2001", sens: "sensitive_skin_2017" };

export const pigmentation: KnowledgeModule = {
  key: "pigmentation",
  version: 1,
  title: "Spots and uneven pigmentation",
  signs: ["spots_pigmentation"],
  status: "draft",
  statements: [
    // What the scanner saw: feature words (A).
    client("pig_f_small_spots", "visible_features", "small, separate darker spots", "reference_text", [R.pih]),
    client("pig_f_larger_patches", "visible_features", "larger darker patches", "reference_text", [R.mel]),
    client("pig_f_freckle_like", "visible_features", "small freckle-like spots", "reference_text", [R.photo]),
    client("pig_f_blemish_sites", "visible_features", "flat marks where blemishes appear to have been", "reference_text", [R.pih]),

    // Skin science (B): general, never "measured in your skin".
    client("pig_mech", "mechanism", "In skin generally, colour comes from melanin, a pigment made by cells called melanocytes in the outer layer. Sunlight, visible light and inflammation can signal these cells to make more pigment, which can collect unevenly and show as spots or patches. This scan sees colour on the surface; it cannot tell how deep pigment sits.", "reference_text", [R.pih, R.mel]),
    client("pig_mech_blemish", "mechanism", "In skin generally, a blemish or irritation can leave a flat mark behind as the skin calms down. These marks often fade slowly over weeks to months, and more slowly with ongoing sun exposure.", "reference_text", [R.pih], { when: { features: ["marks_at_blemish_sites"] } }),

    // Everyday impact (C): possible, not confirmed.
    client("pig_day_makeup", "daily_impact", "Spots or patches on {where} may mean you reach for more concealer or a heavier base to even out your tone.", "expert_opinion", [R.tint], { slot: "makeup" }),
    client("pig_day_sun", "daily_impact", "Areas with visible pigment may look darker after time in the sun, so they can be a reason to plan sun protection for {where} on days outdoors.", "rct", [R.uv, R.tint], { slot: "sun" }),
    client("pig_day_maint", "daily_impact", "Pigment usually changes slowly, so it may help to compare progress over several months rather than day to day.", "reference_text", [R.pih], { slot: "maintenance" }),

    // Possible contributing factors (D): commonly linked, never stated as the cause.
    client("pig_x_uv", "factors", "Unprotected sun exposure is commonly linked with new pigment and with existing spots looking darker. It may be worth reviewing how often you are in direct sun.", "rct", [R.uv, R.photo], { topic: "uv" }),
    client("pig_x_sunscreen", "factors", "Applying sunscreen on some days but not others, or not reapplying outdoors, may let pigment build up over time. Your routine on this is worth reviewing with your therapist.", "rct", [R.uv], { topic: "sunscreen" }),
    client("pig_x_blemishes", "factors", "Flat marks can follow earlier blemishes or irritation, especially in deeper skin tones. This may be worth discussing if you have had breakouts in these areas.", "reference_text", [R.pih], { topic: "past_blemishes" }),
    client("pig_x_hormonal", "factors", "Hormonal changes, for example during pregnancy or with some contraceptives, are commonly linked with patches on the cheeks, forehead and upper lip. This can only be explored in consultation; a photo cannot show it.", "reference_text", [R.mel], { topic: "hormonal", when: { features: ["larger_patches"] } }),
    client("pig_x_irritation", "factors", "Skin that is often irritated, for example by harsh scrubs or strong products, may be more likely to leave darker marks. Your current products are worth reviewing.", "reference_text", [R.pih, R.sens], { topic: "irritation" }),
    client("pig_x_visible_light", "factors", "In some people, visible light as well as UV may deepen pigment. Tinted sunscreens are designed to also filter some visible light.", "reference_text", [R.tint], { topic: "sunscreen", when: { features: ["larger_patches"] } }),

    // Consultation questions (E).
    client("pig_q_sunscreen", "questions", "Do you apply sunscreen every morning, and do you reapply when you are outdoors for a long time?", "rct", [R.uv], { topic: "sunscreen" }),
    client("pig_q_change", "questions", "Have these spots or patches appeared recently, or changed in size or colour?", "reference_text", [R.pih]),
    client("pig_q_blemishes", "questions", "Did any of these marks follow a blemish, a scratch or irritation?", "reference_text", [R.pih], { topic: "past_blemishes" }),
    client("pig_q_hormonal", "questions", "Have you noticed any change in these patches with pregnancy, contraception or other hormonal changes?", "reference_text", [R.mel], { topic: "hormonal", when: { features: ["larger_patches"] } }),

    // Care focus (F).
    client("pig_care", "home_care", "Daily broad-spectrum sun protection is the foundation for any pigment concern. Your therapist can advise whether a gentle brightening product suits your skin, introduced slowly.", "rct", [R.uv, R.pih]),
    staff("pig_tx", "treatment_considerations", "Pigment care starts with consistent photoprotection (consider tinted, iron-oxide sunscreens where patches are present). Assess Fitzpatrick type and history of post-inflammatory hyperpigmentation before any procedure: heat- or injury-based treatments can worsen pigment in susceptible skin. No procedure is selected from the scan alone.", "reference_text", [R.pih, R.mel, R.tint]),
    staff("pig_diff", "differentials", "Symmetrical patches on cheeks, forehead or upper lip may fit melasma; marks at blemish sites may fit post-inflammatory hyperpigmentation; small sun-exposed spots may fit solar lentigines. These are possibilities to assess, not findings.", "reference_text", [R.mel, R.pih], { when: { minGrade: 2 } }),
    staff("pig_ref", "referral", "Refer for medical assessment any pigmented mark that is new, changing, irregular in edge or colour, bleeding, or unlike the client's other marks.", "reference_text", [R.pih]),
  ],
};
