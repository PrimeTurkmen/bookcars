import { describe, expect, it } from "vitest";
import { publicPhotoUrl } from "./website";

describe("public website photos", () => {
  it("allows public HTTPS photos and resolves managed uploads", () => {
    expect(publicPhotoUrl("https://cdn.example.com/car.jpg")).toBe("https://cdn.example.com/car.jpg");
    expect(publicPhotoUrl("/site-cars/car.jpg")).toBe("https://crm.rma.network/site-cars/car.jpg");
  });

  it("rejects local paths, scripts and non-image data", () => {
    expect(publicPhotoUrl("/api/files/private")).toBeNull();
    expect(publicPhotoUrl("javascript:alert(1)")).toBeNull();
    expect(publicPhotoUrl("data:text/html;base64,PHNjcmlwdD4=")).toBeNull();
  });
});

import { cardPhotoUrl, frameWindow, normalizeFrame } from "./website";

describe("website photo framing", () => {
  it("centres by default and clamps bad input", () => {
    expect(normalizeFrame(undefined)).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(normalizeFrame({ x: -20, y: 400, zoom: 99 })).toEqual({ x: 0, y: 100, zoom: 3 });
    expect(normalizeFrame({ x: "abc", y: null, zoom: "0.1" })).toEqual({ x: 50, y: 50, zoom: 0.5 });
  });

  it("cuts a centred 4:3 window out of a tall phone photo", () => {
    const view = frameWindow(960, 1280, { x: 50, y: 50, zoom: 1 });
    expect(view).toEqual({ left: 0, top: 280, width: 960, height: 720 });
  });

  it("moves the window with the position and widens it when zoomed out", () => {
    expect(frameWindow(960, 1280, { x: 50, y: 100, zoom: 1 }).top).toBe(560);
    const wide = frameWindow(960, 1280, { x: 50, y: 50, zoom: 0.5 });
    expect(wide.width).toBe(1920);
    expect(wide.left).toBe(-480);
  });

  it("builds the framed card address only for managed uploads", () => {
    expect(cardPhotoUrl({ url: "/site-cars/car.jpg", name: "a", frame: { x: 40, y: 62.5, zoom: 0.8 } }, "https://crm.rma.network"))
      .toBe("https://crm.rma.network/site-cars/card/car.jpg?x=40&y=62.5&z=0.8&v=3");
    expect(cardPhotoUrl({ url: "https://cdn.example.com/car.jpg", name: "a" })).toBe("https://cdn.example.com/car.jpg");
    expect(cardPhotoUrl({ url: "/api/files/private", name: "a" })).toBeNull();
  });
});
