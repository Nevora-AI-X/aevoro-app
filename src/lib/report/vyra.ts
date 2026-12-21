/**
 * What the PDF report says about VYRA, AEVORO's device, in section E "Meet VYRA".
 *
 * Only AEVORO's own approved wording goes here, word for word. It is general information about
 * the device: the same in every report, never based on the client's photo or results, and with
 * no medical claims, no treatment settings and no promise of results.
 *
 * Every PDF is sealed when it is made and never rebuilt, so a change here only reaches reports
 * made after it. Change TEMPLATE_VERSION in document.tsx in the same commit.
 */
export type VyraAbout = {
  /** A short line under the name: what kind of device VYRA is. */
  tagline: string;
  /** What VYRA is, in one or two sentences. */
  whatItIs: string;
  /** What VYRA does: two to four short points. */
  whatItDoes: string[];
  /** How a clinic uses VYRA in a treatment, and what a client can expect. */
  inTreatment: string;
  /** Who at AEVORO approved this wording, and the date (YYYY-MM-DD). Kept as a record, not printed. */
  approvedBy: string;
  approvedOn: string;
  /** Marks made-up wording for a design preview. A real report is never issued with it. */
  sample?: true;
};

/**
 * AEVORO's approved description of VYRA. Null until AEVORO supplies and approves it:
 * until then, section E only says that VYRA is AEVORO's device.
 */
export const VYRA_ABOUT: VyraAbout | null = null;
