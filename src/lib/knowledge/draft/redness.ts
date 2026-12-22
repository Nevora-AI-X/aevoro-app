import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { sens: "sensitive_skin_2017", ros: "rosacea_statpearls", gl: "acne_guideline_2024", dry: "dry_skin_barrier_2018", uv: "sunscreen_aging_rct_2013" };

export const redness: KnowledgeModule = {
  key: "redness",
  version: 1,
  title: "Visible redness",
  signs: ["redness"],
  status: "draft",
  statements: [
    client("red_f_diffuse", "visible_features", "an even flush of redness", "reference_text", [R.ros]),
    client("red_f_patchy", "visible_features", "patches of redness", "expert_opinion", [R.sens]),
    client("red_f_blemishes", "visible_features", "redness around blemishes", "guideline", [R.gl]),
    client("red_f_vessels", "visible_features", "fine red lines", "reference_text", [R.ros]),

    client("red_mech", "mechanism", "In skin generally, redness shows when small blood vessels near the surface widen or become more visible, for example with heat, irritation or inflammation. How easily skin reddens varies a lot between people.", "reference_text", [R.ros, R.sens]),
    client("red_limit", "mechanism", "Redness is harder to judge in photos of deeper skin tones and in warm or uneven light, so this finding is a starting point for your therapist to look at in person.", "expert_opinion", [R.sens]),

    client("red_day_morning", "daily_impact", "Skin that shows redness on {where} may sting or feel warm with some products, so a short, gentle morning routine may feel more comfortable.", "expert_opinion", [R.sens], { slot: "morning" }),
    client("red_day_heat", "daily_impact", "Heat, sun, hot drinks, spicy food or exercise can make redness more noticeable for some people during the day.", "reference_text", [R.ros], { slot: "sun" }),
    client("red_day_makeup", "daily_impact", "Redness on {where} may lead to colour-correcting or heavier coverage in that area.", "expert_opinion", [R.sens], { slot: "makeup" }),
    client("red_day_evening", "daily_impact", "Rubbing, hot water or strong cleansers in the evening may leave redness more visible; lukewarm water and a soft touch may help.", "expert_opinion", [R.sens], { slot: "evening" }),

    client("red_x_sensitivity", "factors", "Some people have more reactive skin that reddens or stings easily. Noticing what triggers it is worth investigating.", "expert_opinion", [R.sens], { topic: "irritation" }),
    client("red_x_products", "factors", "Strong exfoliants, fragranced products or using several active ingredients at once may aggravate redness in susceptible skin. Your current products are worth reviewing.", "expert_opinion", [R.sens], { topic: "product_suitability" }),
    client("red_x_heat", "factors", "Heat, sun exposure and hot environments can bring on flushing in some people.", "reference_text", [R.ros, R.uv], { topic: "heat" }),
    client("red_x_environment", "factors", "Wind, cold air-conditioning and pollution may also contribute to irritation in some people.", "expert_opinion", [R.sens], { topic: "environment" }),
    client("red_x_dry", "factors", "Skin that is dry or flaking can be more easily irritated, which may add to redness.", "reference_text", [R.dry], { topic: "moisturising" }),

    client("red_q_flush", "questions", "Does your face flush or feel hot, and does anything seem to bring it on, such as heat, sun, exercise, alcohol or spicy food?", "reference_text", [R.ros], { topic: "heat" }),
    client("red_q_sting", "questions", "Do any products sting, burn or itch when you apply them?", "expert_opinion", [R.sens], { topic: "irritation" }),
    client("red_q_exfoliate", "questions", "How often do you use scrubs, peels or exfoliating acids?", "expert_opinion", [R.sens], { topic: "product_suitability" }),
    client("red_q_allergy", "questions", "Do you have any known allergies or reactions to skincare or make-up?", "expert_opinion", [R.sens], { topic: "allergies" }),

    client("red_care", "home_care", "A short routine with a gentle cleanser, a fragrance-free moisturiser and a mineral or gentle sunscreen may suit redness-prone skin. New products are best tried one at a time.", "expert_opinion", [R.sens]),
    staff("red_tx", "treatment_considerations", "Visible redness or reactive skin is a reason to postpone microneedling, peels and other procedures until the skin is calm and the cause is understood. Patch-test new products.", "reference_text", [R.sens, R.ros]),
    staff("red_diff", "differentials", "Central facial flushing with fine vessels may fit rosacea; redness with scaling may fit dermatitis; redness around lesions is usually inflammatory. Possibilities to assess, not findings.", "reference_text", [R.ros], { when: { minGrade: 2 } }),
    staff("red_ref", "referral", "Refer for medical assessment: persistent redness with bumps, burning or eye symptoms, a spreading rash, or redness with swelling, pain or fever.", "reference_text", [R.ros], { when: { minGrade: 3 } }),
  ],
};
