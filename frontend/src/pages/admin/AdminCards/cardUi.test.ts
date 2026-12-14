import { describe, expect, it } from "vitest";
import { parseStatus, statusText } from "./cardUi";

describe("statusText and parseStatus", () => {
  it("round-trips a status with a CITES appendix", () => {
    const text = statusText({ status_iucn: "EN", cites: "II" });
    expect(text).toBe("EN CITES II");
    expect(parseStatus(text)).toEqual({ status_iucn: "EN", cites: "II" });
  });

  it("reads a status without CITES", () => {
    expect(parseStatus("VU")).toEqual({ status_iucn: "VU", cites: null });
  });

  it("reads CITES alone", () => {
    expect(parseStatus("CITES I")).toEqual({ status_iucn: null, cites: "I" });
  });

  it("still reads the older dot and comma forms", () => {
    expect(parseStatus("EN · CITES II")).toEqual({ status_iucn: "EN", cites: "II" });
    expect(parseStatus("EN, CITES II")).toEqual({ status_iucn: "EN", cites: "II" });
  });

  it("treats an empty field as no status", () => {
    expect(parseStatus("  ")).toEqual({ status_iucn: null, cites: null });
  });
});
