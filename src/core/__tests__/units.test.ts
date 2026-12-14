import { describe, expect, it } from "vitest";
import { atomicToDecimal, decimalToAtomic, formatAtomic, formatFixed } from "../units";

describe("atomic amount helpers", () => {
  it("converts human decimals to 7-decimal atomic units without floating point", () => {
    expect(decimalToAtomic("0.05", 7)).toBe("500000");
    expect(decimalToAtomic("1", 7)).toBe("10000000");
    expect(decimalToAtomic("0.0000001", 7)).toBe("1");
    expect(decimalToAtomic("123.4567890", 7)).toBe("1234567890");
  });

  it("rejects malformed or over-precise amounts", () => {
    expect(() => decimalToAtomic("-1", 7)).toThrow();
    expect(() => decimalToAtomic("abc", 7)).toThrow();
    expect(() => decimalToAtomic("0.00000001", 7)).toThrow();
  });

  it("formats atomic values for humans", () => {
    expect(atomicToDecimal("500000", 7)).toBe("0.05");
    expect(atomicToDecimal("10000000", 7)).toBe("1");
    expect(formatFixed("1000000", 7, 2)).toBe("0.10");
    expect(formatFixed("10000000", 7, 2)).toBe("1.00");
    expect(formatFixed("500000", 7, 2)).toBe("0.05");
    expect(formatAtomic("12345000000", 7, 2)).toBe("1,234.5");
  });
});
