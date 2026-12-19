import { describe, expect, it } from "vitest";
import { generateMailboxPassword, mailboxConfig, normalizeLocalPart, parseMailboxList } from "./rules";

describe("parseMailboxList", () => {
  const out = [
    "* info@rma.network ( 5.0K / ~ ) [0%]",
    "",
    "* \x1b[1mruslan@rma.network\x1b[0m ( 676K / ~ ) [0%]",
    "* other@example.com ( 0 / ~ ) [0%]",
    "* booking@rma.network ( 0 / ~ ) [0%]",
  ].join("\n");

  it("reads boxes of the domain, sorted, with usage and protection", () => {
    expect(parseMailboxList(out, "rma.network", ["ruslan@rma.network"])).toEqual([
      { address: "booking@rma.network", used: "0", protected: false },
      { address: "info@rma.network", used: "5.0K", protected: false },
      { address: "ruslan@rma.network", used: "676K", protected: true },
    ]);
  });
});

describe("normalizeLocalPart", () => {
  it("accepts and lowercases simple names, drops a typed domain", () => {
    expect(normalizeLocalPart(" Lilia ")).toBe("lilia");
    expect(normalizeLocalPart("sales.team@rma.network")).toBe("sales.team");
    expect(normalizeLocalPart("a")).toBe("a");
  });
  it.each(["", "лилия", "-x", "x-", "a..b", "a b", "a+b", "x".repeat(41)])("rejects %j", (v) => {
    expect(() => normalizeLocalPart(v)).toThrow();
  });
});

describe("generateMailboxPassword", () => {
  it("is 14 characters without look-alike characters", () => {
    const p = generateMailboxPassword();
    expect(p).toHaveLength(14);
    expect(p).not.toMatch(/[0O1lI]/);
  });
});

describe("mailboxConfig", () => {
  it("is off without a container and protects the TARS box by default", () => {
    expect(mailboxConfig({} as NodeJS.ProcessEnv)).toBeNull();
    const c = mailboxConfig({ MAILSERVER_CONTAINER: "rma-mail" } as unknown as NodeJS.ProcessEnv)!;
    expect(c).toMatchObject({ container: "rma-mail", domain: "rma.network", tenantSlug: "rma", webmailUrl: "https://mail.rma.network" });
    expect(c.protected).toEqual(["ruslan@rma.network"]);
  });
});
