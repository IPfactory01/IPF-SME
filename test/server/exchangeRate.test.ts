import { afterEach, describe, expect, it, vi } from "vitest";
import { dollarQuote, dollarRateToday, isAbroad, quoteFor, resetDollarRateForTests } from "@server/exchangeRate";
import { feeReminderEmail } from "@server/reminders";
import { dollarLines } from "@server/feeTransfer";

const feed = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

/** The dollar amount a client abroad is given (ET, 11 December 2026): the day's rate plus ₦50. Fictional amounts. */
describe("the dollar amount for a client abroad", () => {
  afterEach(() => resetDollarRateForTests());

  it("adds ₦50 to the day's rate and gives the dollars to the cent", () => {
    expect(dollarQuote(470_000, 1395.29)).toEqual({ rate: 1445.29, dollars: 325.2 });
    expect(dollarLines(dollarQuote(470_000, 1395.29))).toEqual(["In US dollars: US$325.20, at today's rate of ₦1,445.29 to the dollar."]);
  });

  it("treats a business in Nigeria, or one with no country, as at home", () => {
    expect(isAbroad("United States")).toBe(true);
    expect(isAbroad("Nigeria")).toBe(false);
    expect(isAbroad(" nigeria ")).toBe(false);
    expect(isAbroad(null)).toBe(false);
  });

  it("reads the rate once a day, and gives no dollar figure when the feed fails or looks wrong", async () => {
    const good = feed({ result: "success", rates: { NGN: 1400 } });
    expect(await quoteFor("United States", 470_000, good as unknown as typeof fetch)).toEqual({ rate: 1450, dollars: 324.14 });
    expect(await quoteFor("United States", 470_000, good as unknown as typeof fetch)).toEqual({ rate: 1450, dollars: 324.14 });
    expect(good).toHaveBeenCalledTimes(1);
    expect(await quoteFor("Nigeria", 470_000, good as unknown as typeof fetch)).toBeNull();
    resetDollarRateForTests();
    expect(await dollarRateToday(feed({ result: "success", rates: { NGN: 1.4 } }) as unknown as typeof fetch)).toBeNull();
    expect(await dollarRateToday(feed({}, 500) as unknown as typeof fetch)).toBeNull();
    expect(await dollarRateToday((async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch)).toBeNull();
  });

  it("puts the dollars under the naira amount in a fee reminder, and leaves them out for a client at home", () => {
    const fee = { name: "Ada Okafor", title: "Digital Marketing", label: "Month 2 service fee", left: 470_000, dueOn: "2026-12-02", reference: "TS-F-000012", payUrl: "https://ipfactory.example.test/pay/fee/12/token", roomUrl: "https://ipfactory.example.test/dashboard" };
    expect(feeReminderEmail({ ...fee, stage: "today", quote: dollarQuote(470_000, 1395.29) }).body).toContain("is due today: ₦470,000.\nIn US dollars: US$325.20, at today's rate of ₦1,445.29 to the dollar.");
    expect(feeReminderEmail({ ...fee, stage: "today" }).body).not.toContain("US$");
  });
});
