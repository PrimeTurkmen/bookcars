import { describe, expect, it } from "vitest";
import { documentCategoryFromFields, intakeCustomerName, senderPhoneDigits } from "./whatsapp-intake-rules";

describe("WhatsApp document intake rules", () => {
  it("classifies a photo by the identifier that was read", () => {
    expect(documentCategoryFromFields({ emiratesId: "784199012345671" })).toBe("id");
    expect(documentCategoryFromFields({ driverLicenseNumber: "1234567" })).toBe("license");
    expect(documentCategoryFromFields({ passportNumber: "P123" })).toBe("passport");
    
    expect(documentCategoryFromFields({})).toBeNull();
  });

  it("takes the real phone and refuses privacy ids", () => {
    expect(senderPhoneDigits({ from: "123456789012345@lid", fromPn: null })).toBeNull();
    expect(senderPhoneDigits({ from: "123456789012345@lid", fromPn: "971501234567" })).toBe("971501234567");
    expect(senderPhoneDigits({ from: "971501234567@s.whatsapp.net", fromPn: null })).toBe("971501234567");
    expect(senderPhoneDigits({ from: null, fromPn: "12" })).toBeNull();
  });

  it("prefers the name printed on the document", () => {
    expect(intakeCustomerName("TESTER SAMPLE", "Company Ltd", "971501234567")).toBe("TESTER SAMPLE");
    expect(intakeCustomerName(undefined, "Company Ltd", "971501234567")).toBe("Company Ltd");
    expect(intakeCustomerName(undefined, null, "971501234567")).toBe("WhatsApp +971501234567");
  });
});
