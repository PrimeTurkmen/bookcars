import { afterEach, describe, expect, it, vi } from "vitest";
import { selectTarsContractAttachment, TarsClient, type TarsRental } from "./client";

function rental(attachments: TarsRental["attachments"]): TarsRental {
  return { documentNumber: "2026-1116-1", did: "did:rta:test", attachments };
}

afterEach(() => vi.restoreAllMocks());

describe("selectTarsContractAttachment", () => {
  it("selects the labelled contract PDF, not a customer document", () => {
    const selected = selectTarsContractAttachment(rental([
      { label: "Emirates ID", url: "https://tars.rta.ae/files/eid.pdf" },
      { label: "Signed rental contract", url: "https://tars.rta.ae/files/contract.pdf" },
    ]));
    expect(selected?.url).toBe("https://tars.rta.ae/files/contract.pdf");
  });

  it("accepts one unambiguous PDF and rejects ambiguous attachments", () => {
    expect(selectTarsContractAttachment(rental([{ url: "/files/only.pdf?download=1" }]))?.url).toBe("/files/only.pdf?download=1");
    expect(selectTarsContractAttachment(rental([{ url: "/files/a.pdf" }, { url: "/files/b.pdf" }]))).toBeNull();
    expect(selectTarsContractAttachment(rental([{ label: "Mulkiya", url: "/files/mulkiya.jpg" }]))).toBeNull();
  });
});

describe("TarsClient contract downloads", () => {
  it("finds dashed document numbers in the full rental list when search misses them", async () => {
    const client = Object.create(TarsClient.prototype) as TarsClient;
    const expected = { documentNumber: "2026-12-04-1", did: "did:51646245:202612041" };
    client.listRentals = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([expected]);

    await expect(client.getRentalByDocumentNumber(expected.documentNumber)).resolves.toEqual(expected);
    expect(client.listRentals).toHaveBeenNthCalledWith(1, { size: 100, q: expected.documentNumber });
    expect(client.listRentals).toHaveBeenNthCalledWith(2, { size: 100 });
  });

  it("downloads agency attachments through the API prefix", async () => {
    const client = new TarsClient({ orgDid: "did:rta:51646245", cookieHeader: "session" });
    client.getRentalByDocumentNumber = async () => rental([{ label: "Contract", url: "/agencies/did:rta:51646245/uploads/contract.pdf" }]);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(Buffer.from("%PDF-test"), { status: 200 }));

    await expect(client.downloadContract("2026-12-04-1")).resolves.toEqual({ bytes: Buffer.from("%PDF-test"), filename: "contract.pdf" });
    expect(fetchMock.mock.calls[0][0].toString()).toBe("https://tars.rta.ae/api/agencies/did:rta:51646245/uploads/contract.pdf");
  });
});
