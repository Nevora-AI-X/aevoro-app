/** The consents a customer can switch on and off here. Clinic sharing has its own form, because it names the clinic. */
export const CHANGEABLE = ["image_processing", "report_storage", "lifestyle_questionnaire", "health_information", "marketing"] as const;
export type Changeable = (typeof CHANGEABLE)[number];
