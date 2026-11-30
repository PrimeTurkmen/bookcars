import type { DealStage, DealStatus } from "@/modules/crm/stages";

/**
 * Where a rental sits on the Rent board. The board renders `deal` rows, so every rental
 * needs a linked deal card or the Signed / Uploaded to TARS / Active rental columns stay
 * empty (rentals imported from TARS never had one).
 */
export function dealCardForRental(input: { status: string; tarsDocumentNumber: string | null }): { stage: DealStage; status: DealStatus } {
  if (input.status === "cancelled") return { stage: "closed", status: "lost" };
  if (input.status === "completed" || input.status === "returned") return { stage: "closed", status: "won" };
  if (input.status === "active") return { stage: "handover", status: "open" };
  return { stage: input.tarsDocumentNumber ? "tars" : "contract", status: "open" };
}

export function rentalDealRef(input: { id: string; tarsDocumentNumber: string | null }): string {
  return input.tarsDocumentNumber ? `TARS ${input.tarsDocumentNumber}` : `RNT-${input.id.slice(0, 8).toUpperCase()}`;
}
