import type { KnowledgeModule } from "../types";
import { client, staff } from "./helpers";

const R = { pores: "pores_review_2016", gl: "acne_guideline_2024", uv: "sunscreen_aging_rct_2013" };

export const poresShine: KnowledgeModule = {
  key: "pores_shine",
  version: 1,
  title: "Visible pores and shine",
  signs: ["pores", "oiliness"],
  status: "draft",
  statements: [
    client("por_f_clustered", "visible_features", "pores that look larger in a cluster", "reference_text", [R.pores], { sign: "pores" }),
    client("por_f_blackheads", "visible_features", "pores with dark plugs", "reference_text", [R.pores], { sign: "pores" }),
    client("oil_f_shine", "visible_features", "surface shine", "reference_text", [R.pores], { sign: "oiliness" }),
    client("oil_f_heavy", "visible_features", "strong surface shine", "reference_text", [R.pores], { sign: "oiliness" }),

    client("por_mech", "mechanism", "In skin generally, pores are the openings of hair follicles with their oil glands. They tend to look larger where oil glands are more active, such as the nose and central face, when they are filled with oil and skin cells, and when the surrounding skin loses some support with age and sun.", "reference_text", [R.pores], { sign: "pores" }),
    client("oil_mech", "mechanism", "In skin generally, shine comes from sebum, the oil the skin makes to protect itself. How much you make is largely set by genetics and hormones, and tends to be highest on the forehead, nose and chin.", "reference_text", [R.pores, R.gl], { sign: "oiliness" }),

    client("oil_day_midday", "daily_impact", "Shine on {where} may build up by midday, which can lead to blotting or touching up make-up during the day.", "expert_opinion", [R.pores], { slot: "day" , sign: "oiliness" }),
    client("oil_day_makeup", "daily_impact", "Make-up may slide or break up sooner on {where} when the skin is shiny.", "expert_opinion", [R.pores], { slot: "makeup" , sign: "oiliness" }),
    client("oil_day_heat", "daily_impact", "Hot, humid weather and exercise can make shine more noticeable, which may matter in a warm climate.", "expert_opinion", [R.pores], { slot: "sun" , sign: "oiliness" }),
    client("por_day_makeup", "daily_impact", "Foundation can sometimes collect in visible pores on {where}, making them stand out more.", "expert_opinion", [R.pores], { slot: "makeup" , sign: "pores" }),

    client("por_x_oil", "factors", "Active oil glands are the main reason pores look more visible. This is largely genetic and hormonal, not a result of your routine.", "reference_text", [R.pores], { topic: "oil_activity" , sign: "pores" }),
    client("por_x_genetics", "factors", "Pore size and oiliness often run in families.", "reference_text", [R.pores], { topic: "genetics" , sign: "pores" }),
    client("por_x_congestion", "factors", "Pores filled with oil and skin cells can look larger. Gentle, regular cleansing and avoiding very heavy products may help some people.", "reference_text", [R.pores, R.gl], { topic: "heavy_products" , sign: "pores" }),
    client("por_x_sun", "factors", "Sun-related loss of skin support around pores is one reason they can look larger with age.", "reference_text", [R.pores, R.uv], { topic: "uv" , sign: "pores" }),
    client("oil_x_overcleansing", "factors", "Washing very often or with harsh cleansers can leave skin feeling tight and irritated without reducing oil in the long run. Your cleansing routine is worth reviewing.", "expert_opinion", [R.gl], { topic: "cleansing" , sign: "oiliness" }),

    client("oil_q_midday", "questions", "By the middle of the day, does your face feel oily, and where?", "expert_opinion", [R.pores], { topic: "oil_activity" , sign: "oiliness" }),
    client("oil_q_cleanse", "questions", "How often do you wash your face, and does your skin feel tight afterwards?", "expert_opinion", [R.gl], { topic: "cleansing" , sign: "oiliness" }),
    client("por_q_products", "questions", "Do you use heavy creams, face oils or long-wear make-up on these areas?", "guideline", [R.gl], { topic: "heavy_products" , sign: "pores" }),

    client("por_care", "home_care", "A gentle cleanser twice a day, a light oil-free moisturiser and a sunscreen that does not feel heavy are a good base. Your therapist can advise whether a targeted product suits your skin.", "reference_text", [R.pores, R.gl], { sign: "pores" }),
    staff("por_tx", "treatment_considerations", "Pore appearance responds modestly to most treatments; set realistic expectations. Assess for active inflammation and sensitivity before chemical exfoliation or energy-based treatments.", "reference_text", [R.pores], { sign: "pores" }),
  ],
};
