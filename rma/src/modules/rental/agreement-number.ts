/**
 * RMA agreement numbers: YYYY-MMDD-N — the contract's start date in Dubai and the order
 * of the contract on that date (2026-1105-1, 2026-1105-2, …). Existing contracts were
 * numbered by hand, so the same day also appears as "2026-11-05-02" or "2026-1105-02";
 * all of those count when finding the next free number.
 */
const PATTERN = /^(\d{4})-?(\d{2})-?(\d{2})-0*(\d{1,3})$/;

export function agreementDateKey(startDate: Date): string {
  const dubai = new Date(startDate.getTime() + 4 * 3_600_000).toISOString();
  return `${dubai.slice(0, 4)}-${dubai.slice(5, 7)}${dubai.slice(8, 10)}`;
}

export function nextAgreementNumber(startDate: Date, existing: Array<string | null | undefined>): string {
  const key = agreementDateKey(startDate);
  let highest = 0;
  for (const value of existing) {
    const match = value?.trim().match(PATTERN);
    if (match && `${match[1]}-${match[2]}${match[3]}` === key) highest = Math.max(highest, Number(match[4]));
  }
  return `${key}-${highest + 1}`;
}
