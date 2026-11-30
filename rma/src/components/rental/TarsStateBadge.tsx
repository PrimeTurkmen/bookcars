import { TARS_STATE_LABEL, tarsState } from "@/modules/rental/tars-state";

const TONE = {
  open: "bg-red-600 text-white",
  closed_unverified: "bg-purple-600 text-white",
  closed_in_tars: "bg-green-600 text-white",
} as const;

export function TarsStateBadge({ status, tarsDocumentNumber, tarsStatus }: { status: string; tarsDocumentNumber?: string | null; tarsStatus?: string | null }) {
  const state = tarsState({ status, tarsDocumentNumber: tarsDocumentNumber ?? null, tarsStatus: tarsStatus ?? null });
  if (!state) return null;
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONE[state]}`}>{TARS_STATE_LABEL[state]}</span>;
}
