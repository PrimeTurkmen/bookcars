/**
 * Actual renter periods inside one rental / TARS contract.
 * TARS holds one contract holder; the car may really be with someone else for part of the
 * term. A charge belongs to whoever had the car at the event timestamp.
 */
export interface ActualRenterPeriod {
  customerId: string;
  startAt: Date;
  /** null = until the rental ends. */
  endAt: Date | null;
}

function covers(period: Pick<ActualRenterPeriod, "startAt" | "endAt">, at: Date): boolean {
  return period.startAt.getTime() <= at.getTime() && (period.endAt == null || at.getTime() < period.endAt.getTime());
}

/** Actual renter at the event time, otherwise the contract holder. */
export function responsibleCustomerId(contractCustomerId: string, periods: ActualRenterPeriod[], occurredAt: Date): string {
  const match = periods.filter((period) => covers(period, occurredAt)).sort((a, b) => b.startAt.getTime() - a.startAt.getTime())[0];
  return match?.customerId ?? contractCustomerId;
}

export function assertActualRenterPeriod(
  period: Pick<ActualRenterPeriod, "startAt" | "endAt">,
  rentalStart: Date,
  existing: Array<Pick<ActualRenterPeriod, "startAt" | "endAt">>,
): void {
  if (!(period.startAt instanceof Date) || Number.isNaN(period.startAt.getTime())) throw new Error("Valid start date and time is required");
  if (period.endAt != null && Number.isNaN(period.endAt.getTime())) throw new Error("End date and time is invalid");
  if (period.endAt != null && period.endAt.getTime() <= period.startAt.getTime()) throw new Error("The period must end after it starts");
  if (period.startAt.getTime() < rentalStart.getTime()) throw new Error("The period cannot start before the rental starts");
  const end = period.endAt?.getTime() ?? Infinity;
  for (const other of existing) {
    const otherEnd = other.endAt?.getTime() ?? Infinity;
    if (period.startAt.getTime() < otherEnd && other.startAt.getTime() < end) {
      throw new Error("This period overlaps another actual renter on the same rental; end the earlier period first");
    }
  }
}
