// Turning the mobile number on a client's profile into the international form WhatsApp links need.

/** Country calling codes for the countries a profile can choose. */
const CALLING_CODE: Record<string, string> = {
  MY: "60", SG: "65", ID: "62", TH: "66", PH: "63", VN: "84", BN: "673", KH: "855", MM: "95", LA: "856",
  CN: "86", HK: "852", TW: "886", JP: "81", KR: "82", IN: "91", AE: "971", SA: "966", AU: "61", NZ: "64",
  GB: "44", IE: "353", DE: "49", FR: "33", NL: "31", IT: "39", ES: "34", CH: "41", US: "1", CA: "1",
};

/**
 * "012-345 6789" (Malaysia) → "60123456789"; "+65 9123 4567" → "6591234567".
 * Returns null when the number can't be read with confidence, so WhatsApp asks for the contact instead.
 */
export function whatsappNumber(mobile: string | null | undefined, country: string | null | undefined) {
  if (!mobile) return null;
  const typed = mobile.trim();
  let digits = typed.replace(/\D/g, "");
  if (!digits) return null;
  if (typed.startsWith("+")) return digits.length >= 8 ? digits : null;
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
    return digits.length >= 8 ? digits : null;
  }
  const code = CALLING_CODE[(country ?? "").toUpperCase()];
  if (!code) return null;
  if (digits.startsWith("0")) return code + digits.slice(1); // local trunk prefix
  if (digits.startsWith(code) && digits.length >= code.length + 8) return digits; // already international
  return code + digits;
}
