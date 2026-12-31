import { describe, expect, it } from "vitest";
import { creditableCents, giftToReturnCents } from "./refunds.js";

describe("refund math", () => {
  it("credits the full total when nothing has been returned", () => {
    expect(creditableCents({ totalCents: 11160, refundedCents: 0, giftCents: 0, qty: 2, refundedQty: 0 })).toBe(11160);
  });
  it("credits only what's left after a part refund", () => {
    expect(creditableCents({ totalCents: 11160, refundedCents: 5580, giftCents: 0, qty: 2, refundedQty: 1 })).toBe(5580);
  });
  it("counts gift money already returned", () => {
    // $78.12 = $50 gift + $28.12 card; one of two tickets refunded.
    expect(creditableCents({ totalCents: 7812, refundedCents: 1406, giftCents: 5000, qty: 2, refundedQty: 1 })).toBe(3906);
  });
  it("returns the whole gift amount across uneven part refunds", () => {
    const order = { giftCents: 5000, qty: 3 };
    const parts = [0, 1, 2].map((n) => giftToReturnCents({ ...order, fromQty: n, toQty: n + 1 }));
    expect(parts.reduce((a, b) => a + b, 0)).toBe(5000);
  });
  it("returns nothing when no tickets are retired or no gift was used", () => {
    expect(giftToReturnCents({ giftCents: 5000, qty: 2, fromQty: 0, toQty: 0 })).toBe(0);
    expect(giftToReturnCents({ giftCents: 0, qty: 2, fromQty: 0, toQty: 2 })).toBe(0);
  });
});
