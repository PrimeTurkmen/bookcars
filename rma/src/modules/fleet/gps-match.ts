// Matching CRM cars to live Pilot devices.
//
// The fleet page used to join on an exact IMEI only. Cars created by the TARS
// sync (plate + VIN, no IMEI) or typed in by hand therefore never got a live
// position — about half of the fleet showed "Parked" with no GPS even though
// the tracker was installed and online. Match order: IMEI, Pilot agent id,
// VIN, normalised plate. Each device is claimed by one car only.

export interface MatchableCar {
  id: string;
  imei?: string | null;
  pilotDeviceId?: string | null;
  vin?: string | null;
  plate?: string | null;
}

export interface MatchableDevice {
  imei: string;
  agentId?: number | string | null;
  plate?: string | null;
  vin?: string | null;
}

export type MatchBy = "imei" | "agent" | "vin" | "plate" | "plate-part";

/** IMEI as digits only — Pilot/CRM disagree on spaces, quotes, leading zeros. */
export function normImei(v: string | null | undefined): string {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return d.length >= 6 ? d : "";
}

/**
 * Pilot's plate field is free text: "H99779 BMW M8", "Dubai A 12345". Return
 * every 1-3 word window that looks like a plate (has a digit, >= 3 chars).
 */
export function plateWindows(raw: string | null | undefined): string[] {
  const words = String(raw ?? "").trim().split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (let size = 1; size <= 3; size++) {
    for (let i = 0; i + size <= words.length; i++) {
      const k = normPlate(words.slice(i, i + size).join(""));
      if (k && /\d/.test(k)) out.add(k);
    }
  }
  return [...out];
}

/** "Q 51353", "q51353", "Q-51353" → "Q51353". Empty/short → "" (never matches). */
export function normPlate(p: string | null | undefined): string {
  const s = String(p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length >= 3 ? s : "";
}

function normVin(v: string | null | undefined): string {
  const s = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length >= 11 ? s : "";
}

export function matchCarsToDevices<D extends MatchableDevice>(
  cars: MatchableCar[],
  devices: D[],
): Map<string, { device: D; by: MatchBy }> {
  const out = new Map<string, { device: D; by: MatchBy }>();
  const taken = new Set<D>();
  const index = (key: (d: D) => string) => {
    const m = new Map<string, D>();
    for (const d of devices) {
      const k = key(d);
      if (k && !m.has(k)) m.set(k, d);
    }
    return m;
  };
  const steps: Array<[MatchBy, Map<string, D>, (c: MatchableCar) => string]> = [
    ["imei", index((d) => normImei(d.imei)), (c) => normImei(c.imei)],
    ["agent", index((d) => (d.agentId == null ? "" : String(d.agentId))), (c) => c.pilotDeviceId?.trim() ?? ""],
    ["vin", index((d) => normVin(d.vin)), (c) => normVin(c.vin)],
    ["plate", index((d) => normPlate(d.plate)), (c) => normPlate(c.plate)],
  ];
  // Last resort: the car's plate appears inside Pilot's free-text plate.
  const partIdx = new Map<string, D>();
  for (const d of devices) for (const k of plateWindows(d.plate)) if (!partIdx.has(k)) partIdx.set(k, d);
  for (const [by, idx, carKey] of steps) {
    for (const car of cars) {
      if (out.has(car.id)) continue;
      const k = carKey(car);
      const d = k ? idx.get(k) : undefined;
      if (d && !taken.has(d)) {
        out.set(car.id, { device: d, by });
        taken.add(d);
      }
    }
  }
  for (const car of cars) {
    if (out.has(car.id)) continue;
    const k = normPlate(car.plate);
    const d = k ? partIdx.get(k) : undefined;
    if (d && !taken.has(d)) {
      out.set(car.id, { device: d, by: "plate-part" });
      taken.add(d);
    }
  }
  return out;
}
