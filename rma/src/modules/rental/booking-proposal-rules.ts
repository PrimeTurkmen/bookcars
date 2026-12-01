export interface ChatBookingFacts {
  car: string | null;
  startDate: string | null; // yyyy-mm-dd
  endDate: string | null; // yyyy-mm-dd
  days: number | null;
  dailyRateAed: number | null;
  totalAed: number | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Keep only well-formed values from a model answer; anything doubtful becomes null. */
export function parseChatBookingFacts(value: unknown): ChatBookingFacts {
  const input = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
  const date = (v: unknown) => (typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const amount = (v: unknown, max: number) => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : NaN;
    return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n) : null;
  };
  const facts: ChatBookingFacts = {
    car: text(input.car),
    startDate: date(input.startDate),
    endDate: date(input.endDate),
    days: amount(input.days, 730),
    dailyRateAed: amount(input.dailyRateAed, 100_000),
    totalAed: amount(input.totalAed, 5_000_000),
  };
  // A stated length wins over a model-computed end date: "one week starting Dec 1" is
  // 7 rental days, Dec 1 → Dec 8, even when the reader answers "Dec 7" for the end.
  if (facts.startDate && facts.days) {
    facts.endDate = new Date(Date.parse(facts.startDate) + facts.days * 86_400_000).toISOString().slice(0, 10);
  }
  if (facts.startDate && facts.endDate) {
    const span = Math.round((Date.parse(facts.endDate) - Date.parse(facts.startDate)) / 86_400_000);
    if (span <= 0) facts.endDate = null;
    else if (!facts.days) facts.days = span;
  }
  return facts;
}

/** Fleet cars the customer most likely means: "gls450", "GLS 450", "mercedes gls" all hit MERCEDES GLS450. */
export function matchVehicles<T extends { make: string; model: string }>(car: string | null, vehicles: T[]): T[] {
  if (!car) return [];
  const query = key(car);
  if (query.length < 2) return [];
  const tokens = car.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length >= 2);
  return vehicles.filter((vehicle) => {
    const model = key(vehicle.model);
    const full = key(`${vehicle.make}${vehicle.model}`);
    if (model.length >= 2 && (query.includes(model) || model.includes(query))) return true;
    if (full.includes(query)) return true;
    return tokens.length > 0 && tokens.every((token) => full.includes(token));
  });
}
