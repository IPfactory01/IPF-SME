/**
 * Today's dollar rate for fee emails to a client abroad (ET, 11 December 2026): the day's naira-per-dollar rate less
 * ₦30 (BRAND.dollarRateMarginNaira), so the transfer covers what the bank takes. Read once per Lagos day from a free
 * public rates feed (no key); if it cannot be read, the email gives the naira amount only, never a guessed rate.
 */
import { lagosDay } from "../shared/agreement";
import { BRAND } from "../shared/brand";

export const RATES_URL = "https://open.er-api.com/v6/latest/USD";
let cached: { day: string; rate: number } | null = null;

/** Clears the day's cached rate. Tests only. */
export function resetDollarRateForTests() {
  cached = null;
}

/** The day's naira-per-dollar rate, or null when the feed cannot be read or looks wrong. */
export async function dollarRateToday(fetcher: typeof fetch = fetch, now = new Date()): Promise<number | null> {
  const day = lagosDay(now);
  if (cached?.day === day) return cached.rate;
  try {
    const response = await fetcher(RATES_URL, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return null;
    const body = await response.json() as { result?: string; rates?: Record<string, number> };
    const rate = body.rates?.NGN;
    // A naira rate outside this band is a broken feed, not the market: better no dollar figure than a wrong one.
    if (body.result !== "success" || typeof rate !== "number" || rate < 500 || rate > 10_000) return null;
    cached = { day, rate };
    return rate;
  } catch {
    return null;
  }
}

export type DollarQuote = { rate: number; dollars: number };

/** A naira amount in dollars at the day's rate plus the margin: the rate shown and the dollars, up to the next cent. */
export function dollarQuote(naira: number, marketRate: number): DollarQuote {
  const rate = Math.round((marketRate + BRAND.dollarRateMarginNaira) * 100) / 100;
  // Rounded up to the cent, so a transfer of the dollars shown never falls short of the fee.
  return { rate, dollars: Math.ceil(Math.round((naira / rate) * 1e6) / 1e4) / 100 };
}

/** Whether a business is abroad: a country is recorded and it is not Nigeria. */
export const isAbroad = (country: string | null | undefined) => Boolean(country && !/^\s*(nigeria|ng|nga)\s*$/i.test(country));

/** The quote for a client abroad today, or null for a client in Nigeria or when the rate cannot be read. */
export async function quoteFor(country: string | null | undefined, naira: number, fetcher: typeof fetch = fetch): Promise<DollarQuote | null> {
  if (!isAbroad(country)) return null;
  const rate = await dollarRateToday(fetcher);
  return rate === null ? null : dollarQuote(naira, rate);
}
