import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { gl: "acne_guideline_2024", diet: "low_gl_acne_rct_2007", whey: "whey_acne_2013", stress: "stress_acne_2003", pih: "pih_statpearls", pores: "pores_review_2016" };

export const blemishes: KnowledgeModule = {
  key: "blemishes",
  version: 1,
  title: "Blemishes and breakouts",
  signs: ["breakouts"],
  status: "draft",
  statements: [
    client("blm_f_blackheads", "visible_features", "small dark plugs in the pores (blackheads)", "guideline", [R.gl]),
    client("blm_f_closed", "visible_features", "small skin-coloured bumps", "guideline", [R.gl]),
    client("blm_f_red", "visible_features", "red, raised spots", "guideline", [R.gl]),
    client("blm_f_marks", "visible_features", "flat marks left after earlier blemishes", "reference_text", [R.pih]),
    client("blm_f_clustered", "visible_features", "spots grouped close together", "guideline", [R.gl]),

    client("blm_mech", "mechanism", "In skin generally, blemishes start in the hair follicle: oil (sebum) and skin cells can block the opening, and bacteria that normally live on the skin can then lead to redness and swelling. Oil production is influenced by hormones, which is one reason breakouts can come and go.", "guideline", [R.gl]),
    client("blm_mech_jaw", "mechanism", "Breakouts along the chin and jawline are common in adults, and are often discussed in relation to hormonal changes, though a photo alone cannot show the reason.", "guideline", [R.gl], { when: { regions: ["chin", "jawline"] } }),

    client("blm_day_morning", "daily_impact", "Active spots on {where} may feel tender when cleansing or applying products in the morning, so a gentle touch may help.", "expert_opinion", [R.gl], { slot: "morning" }),
    client("blm_day_makeup", "daily_impact", "Breakouts may lead to layering concealer on {where}; heavier or very oily products can sometimes add to blocked pores.", "guideline", [R.gl], { slot: "makeup" }),
    client("blm_day_evening", "daily_impact", "Removing make-up and sunscreen fully in the evening may matter more when breakouts are visible.", "expert_opinion", [R.gl], { slot: "evening" }),
    client("blm_day_maint", "daily_impact", "Picking or squeezing spots can lengthen healing and leave marks, which may be worth keeping in mind between visits.", "reference_text", [R.pih], { slot: "maintenance" }),

    client("blm_x_oil", "factors", "Higher oil production and blocked follicles are part of how blemishes form. How your skin feels during the day may help your therapist understand this.", "guideline", [R.gl], { topic: "oil_activity" }),
    client("blm_x_products", "factors", "Some heavy creams, oils, hair products or make-up can add to blocked pores in some people. Your current products may be worth reviewing.", "guideline", [R.gl], { topic: "heavy_products" }),
    client("blm_x_cleansing", "factors", "Both too little cleansing and very harsh, frequent cleansing or scrubbing can upset breakout-prone skin. Your cleansing routine is worth reviewing.", "guideline", [R.gl], { topic: "cleansing" }),
    client("blm_x_hormonal", "factors", "Hormonal changes, such as around the menstrual cycle, are commonly linked with breakouts, particularly along the chin and jaw. This can only be explored in consultation.", "guideline", [R.gl], { topic: "hormonal" }),
    client("blm_x_diet", "factors", "Some studies suggest that diets high in quickly digested carbohydrates may be associated with more breakouts in some people. The evidence is limited, and no food is a proven cause.", "rct", [R.diet, R.gl], { topic: "diet" }),
    client("blm_x_whey", "factors", "Whey protein supplements have been linked with breakouts in some reports. The evidence is limited and mostly from small studies.", "case_series", [R.whey], { topic: "whey" }),
    client("blm_x_stress", "factors", "Periods of stress have been associated with breakouts becoming worse in some people. It may be worth noticing whether your skin changes at busy times.", "cohort", [R.stress], { topic: "stress" }),

    client("blm_q_pattern", "questions", "Do your breakouts come and go at certain times, for example around your cycle or during busy periods?", "guideline", [R.gl], { topic: "hormonal" }),
    client("blm_q_products", "questions", "Which cleanser, moisturiser, sunscreen and make-up do you use at the moment, and have you changed any of them recently?", "guideline", [R.gl], { topic: "product_suitability" }),
    client("blm_q_diet", "questions", "Have you noticed any link between certain foods, or protein supplements, and your breakouts?", "rct", [R.diet, R.whey], { topic: "diet" }),
    client("blm_q_treat", "questions", "Are you using, or have you used, any treatment for breakouts from a doctor or pharmacist?", "guideline", [R.gl]),

    client("blm_care", "home_care", "A gentle cleanser, a light non-pore-clogging moisturiser and daily sunscreen are a good base. Your therapist can advise on one suitable targeted product, introduced slowly, rather than several at once.", "guideline", [R.gl]),
    staff("blm_tx", "treatment_considerations", "Active inflamed lesions are a reason to postpone microneedling and other procedures over the affected area. Check current prescription treatments (for example retinoids or isotretinoin) before any exfoliating or resurfacing treatment. Persistent, painful or widespread breakouts should be referred to a doctor.", "guideline", [R.gl]),
    staff("blm_safety", "safety", "Ask about isotretinoin in the last 6 to 12 months, topical retinoids, pregnancy and known allergies before any professional treatment.", "guideline", [R.gl]),
    staff("blm_ref", "referral", "Refer for medical assessment: deep or painful nodules, scarring, sudden severe onset, or breakouts with other signs such as excess hair growth or irregular periods.", "guideline", [R.gl], { when: { minGrade: 3 } }),
  ],
};
