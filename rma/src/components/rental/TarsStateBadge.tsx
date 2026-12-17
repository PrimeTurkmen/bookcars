"use client";

import { tarsState } from "@/modules/rental/tars-state";
import { useTr } from "@/platform/i18n/client";

const TONE = {
  open: "bg-red-600 text-white",
  closed_unverified: "bg-purple-600 text-white",
  closed_in_tars: "bg-green-600 text-white",
} as const;

export function TarsStateBadge({ status, tarsDocumentNumber, tarsStatus }: { status: string; tarsDocumentNumber?: string | null; tarsStatus?: string | null }) {
  const tr = useTr();
  const state = tarsState({ status, tarsDocumentNumber: tarsDocumentNumber ?? null, tarsStatus: tarsStatus ?? null });
  if (!state) return null;
  const label = {
    open: tr("Open in TARS", "Открыт в TARS"),
    closed_unverified: tr("Closed in CRM · not verified in TARS", "Закрыт в CRM · в TARS не подтверждён"),
    closed_in_tars: tr("Closed in TARS", "Закрыт в TARS"),
  }[state];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONE[state]}`}>{label}</span>;
}
