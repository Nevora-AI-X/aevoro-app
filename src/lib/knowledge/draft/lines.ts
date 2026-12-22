import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { uv: "sunscreen_aging_rct_2013", photo: "photoaging_review_2001", ec: "elastin_collagen_aging_2008", smoke: "smoking_skin_2010", ret: "retinoids_photodamage_2016", dry: "dry_skin_barrier_2018" };

export const lines: KnowledgeModule = {
  key: "lines",
  version: 1,
  title: "Fine lines and wrinkles",
  signs: ["lines"],
  status: "draft",
  statements: [
    client("lin_f_horizontal", "visible_features", "lines running across", "reference_text", [R.photo]),
    client("lin_f_vertical", "visible_features", "upright lines", "reference_text", [R.photo]),
    client("lin_f_fanning", "visible_features", "lines fanning out from the corner of the eye", "reference_text", [R.photo]),
    client("lin_f_fine", "visible_features", "fine, shallow lines", "reference_text", [R.photo]),
    client("lin_f_deeper", "visible_features", "lines that look deeper set", "reference_text", [R.photo]),

    client("lin_mech", "mechanism", "In skin generally, support comes from collagen and elastin fibres in the deeper layer. With age, and especially with years of sun exposure, these fibres change and the skin becomes less springy, so lines from facial movement start to stay. This scan sees lines on the surface; it does not measure collagen or elastin.", "reference_text", [R.ec, R.photo]),
    client("lin_mech_expression", "mechanism", "Lines on the forehead, between the brows and at the corners of the eyes often follow the way the face moves, such as raising the brows, frowning or smiling.", "reference_text", [R.photo], { when: { regions: ["forehead", "glabella", "right_temple", "left_temple"] } }),

    client("lin_day_makeup", "daily_impact", "Foundation or concealer may settle into the lines on {where} during the day, which can make them look more visible.", "expert_opinion", [R.photo], { slot: "makeup" }),
    client("lin_day_sun", "daily_impact", "Squinting in bright light uses the muscles that form lines around the eyes, so sunglasses and shade may be worth considering.", "expert_opinion", [R.photo], { slot: "sun", when: { regions: ["right_temple", "left_temple", "right_under_eye", "left_under_eye"] } }),
    client("lin_day_dry", "daily_impact", "Fine lines can look more visible when the surface feels dry, for example in air conditioning or at the end of the day.", "reference_text", [R.dry], { slot: "day", when: { features: ["fine"] } }),

    client("lin_x_uv", "factors", "Long-term sun exposure is one of the factors most strongly linked with earlier lines. In a randomised trial, adults who used sunscreen daily showed less skin ageing over four and a half years.", "rct", [R.uv, R.photo], { topic: "uv" }),
    client("lin_x_age", "factors", "Natural ageing changes the skin's support over time for everyone; this is expected and not a result of your habits.", "reference_text", [R.ec], { topic: "photoageing" }),
    client("lin_x_smoking", "factors", "Smoking, and regular exposure to smoke, is associated with earlier and deeper lines. This is a question for consultation; it can't be told from a photo.", "reference_text", [R.smoke], { topic: "smoking" }),
    client("lin_x_moisture", "factors", "A routine that leaves the skin dry or tight may make fine lines look more noticeable, even though it is not what forms them.", "reference_text", [R.dry], { topic: "moisturising", when: { features: ["fine"] } }),

    client("lin_q_sun", "questions", "How much time do you spend outdoors in direct sun, and do you use sunscreen and sunglasses?", "rct", [R.uv], { topic: "uv" }),
    client("lin_q_smoke", "questions", "Do you smoke, or are you often around smoke?", "reference_text", [R.smoke], { topic: "smoking" }),
    client("lin_q_makeup", "questions", "Does your make-up settle into these lines during the day?", "expert_opinion", [R.photo], { topic: "makeup" }),
    client("lin_q_treat", "questions", "Have you had any treatments for lines before, such as injections, peels or devices, and when?", "expert_opinion", [R.photo]),

    client("lin_care", "home_care", "Daily sunscreen helps protect against further sun-related ageing, and a moisturiser keeps the surface comfortable. Your therapist can advise whether an ingredient such as a retinoid suits you, started slowly and never during pregnancy.", "rct", [R.uv, R.ret]),
    staff("lin_tx", "treatment_considerations", "Distinguish dynamic lines from static folds in clinic. Check pregnancy, retinoid use, recent procedures and healing history before resurfacing or microneedling. The scan grade alone never selects a procedure.", "reference_text", [R.ret, R.photo]),
    staff("lin_safety", "safety", "Topical retinoids are avoided in pregnancy and can irritate when combined with other exfoliating actives; introduce one at a time.", "reference_text", [R.ret]),
  ],
};
