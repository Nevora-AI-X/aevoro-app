import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { peri: "periorbital_review_2016", sleep: "sleep_face_2013", uv: "sunscreen_aging_rct_2013" };

export const underEye: KnowledgeModule = {
  key: "under_eye",
  version: 1,
  title: "Dark circles and under-eye puffiness",
  signs: ["dark_circles", "eye_bags"],
  status: "draft",
  statements: [
    client("eye_f_brown", "visible_features", "brownish darkness", "reference_text", [R.peri]),
    client("eye_f_blue", "visible_features", "bluish or purple darkness", "reference_text", [R.peri]),
    client("eye_f_shadow", "visible_features", "shadowing from a hollow under the eye", "reference_text", [R.peri]),
    client("eye_f_puff", "visible_features", "puffiness below the eye", "reference_text", [R.peri], { sign: "eye_bags" }),
    client("eye_f_fold", "visible_features", "a fold below the lower lid", "reference_text", [R.peri], { sign: "eye_bags" }),

    client("eye_mech", "mechanism", "In skin generally, dark circles have several possible sources that often mix: extra pigment, blood vessels showing through the thin under-eye skin, and shadows from the shape of the face. The colour can hint at which one is involved, but only an in-person look can tell.", "reference_text", [R.peri]),
    client("eye_mech_brown", "mechanism", "Brownish darkness under the eyes is often linked with pigment, which can run in families and is more common in deeper skin tones.", "reference_text", [R.peri], { when: { features: ["brownish"] } , sign: "dark_circles" }),
    client("eye_mech_blue", "mechanism", "Bluish or purple darkness is often linked with blood vessels showing through thin skin.", "reference_text", [R.peri], { when: { features: ["bluish_purple"] } , sign: "dark_circles" }),
    client("eye_mech_shadow", "mechanism", "Shadowing from a hollow comes from the shape of the face under the eye, so it can look different with the angle of light.", "reference_text", [R.peri], { when: { features: ["shadow_from_hollow"] } , sign: "dark_circles" }),

    client("eye_day_morning", "daily_impact", "Under-eye darkness or puffiness may look most noticeable first thing in the morning.", "reference_text", [R.peri], { slot: "morning" }),
    client("eye_day_makeup", "daily_impact", "You may use concealer under the eyes; thick layers can crease into fine lines during the day.", "expert_opinion", [R.peri], { slot: "makeup" }),

    client("eye_x_genetics", "factors", "Dark circles often run in families and can be part of your natural features.", "reference_text", [R.peri], { topic: "genetics" }),
    client("eye_x_anatomy", "factors", "The shape of the area under the eyes can create shadows, whatever your habits.", "reference_text", [R.peri], { topic: "anatomy" }),
    client("eye_x_sleep", "factors", "In a study, people photographed after a short night were rated as having darker circles and more swollen eyes. Sleep is worth discussing, but a photo cannot show how you sleep.", "cohort", [R.sleep], { topic: "sleep" }),
    client("eye_x_allergy", "factors", "Allergies and rubbing the eyes are linked with darker, puffier under-eye skin in some people.", "reference_text", [R.peri], { topic: "allergies" }),
    client("eye_x_sun", "factors", "Sun exposure can deepen pigment under the eyes; sunglasses and sunscreen that is gentle near the eyes may help.", "reference_text", [R.peri, R.uv], { topic: "uv", when: { features: ["brownish"] } , sign: "dark_circles" }),

    client("eye_q_family", "questions", "Do dark circles run in your family, and have you had them for a long time?", "reference_text", [R.peri], { topic: "genetics" }),
    client("eye_q_sleep", "questions", "Roughly how many hours do you sleep, and do the circles change after a good night?", "cohort", [R.sleep], { topic: "sleep" }),
    client("eye_q_allergy", "questions", "Do you have hay fever or other allergies, or often rub your eyes?", "reference_text", [R.peri], { topic: "allergies" }),

    client("eye_care", "home_care", "Gentle sun protection around the eyes, not rubbing the area and a light eye cream are a sensible base. Your therapist can explain which part of the darkness may respond to care.", "reference_text", [R.peri]),
    staff("eye_tx", "treatment_considerations", "Classify pigmented, vascular, structural or mixed type in person before planning care. Thin periorbital skin is sensitive: avoid strong actives near the lash line. Sudden or one-sided swelling needs medical review.", "reference_text", [R.peri]),
  ],
};
