/** The lines every fee email shares (ET, 11 December 2026): the dollar amount for a client abroad, and the bank transfer. */
import { BRAND } from "../shared/brand";
import type { DollarQuote } from "./exchangeRate";

const usd = (amount: number) => `US$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rateText = (rate: number) => `₦${rate.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** For a client abroad: the amount in dollars at the day's rate. Empty for a client in Nigeria. */
export function dollarLines(quote: DollarQuote | null): string[] {
  return quote ? [`In US dollars: ${usd(quote.dollars)}, at today's rate of ${rateText(quote.rate)} to the dollar.`] : [];
}

/**
 * The account to pay into by bank transfer, with the reference that lets Finance match the payment to the fee. `only`:
 * for a client abroad, the transfer is the way to pay (Paystack does not work for them; ET, 11 December 2026).
 */
export function transferLines(reference: string, only = false): string[] {
  const account = BRAND.transferAccount;
  return [
    only ? "Pay by bank transfer:" : "Or pay by bank transfer:",
    `Bank: ${account.bank}`,
    `Account name: ${account.accountName}`,
    `Account number: ${account.accountNumber}`,
    `SWIFT code: ${account.swift}`,
    `Please put ${reference} in the transfer description, so we can match your payment.`,
  ];
}
