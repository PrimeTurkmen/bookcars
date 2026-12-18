/** Which customer-document category a recognised photo is, or null when it is not an identity document. */
export function documentCategoryFromFields(fields: { emiratesId?: unknown; driverLicenseNumber?: unknown; passportNumber?: unknown }): "id" | "license" | "passport" | null {
  if (fields.emiratesId) return "id";
  if (fields.driverLicenseNumber) return "license";
  if (fields.passportNumber) return "passport";
  return null;
}

/** Digits of the sender's phone, or null when the message carries no real number (privacy @lid ids). */
export function senderPhoneDigits(input: { from: string | null; fromPn: string | null }): string | null {
  const raw = input.fromPn?.trim() || (input.from && !input.from.endsWith("@lid") ? input.from.split("@")[0] : "");
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 9 && digits.length <= 15 ? digits : null;
}

/** Name for a card created from WhatsApp: the name printed on the document beats the WhatsApp display name. */
export function intakeCustomerName(recognizedName: unknown, pushName: string | null, digits: string): string {
  if (typeof recognizedName === "string" && recognizedName.trim().length >= 3) return recognizedName.trim();
  if (pushName?.trim()) return pushName.trim();
  return `WhatsApp +${digits}`;
}
