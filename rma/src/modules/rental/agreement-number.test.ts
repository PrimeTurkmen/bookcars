import { describe, expect, it } from "vitest";
import { agreementDateKey, nextAgreementNumber } from "./agreement-number";

describe("RMA agreement numbers", () => {
  const dec1 = new Date("2026-12-01T13:00:00Z");
  it("uses the contract start date in Dubai", () => {
    expect(agreementDateKey(dec1)).toBe("2026-1201");
    expect(agreementDateKey(new Date("2026-12-01T21:30:00Z"))).toBe("2026-1202"); // 01:30 next day in Dubai
  });
  it("starts each day at 1 and continues in order", () => {
    expect(nextAgreementNumber(dec1, [])).toBe("2026-1201-1");
    expect(nextAgreementNumber(dec1, ["2026-1201-1"])).toBe("2026-1201-2");
    expect(nextAgreementNumber(dec1, ["2026-1201-1", "2026-1201-3"])).toBe("2026-1201-4");
  });
  it("counts the hand-written variants of the same day and ignores other days and formats", () => {
    expect(nextAgreementNumber(new Date("2026-11-05T13:00:00Z"), ["2026-1105-02", "2026-1105-3", "2026-1108-1", "55606-3350", null])).toBe("2026-1105-4");
    expect(nextAgreementNumber(new Date("2026-11-27T13:00:00Z"), ["2026-1127-1", "2026-11-27-2"])).toBe("2026-1127-3");
  });
});
