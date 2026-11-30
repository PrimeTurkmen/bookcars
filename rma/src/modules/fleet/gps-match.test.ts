import { describe, expect, it } from "vitest";
import { matchCarsToDevices, normPlate } from "./gps-match";

const dev = (imei: string, plate: string, agentId = 1, vin?: string) => ({ imei, plate, agentId, vin });

describe("matchCarsToDevices", () => {
  it("normalises plates", () => {
    expect(normPlate("Q 51353")).toBe("Q51353");
    expect(normPlate("q-51353")).toBe("Q51353");
    expect(normPlate("12")).toBe("");
  });

  it("matches by IMEI first", () => {
    const m = matchCarsToDevices([{ id: "a", imei: "860111000000111", plate: "X 1" }], [dev("860111000000111", "Z 999")]);
    expect(m.get("a")?.by).toBe("imei");
  });

  it("falls back to plate when the car has no IMEI (TARS-created cars)", () => {
    const m = matchCarsToDevices([{ id: "a", plate: "Q 51353" }], [dev("111", "Q51353")]);
    expect(m.get("a")).toMatchObject({ by: "plate" });
  });

  it("falls back to VIN and agent id", () => {
    const vin = "5UX13EU01R9S85429";
    expect(matchCarsToDevices([{ id: "a", vin }], [dev("1", "", 1, vin)]).get("a")?.by).toBe("vin");
    expect(matchCarsToDevices([{ id: "a", pilotDeviceId: "77" }], [dev("1", "", 77)]).get("a")?.by).toBe("agent");
  });

  it("gives one device to one car only", () => {
    const m = matchCarsToDevices(
      [{ id: "a", plate: "Q 51353" }, { id: "b", plate: "Q51353" }],
      [dev("111", "Q51353")],
    );
    expect(m.size).toBe(1);
  });

  it("matches IMEIs regardless of formatting", () => {
    const m = matchCarsToDevices([{ id: "a", imei: " 0860111000000001 " }], [dev("860111000000001", "")]);
    expect(m.get("a")?.by).toBe("imei");
  });

  it("finds the plate inside Pilot's free-text plate", () => {
    expect(matchCarsToDevices([{ id: "a", plate: "H99779" }], [dev("1", "H99779 BMW M8")]).get("a")?.by).toBe("plate-part");
    expect(matchCarsToDevices([{ id: "a", plate: "A 12345" }], [dev("1", "Dubai A 12345")]).get("a")?.by).toBe("plate-part");
  });

  it("does not match unrelated cars", () => {
    expect(matchCarsToDevices([{ id: "a", plate: "A 111" }], [dev("1", "B 222")]).size).toBe(0);
  });
});
