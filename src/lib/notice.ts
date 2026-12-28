// The privacy notice, the common questions and the consent wording. English only.
// The notice is AEVORO's own text (version 1.0). Text in [square brackets] is still missing, or not true yet, and is
// highlighted on the page. After any change, bump NOTICE_VERSION in options.ts. A new consent wording also needs a new
// row in the consent_wordings table: the database keeps the exact words each customer agreed to.

/** A plain line, or one that starts with a bold label. */
export type Line = string | readonly [label: string, text: string];
export type Section = { title: string; body: readonly (string | { list: readonly Line[] })[] };

export const NOTICE: readonly Section[] = [
  {
    title: "1. Who we are",
    body: [
      "AEVORO AI Skin Intelligence is operated by [full registered company name], company registration number [number], with its registered address at [registered address], Malaysia (“AEVORO”, “we”, “us” or “our”).",
      "We provide an AI-assisted cosmetic skin-analysis service that describes visible skin characteristics and generates personal skin-analysis reports.",
      "For privacy enquiries, requests or complaints, contact:",
      {
        list: [
          ["Privacy contact:", "[name or position]"],
          ["Email:", "[privacy email]"],
          ["Telephone:", "[telephone number]"],
          ["Address:", "[business address]"],
        ],
      },
    ],
  },
  {
    title: "2. Personal data we collect",
    body: [
      "Depending on the features you use, we may collect:",
      {
        list: [
          ["Account information:", "name, age, email address, mobile number and country, and your sign-in credentials and records."],
          ["Skin profile:", "your main skin concerns and, if you choose, your skin type, skincare routine, gender, sensitivities, previous aesthetic treatments and other information you provide."],
          ["Face photographs and analysis information:", "photographs submitted for skin analysis, the image crop and technical image data used for the analysis, outlines of face areas such as the forehead, cheeks and nose, and the observations and levels generated from the photographs. The outlines are used to place results on your face map, not to recognise you."],
          ["Reports and recommendations:", "skin-analysis results and PDF reports, general cosmetic skincare suggestions and notes advising you to seek a professional medical assessment where appropriate."],
          ["Optional lifestyle questionnaire:", "what you choose to tell us about sun exposure, sleep, skincare, diet, supplements, smoking, stress, exercise, surroundings and family tendencies relevant to visible skin concerns."],
          ["Optional health information:", "only with your separate consent: allergies, pregnancy or breastfeeding, skin changes with your menstrual cycle, pregnancy or contraception, and recent prescription skin treatments."],
          ["Clinic information, if you link a clinic:", "treatment dates and areas, professional notes, before-and-after photographs and action plans."],
          ["Security and consent information:", "your consent choices and the versions of notices accepted, sign-in, account and security events, records of access to your information, and privacy requests, withdrawals and deletion records."],
        ],
      },
      "We do not request your identity card number or payment-card details for the skin-analysis function.",
    ],
  },
  {
    title: "3. Information you must provide",
    body: [
      "To create an account and receive a skin analysis, we need your name, age, email address, mobile number, country, main skin concerns and a face photograph. Without them we may not be able to generate your report.",
      "Optional questions and optional consent choices are not required to use the core service unless a feature clearly explains otherwise.",
      "You must be at least 18 years old to use the account-based service.",
    ],
  },
  {
    title: "4. Why we use your information",
    body: [
      {
        list: [
          "To create and administer your account.",
          "To analyse the visible appearance of your skin and generate your report.",
          "To retain reports and photographs where you have chosen to save them.",
          "To allow you to compare your skin-analysis history over time.",
          "To provide general cosmetic skincare information based on the information you provide.",
          "To enable you to share selected information with a clinic you choose.",
          "To support clinic consultations and treatment records.",
          "To provide customer support and respond to privacy requests.",
          "To protect the security and integrity of the platform.",
          "To comply with legal obligations and establish, exercise or defend legal rights.",
          "To send marketing communications only where you have separately opted in.",
        ],
      },
      "AEVORO's skin-analysis service is intended for cosmetic and informational purposes. It does not provide a medical diagnosis or replace advice from a qualified healthcare professional.",
    ],
  },
  {
    title: "5. Sensitive personal data and consent",
    body: [
      "Some information processed by AEVORO may constitute sensitive personal data under Malaysian law. This may include health information, and biometric data where the relevant technical processing falls within the statutory definition.",
      "Where explicit consent is required, we obtain it separately before processing the relevant information.",
      "We will not use your photographs to train general AI models or to develop unrelated products unless we first obtain a separate, specific permission where required by law.",
      "You may withdraw consent by using the privacy controls or contacting us. Withdrawal does not make earlier processing unlawful, but we will stop future processing that depends on the withdrawn consent, subject to applicable legal requirements and any other lawful basis that may apply.",
    ],
  },
  {
    title: "6. How AI analysis works",
    body: [
      "When you request a skin analysis:",
      {
        list: [
          "Your photograph is processed to identify the face and skin areas.",
          "The part of the image showing your face is sent from our server on Supabase to the AI model provider. Your name, age and contact details are not sent with it.",
          "The AI model evaluates the visible appearance of selected skin characteristics.",
          "AEVORO's software uses the output to generate your report.",
        ],
      },
      "The AI may produce inaccurate or incomplete observations. Lighting, camera quality, make-up, image angle and other factors may affect the results.",
      "The report is intended to support cosmetic skin discussions. It is not a medical diagnosis, and it should not be used as the sole basis for a medical or treatment decision.",
      "You may contact us if you believe a report is inaccurate or wish to raise a concern.",
    ],
  },
  {
    title: "7. Who may receive or access your information",
    body: [
      {
        list: [
          ["A clinic you select:", "it may access the kinds of information you chose to share while your sharing permission remains active. We record when the clinic opens your record in the app. When you stop sharing, the clinic's future access through AEVORO is revoked. This does not delete copies the clinic has already downloaded or records it must retain independently."],
          ["AEVORO personnel:", "authorised personnel may access limited information when necessary for customer support, security, maintenance, compliance or legal purposes."],
          ["Supabase:", "database, sign-in, photograph and report storage, and the server that prepares photographs and reports and passes AI requests to the AI provider."],
          ["Cloudflare:", "delivery of the app's pages. It handles technical information such as your IP address, but your account information, photographs and reports do not pass through it."],
          ["Anthropic:", "AI model services used to analyse submitted image content. It states that it deletes requests within 30 days, or keeps them for up to 2 years if its safety systems flag one."],
          ["Spaceship / Spacemail:", "account-related emails and business communications."],
          ["Authorities and professional advisers:", "where required by law, a lawful request or legal proceedings, or where necessary to obtain professional advice or protect legal rights."],
        ],
      },
      "We do not sell your personal data.",
      "If you or your clinic choose to send reports using WhatsApp, email or another external service, that service will process the information under its own privacy terms.",
    ],
  },
  {
    title: "8. Overseas processing and storage",
    body: [
      "Your account information, photographs and reports are stored in Ohio, United States. They are also processed on Supabase's servers in the United States. The app's pages are delivered through Cloudflare's worldwide network. AI processing takes place [in the United States: to be confirmed with the AI provider].",
      "Your personal data is therefore transferred outside Malaysia where necessary for the services described in this notice.",
      "[Before such transfers take place, AEVORO will assess and document the applicable conditions under section 129 of the Personal Data Protection Act 2010, including the safeguards and due diligence applicable to the relevant providers.]",
      "We will update this notice if the countries, providers or purposes of overseas processing materially change.",
    ],
  },
  {
    title: "9. How long we keep your information",
    body: [
      "We keep personal data only for as long as reasonably necessary for the purposes for which it was collected, subject to legal obligations and legitimate retention requirements.",
      {
        list: [
          ["Account information:", "while your account remains active."],
          ["Photographs, analysis records and reports you chose to save:", "while your account is active, unless you withdraw the permission to save them or ask for deletion."],
          ["Analyses you did not choose to save:", "open to you for 24 hours, then deleted within a further day."],
          ["Lifestyle and health answers:", "until you withdraw the relevant consent or your account is deleted. They are deleted at once when you withdraw."],
          ["Clinic records:", "according to the responsibilities of AEVORO and the clinic, the nature of the records and any applicable legal retention requirements."],
          ["Security records:", "24 months."],
          ["Proof of consent:", "[72 months after an account is deleted: your customer ID, a coded form of your email address and your consent choices, without photographs or results]."],
          ["Backups:", "[30 days]. Deleted data may remain in protected backups until the backup expires. Deletions are applied again if a backup is ever restored."],
        ],
      },
      "[If an account is not used for 24 months, we email a reminder. If it stays unused for a further 30 days, we delete it.]",
      "You may request account deletion in your profile or by contacting us. We finish within 21 days, subject to legal retention requirements and the backup period above.",
    ],
  },
  {
    title: "10. How we protect your information",
    body: [
      "We use appropriate technical and organisational safeguards designed to protect personal data against unauthorised access, loss, misuse, alteration or disclosure:",
      {
        list: [
          "Access controls and individual user accounts.",
          "Private storage for photographs and reports.",
          "Encryption in transit and at rest.",
          "Two-step sign-in for clinic and administrator accounts.",
          "Records of when clinics and administrators open your record in the app.",
          "[Backup and recovery controls.]",
          "[Staff confidentiality undertakings.]",
        ],
      },
      "No internet-based service can guarantee absolute security. If a personal data breach occurs, AEVORO will assess it and notify the Commissioner and affected individuals where required by Malaysian law.",
    ],
  },
  {
    title: "11. Your rights and choices",
    body: [
      "Subject to the applicable law, you may:",
      {
        list: [
          "Request access to your personal data.",
          "Request correction of inaccurate or incomplete personal data.",
          "Withdraw consent to processing.",
          "Request that certain processing be stopped or limited where the law provides that right.",
          "Stop sharing information with a linked clinic.",
          "Opt out of marketing communications.",
          "Request deletion of your account and of information that no longer needs to be retained.",
          "Request data portability, subject to technical feasibility, compatibility and applicable legal requirements.",
        ],
      },
      "You can use the Privacy and Profile pages in your account or contact us using the details in section 1.",
      "If you withdraw consent for the processing of photographs, you will no longer be able to request a new analysis.",
      "Withdrawal of consent does not automatically require AEVORO or a clinic to erase records that must lawfully be retained for another purpose. We will explain any relevant retention where applicable.",
      "You may also lodge a complaint with the Personal Data Protection Commissioner of Malaysia.",
    ],
  },
  {
    title: "12. Cookies and similar technologies",
    body: ["The app uses only the cookies needed to keep you signed in and secure. It has no advertising, analytics or performance-tracking cookies or scripts."],
  },
  {
    title: "13. Changes and contact",
    body: [
      "We may update this notice when our services, providers, processing purposes or legal obligations change.",
      "We display the current version and effective date. Where a change requires fresh consent, we will request it before the relevant processing continues.",
      "For privacy questions, requests or complaints, please contact the privacy contact listed in section 1.",
    ],
  },
];

/** Common questions, including how to withdraw a consent. */
export const FAQ: readonly (readonly [question: string, answer: string])[] = [
  ["How do I withdraw a consent?", "Sign in, open Privacy and go to Your choices. Untick what you no longer agree to and press Save choices. It takes effect at once. The app can’t work without sending data overseas, so to withdraw that, ask for your account to be deleted in your Profile."],
  ["What happens to my data when I withdraw?", "Lifestyle and health answers are deleted at once. If you stop saving photos and reports, the saved ones stay open for 24 hours so you can download them, and are then deleted. Without photo processing you can’t start a new analysis. Your Privacy page shows the date, time and result of each change."],
  ["Can I use AEVORO without saving my photos?", "Yes. Leave that choice unticked. You can open and download each report for 24 hours, and it is then deleted with its photo. You won’t be able to compare it with later ones."],
  ["Can my clinic see my record because it uses AEVORO or VYRA?", "No. A clinic sees your record only after you enter its code, choose what to share and agree, and only while sharing is on."],
  ["What does my clinic keep when I stop sharing?", "It can’t open your record any more. Copies it already downloaded and its own treatment records are not deleted by AEVORO. Ask the clinic about those."],
  ["How do I know who opened my record?", "Your Privacy page lists each time a clinic or AEVORO opened your record in the app."],
  ["Do you use my face to identify me?", "No. The app looks at how the skin appears. It does not compare your face with other people or use it to sign you in."],
  ["Is my skin report a medical diagnosis?", "No. It describes how your skin looks in a photo, and it can be wrong. See a doctor about anything that worries you."],
  ["How do I get a copy of my data?", "Open Privacy and press Download my data. You can also download each photo there, and each PDF report from its own page."],
  ["How do I correct something?", "Change your details in Profile. For a mistake in a clinic’s record or anything you can’t change yourself, contact us."],
  ["How do I delete everything?", "Open Profile and choose Request account deletion. Your clinic loses access straight away and we finish within 21 days."],
];

/** Shown with the first box. Reading the notice is recorded as an acknowledgement, not as a consent. */
export const ACKNOWLEDGEMENT = "I confirm that I have been given access to and have read the AEVORO Privacy Notice.";

export const WORDING_VERSION = "1.0-draft";

export type ConsentKey = "image_processing" | "overseas_transfer" | "report_storage" | "lifestyle_questionnaire" | "health_information" | "clinic_sharing" | "marketing";

/** The exact words of each consent, a short reason, and what a withdrawal does. */
export const CONSENTS: Record<ConsentKey, { title: string; wording: string; why: string; withdrawn: string }> = {
  image_processing: {
    title: "Photo and AI analysis",
    wording: "I explicitly agree that AEVORO may process my face photograph and related image information to analyse the visible appearance of my skin and generate my cosmetic skin-analysis report. This processing may involve AI services provided by Anthropic and infrastructure providers identified in the AEVORO Privacy Notice. I understand that some image-derived information may constitute sensitive personal data under applicable law. I understand that AI results may be inaccurate and are not a medical diagnosis.",
    why: "Needed for every skin analysis: without it there is nothing to analyse.",
    withdrawn: "New analyses are blocked. Reports you saved stay.",
  },
  overseas_transfer: {
    title: "Sending data overseas",
    wording: "I explicitly agree that AEVORO may transfer my personal data, including the information described in the AEVORO Privacy Notice, to the overseas service providers and countries identified in that notice for the purposes of hosting, storage, AI analysis and operation of the service. I understand that the applicable safeguards and transfer arrangements are explained in the Privacy Notice.",
    why: "Needed for every part of the service: AEVORO’s database, hosting and AI run outside Malaysia.",
    withdrawn: "The service can’t work without it. To withdraw, ask us to delete your account.",
  },
  report_storage: {
    title: "Saving photos and reports",
    wording: "I agree that AEVORO may securely save my submitted photographs, image-analysis information and skin reports in my account so that I can review my history and compare results over time. I understand that I can withdraw this permission or request account deletion, subject to applicable legal retention requirements.",
    why: "If you don’t agree, you still get your report. You can open and download it for 24 hours, and then it is deleted with its photo.",
    withdrawn: "Everything saved stays open for 24 hours so you can download it, and is then deleted. Photos a clinic took at a visit are part of its treatment record and stay.",
  },
  lifestyle_questionnaire: {
    title: "Lifestyle questionnaire",
    wording: "I choose to provide answers to AEVORO's optional lifestyle questionnaire. I understand that these answers will be used to provide additional context for my cosmetic skin-analysis report. I may leave these questions unanswered.",
    why: "Optional questions after an analysis, such as sun, sleep and food.",
    withdrawn: "Your lifestyle answers are deleted at once.",
  },
  health_information: {
    title: "Health answers",
    wording: "I explicitly agree that AEVORO may collect and process the health information I choose to provide, such as allergies, pregnancy or breastfeeding status, menstrual-cycle-related skin changes and recent prescription skin treatments. I understand that this information may constitute sensitive personal data. It will be used only for the purposes explained in the AEVORO Privacy Notice. I may withdraw this consent through the available privacy controls or by contacting AEVORO.",
    why: "Optional questions about allergies, pregnancy, hormonal skin changes and skin medicines.",
    withdrawn: "Your health answers are deleted at once.",
  },
  clinic_sharing: {
    title: "Clinic sharing",
    wording: "I authorise AEVORO to share the information I have selected ([selected information]) with [clinic] through the AEVORO platform so that its authorised professionals can discuss my cosmetic skin concerns and provide relevant services. I understand that the clinic may maintain its own treatment records and that stopping sharing will revoke future access through AEVORO but may not delete copies already downloaded or records the clinic is required to retain.",
    why: "You choose the clinic and what it can see.",
    withdrawn: "The clinic can’t open your record any more. Copies it downloaded and its own records stay with it.",
  },
  marketing: {
    title: "News and offers",
    wording: "I agree to receive marketing news, product updates and promotional offers from AEVORO by email. I can unsubscribe at any time.",
    why: "You can unsubscribe at any time.",
    withdrawn: "No more marketing emails.",
  },
};

/** What a customer can share with a clinic. The label is the one the database writes into the wording. */
export const SHARING = [
  { key: "profile", title: "Contact details and skin profile", label: "my contact details and skin profile", body: "Name, age, contact details, main concerns and the skin details in your profile. Always shared, so the clinic knows who you are." },
  { key: "reports", title: "Skin results and PDF reports", label: "my skin results and PDF reports, which show the photograph they were made from", body: "Results from the day you link the clinic. Each PDF report shows the photo it was made from." },
  { key: "photos", title: "Original photos", label: "my original photographs", body: "The full photo of each shared result, larger than in the report." },
  { key: "lifestyle", title: "Lifestyle answers", label: "my lifestyle answers", body: "Only if you answered the questionnaire." },
  { key: "health", title: "Health answers", label: "my health answers", body: "Only if you also agreed to health answers." },
  { key: "history", title: "Earlier results", label: "results from before I linked this clinic", body: "The kinds ticked above, from before you linked this clinic." },
] as const;
export type SharingKey = (typeof SHARING)[number]["key"];

/** The clinic wording with the clinic and the chosen information filled in, as the database stores it. */
export function sharingWording(clinic: string, chosen: readonly string[]) {
  const labels = SHARING.filter((s) => chosen.includes(s.key)).map((s) => s.label);
  return CONSENTS.clinic_sharing.wording.replace("[clinic]", clinic).replace("[selected information]", labels.join("; "));
}

/** Shown beside the camera, before a photo is taken or uploaded. */
export const PHOTO_DISCLOSURE: readonly string[] = [
  "Use a photo of your own face only, not someone else’s and not a child’s.",
  "The part of your photo showing your face goes to an AI model run by Anthropic, outside Malaysia. Your name and contact details are not sent.",
  "The photo and report are stored privately in the United States. A clinic can see them only if you share them with it.",
  "The AI describes how skin looks and can be wrong. It is not a medical diagnosis. Your photo is not used to train AI models.",
];
