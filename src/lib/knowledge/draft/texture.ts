import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { gl: "acne_guideline_2024", dry: "dry_skin_barrier_2018", photo: "photoaging_review_2001", pores: "pores_review_2016", uv: "sunscreen_aging_rct_2013" };

export const texture: KnowledgeModule = {
  key: "texture",
  version: 1,
  title: "Uneven surface texture",
  signs: ["texture"],
  status: "draft",
  statements: [
    client("tex_f_rough", "visible_features", "a rough-looking surface", "reference_text", [R.dry]),
    client("tex_f_bumps", "visible_features", "small bumps under the surface", "guideline", [R.gl]),
    client("tex_f_indented", "visible_features", "small indented marks", "guideline", [R.gl]),
    client("tex_f_uneven", "visible_features", "an uneven surface", "reference_text", [R.photo]),

    client("tex_mech", "mechanism", "In skin generally, a smooth surface depends on old cells shedding evenly and the surface staying comfortable. Dryness, blocked pores, past blemishes and sun-related changes can all make the surface look less even.", "reference_text", [R.dry, R.photo]),
    client("tex_mech_indented", "mechanism", "Indented marks can follow earlier blemishes that healed with a small dip in the skin. They usually change little with home care.", "guideline", [R.gl], { when: { features: ["indented_marks"] } }),

    client("tex_day_makeup", "daily_impact", "Foundation may sit unevenly over textured areas on {where}.", "expert_opinion", [R.photo], { slot: "makeup" }),
    client("tex_day_touch", "daily_impact", "Rough or bumpy areas may be tempting to scrub or pick at, which can irritate the skin further.", "expert_opinion", [R.gl], { slot: "maintenance" }),

    client("tex_x_dry", "factors", "A dry surface can look and feel rough. Your moisturising routine may be worth reviewing.", "reference_text", [R.dry], { topic: "moisturising" }),
    client("tex_x_congestion", "factors", "Blocked pores can show as small bumps. Heavy products may be worth reviewing.", "guideline", [R.gl, R.pores], { topic: "heavy_products", when: { features: ["small_bumps"] } }),
    client("tex_x_blemish", "factors", "Earlier blemishes may have left small marks or dips.", "guideline", [R.gl], { topic: "past_blemishes", when: { features: ["indented_marks"] } }),
    client("tex_x_sun", "factors", "Long-term sun exposure is associated with a rougher surface texture.", "rct", [R.uv, R.photo], { topic: "uv" }),

    client("tex_q_exfoliate", "questions", "Do you exfoliate, and how: scrubs, acids, brushes or devices, and how often?", "expert_opinion", [R.dry], { topic: "product_suitability" }),
    client("tex_q_history", "questions", "Have you had breakouts in these areas in the past?", "guideline", [R.gl], { topic: "past_blemishes" }),

    client("tex_care", "home_care", "Gentle cleansing, regular moisturising and daily sunscreen are the base. Your therapist can advise whether a mild exfoliant suits you, used no more than a few times a week.", "reference_text", [R.dry, R.uv]),
    staff("tex_tx", "treatment_considerations", "Indented scarring may suit professional resurfacing or microneedling only after assessment: skin must be free of active inflammation, infection and recent isotretinoin, and healing history must be checked. Never selected from the scan.", "guideline", [R.gl]),
  ],
};
