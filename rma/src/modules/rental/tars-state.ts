/**
 * Colour state of a rental against TARS (owner rule, 2026-11-30):
 *   red    — contract is open
 *   purple — closed in the CRM, but TARS has not confirmed it closed
 *   green  — TARS confirms the contract is CLOSED
 */
export type TarsState = "open" | "closed_unverified" | "closed_in_tars";

export function tarsState(input: { status: string; tarsDocumentNumber: string | null; tarsStatus: string | null }): TarsState | null {
  if (!input.tarsDocumentNumber || input.status === "cancelled") return null;
  if (input.tarsStatus === "CLOSED") return "closed_in_tars";
  if (input.status === "returned" || input.status === "completed") return "closed_unverified";
  return "open";
}

export const TARS_STATE_LABEL: Record<TarsState, string> = {
  open: "Open in TARS",
  closed_unverified: "Closed in CRM · not verified in TARS",
  closed_in_tars: "Closed in TARS",
};
