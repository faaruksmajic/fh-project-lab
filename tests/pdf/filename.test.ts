import { describe, expect, it } from "vitest";
import { invoicePdfFileName } from "@/pdf/filename";

describe("invoicePdfFileName", () => {
  it("joins client name and number, replacing the slash in the number", () => {
    expect(invoicePdfFileName("Lupon Ventures d.o.o.", "057-10/26")).toBe(
      "Lupon Ventures d.o.o. 057-10-26.pdf",
    );
  });

  it("strips filesystem-unsafe characters from the client name", () => {
    expect(invoicePdfFileName('Horvath "Saudi" <Arabia>: LLC?', "058-11/26")).toBe(
      "Horvath Saudi Arabia LLC 058-11-26.pdf",
    );
  });

  it("replaces a slash in the client name and collapses whitespace", () => {
    expect(invoicePdfFileName("  Lupon / Tech  ", "007-07/24")).toBe("Lupon - Tech 007-07-24.pdf");
  });
});
