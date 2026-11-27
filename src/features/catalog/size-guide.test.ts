import { describe, expect, it } from "vitest";
import {
  cmToIn,
  feetAndInches,
  inToCm,
  mannequinForHeight,
  matchSize,
  sizeForChest,
} from "./size-guide";

/* The client's "Size & Mannequin display criteria" table. */

const ft = (feet: number, inches: number) => feet * 12 + inches;

describe("sizeForChest", () => {
  it("follows the client's chest ranges", () => {
    expect(sizeForChest(38).row.size).toBe("S");
    expect(sizeForChest(40).row.size).toBe("M");
    expect(sizeForChest(42).row.size).toBe("L");
    expect(sizeForChest(44.5).row.size).toBe("XL");
  });

  it("gives a shared end to the larger size", () => {
    expect(sizeForChest(37).row.size).toBe("S");
    expect(sizeForChest(39).row.size).toBe("M");
    expect(sizeForChest(41).row.size).toBe("L");
    expect(sizeForChest(43).row.size).toBe("XL");
    expect(sizeForChest(46)).toEqual(
      expect.objectContaining({ fit: "within" }),
    );
  });

  it("uses the nearest size off the chart, and says so", () => {
    expect(sizeForChest(35)).toMatchObject({
      row: { size: "S" },
      fit: "below",
    });
    expect(sizeForChest(48)).toMatchObject({
      row: { size: "XL" },
      fit: "above",
    });
  });
});

describe("mannequinForHeight", () => {
  const pick = (inches: number) => mannequinForHeight(inches).label;

  it("follows the client's height ranges", () => {
    expect(pick(ft(5, 6))).toBe("5′8″");
    expect(pick(ft(5, 10))).toBe("5′10″");
    expect(pick(ft(6, 0))).toBe("6′0″");
    expect(pick(ft(6, 3))).toBe("6′2″");
  });

  it("gives a shared end to the taller mannequin", () => {
    expect(pick(ft(5, 5))).toBe("5′8″");
    expect(pick(ft(5, 9))).toBe("5′10″");
    expect(pick(ft(5, 11))).toBe("6′0″");
    expect(pick(ft(6, 1))).toBe("6′2″");
    expect(pick(ft(6, 4))).toBe("6′2″");
  });

  it("uses the nearest mannequin off the chart", () => {
    expect(pick(ft(5, 2))).toBe("5′8″");
    expect(pick(ft(6, 7))).toBe("6′2″");
  });

  it("works from centimetres", () => {
    expect(pick(175 / 2.54)).toBe("5′8″"); // 5′8.9″
    expect(pick(178 / 2.54)).toBe("5′10″"); // 5′10.1″
  });
});

describe("unit helpers", () => {
  it("converts and formats", () => {
    expect(inToCm(40)).toBe(102);
    expect(feetAndInches(71.6)).toBe("6′0″");
    expect(feetAndInches(69)).toBe("5′9″");
  });
});

describe("cmToIn", () => {
  it("converts to one decimal", () => {
    expect(cmToIn(91)).toBe(35.8);
  });
});

describe("matchSize", () => {
  const sizes = [{ label: "Small" }, { label: "m" }, { label: "XXL" }];

  it("matches however the product spells the size", () => {
    expect(matchSize(sizes, "S")).toEqual({ label: "Small" });
    expect(matchSize(sizes, "M")).toEqual({ label: "m" });
    expect(matchSize(sizes, "2XL")).toEqual({ label: "XXL" });
  });

  it("is null when the product doesn't come in that size", () => {
    expect(matchSize(sizes, "XS")).toBeNull();
  });
});
