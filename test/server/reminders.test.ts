import { describe, expect, it, vi } from "vitest";
import { reviewReminderEmail, sessionReminderEmail, clockReminderEmail, feePausedLeadEmail, feeReminderEmail, feeStageOn, isCronRequest, isQuietHour, itemsReminderEmail, itemStagesOn, outstandingLeadEmail } from "@server/reminders";

/** The morning reminders (R12, R16, R57): their windows, quiet hours, the secret, and the words. Fictional businesses. */
describe("when each reminder goes", () => {
  it("reminds of a fee five days before to the day before, on the day, three days late and seven days late", () => {
    expect(feeStageOn("2026-11-20", "2026-11-14")).toBeNull();
    expect(feeStageOn("2026-11-20", "2026-11-15")).toBe("soon");
    expect(feeStageOn("2026-11-20", "2026-11-19")).toBe("soon");
    expect(feeStageOn("2026-11-20", "2026-11-20")).toBe("today");
    expect(feeStageOn("2026-11-20", "2026-11-22")).toBe("today");
    expect(feeStageOn("2026-11-20", "2026-11-23")).toBe("late_3");
    expect(feeStageOn("2026-11-20", "2026-11-27")).toBe("late_7");
    expect(feeStageOn("2026-11-20", "2026-12-04")).toBeNull();
  });

  it("reminds of an item two days before and two days after, and tells the lead from three days after", () => {
    expect(itemStagesOn("2026-11-20", "2026-11-17")).toEqual([]);
    expect(itemStagesOn("2026-11-20", "2026-11-18")).toEqual(["soon"]);
    expect(itemStagesOn("2026-11-20", "2026-11-20")).toEqual([]);
    expect(itemStagesOn("2026-11-20", "2026-11-22")).toEqual(["late"]);
    expect(itemStagesOn("2026-11-20", "2026-11-23")).toEqual(["late", "lead"]);
    expect(itemStagesOn("2026-11-20", "2026-11-30")).toEqual(["lead"]);
    expect(itemStagesOn("2026-11-20", "2026-12-01")).toEqual([]);
  });

  it("sends nothing between 9pm and 7am Lagos time", () => {
    expect(isQuietHour(new Date("2026-11-12T06:31:00Z"))).toBe(false); // 07:31 in Lagos
    expect(isQuietHour(new Date("2026-11-12T05:59:00Z"))).toBe(true); // 06:59
    expect(isQuietHour(new Date("2026-11-12T19:59:00Z"))).toBe(false); // 20:59
    expect(isQuietHour(new Date("2026-11-12T20:00:00Z"))).toBe(true); // 21:00
  });

  it("answers only Vercel Cron's secret, and nobody when no secret is set", () => {
    expect(isCronRequest("Bearer correct-secret", "correct-secret")).toBe(true);
    expect(isCronRequest("Bearer wrong", "correct-secret")).toBe(false);
    expect(isCronRequest(undefined, "correct-secret")).toBe(false);
    expect(isCronRequest("Bearer ", "")).toBe(false);
  });
});

describe("the reminder emails", () => {
  const fee = { name: "Ada Okafor", title: "Digital Marketing", label: "Month 2 service fee", left: 470000, dueOn: "2026-12-02", reference: "TS-F-000012", payUrl: "https://ipfactory.example.test/pay/fee/12/token", roomUrl: "https://ipfactory.example.test/dashboard" };

  it("names the fee, what is left, the day and the pay link at each stage", () => {
    expect(feeReminderEmail({ ...fee, stage: "soon" }).subject).toBe("Coming up: Month 2 service fee, ₦470,000 due Wednesday 2 December");
    expect(feeReminderEmail({ ...fee, stage: "today" }).subject).toBe("Due today: Month 2 service fee, ₦470,000");
    expect(feeReminderEmail({ ...fee, stage: "late_3" }).subject).toBe("Now late: Month 2 service fee, ₦470,000 was due Wednesday 2 December");
    const paused = feeReminderEmail({ ...fee, stage: "late_7" });
    expect(paused.subject).toBe("Work on your Digital Marketing is paused: Month 2 service fee");
    expect(paused.body).toContain("starts it again at once");
    expect(paused.body).toContain("Pay securely with Paystack: https://ipfactory.example.test/pay/fee/12/token");
    expect(paused.body).toContain("Reference: TS-F-000012");
    expect(feeReminderEmail({ ...fee, stage: "today", payUrl: null }).body).toContain("Your room has the details to pay");
    // Every stage also gives the bank transfer details, with the reference to put on the transfer (ET, 11 December 2026).
    for (const stage of ["soon", "today", "late_3", "late_7"] as const) {
      const body = feeReminderEmail({ ...fee, stage }).body;
      expect(body).toContain("Or pay by bank transfer:\nBank: Guaranty Trust Bank\nAccount name: ENZO KRYPTON AND COMPANY LTD\nAccount number: 0219699599\nSWIFT code: GTBINGLA");
      expect(body).toContain("Please put TS-F-000012 in the transfer description");
    }
    expect(feePausedLeadEmail({ businessName: "Ada Foods", title: "Digital Marketing", label: "Month 2 service fee", left: 470000, dueOn: "2026-12-02" }).subject).toBe("Work paused: Ada Foods, Month 2 service fee");
  });

  it("lists the client's items in one email, and tells the lead what is outstanding", () => {
    const items = [{ title: "Send your price list", dueOn: "2026-11-19" }, { title: "Send your logo, colours and fonts", dueOn: "2026-11-20" }];
    const soon = itemsReminderEmail({ stage: "soon", name: "Ada Okafor", title: "Digital Marketing", items, roomUrl: "https://ipfactory.example.test/dashboard" });
    expect(soon.subject).toBe("Coming up: Send your price list and 1 more, due Thursday 19 November");
    expect(soon.body).toContain("• Send your logo, colours and fonts, due Friday 20 November");
    expect(itemsReminderEmail({ stage: "late", name: "", title: "Digital Marketing", items: items.slice(0, 1), roomUrl: "x" }).subject).toBe("Still waiting: Send your price list");
    expect(outstandingLeadEmail({ businessName: "Ada Foods", items: items.slice(0, 1), today: "2026-11-23" }).body).toContain("Send your price list, due Thursday 19 November (4 days late)");
  });

  it("warns of a First edit due within a day, and says when it is past its time", () => {
    const dueAt = new Date("2026-11-14T14:05:00Z");
    expect(clockReminderEmail({ late: false, name: "Kemi Producer", label: "First edit", title: "Send week 3 footage", businessName: "Ada Foods", dueAt }).subject).toBe("First edit due within a day: Send week 3 footage");
    const late = clockReminderEmail({ late: true, name: "", label: "First edit", title: "Send week 3 footage", businessName: "Ada Foods", dueAt });
    expect(late.subject).toBe("First edit past its time: Send week 3 footage, Ada Foods");
    expect(late.body).toContain("was due by Sat, 14 Nov 2026, 3:05 pm (Lagos time)");
  });

  it("reminds of a Session tomorrow or today with the Lagos time, the Join link and, for the client, whom to tell on WhatsApp", () => {
    const base = { title: "Weekly Check-in", businessName: "Ada Foods", start: new Date("2026-11-14T14:00:00Z"), minutes: 30, meetingLink: "https://us02web.zoom.us/j/81234567890", origin: "https://ipfactory.example.test" };
    const client = sessionReminderEmail({ ...base, when: "tomorrow", name: "Ada Okafor", forClient: true, contact: { name: "Kemi Producer", whatsapp: "+2348000000002" } });
    expect(client.subject).toBe("Tomorrow: Weekly Check-in at 3:00 pm");
    expect(client.body).toContain("Hello Ada,");
    expect(client.body).toContain("Tomorrow: Weekly Check-in with your team at IP Factory, Sat, 14 Nov 2026, 3:00 pm (Lagos time), for 30 minutes.");
    expect(client.body).toContain("Join: https://us02web.zoom.us/j/81234567890");
    expect(client.body).toMatch(/Tell Kemi on WhatsApp: https:\/\/wa\.me\/2348000000002/);
    expect(client.body).toContain("Your room: https://ipfactory.example.test/dashboard");
    const team = sessionReminderEmail({ ...base, when: "today", meetingLink: null, name: "Lola Lead", forClient: false, contact: null });
    expect(team.subject).toBe("Today: Weekly Check-in at 3:00 pm");
    expect(team.body).toContain("with Ada Foods");
    expect(team.body).toContain("the link will be in the room before the Session");
    expect(team.body).not.toContain("WhatsApp");
  });

  it("tells the lead what the client sent and nobody has reviewed, a day on and three days on (R87)", () => {
    const base = { title: "Send your price list", businessName: "Ada Foods", receivedAt: new Date("2026-11-12T09:00:00Z") };
    expect(reviewReminderEmail({ ...base, late: false }).subject).toBe("Waiting for your review: Send your price list, Ada Foods");
    const late = reviewReminderEmail({ ...base, late: true });
    expect(late.subject).toBe("Still waiting for your review: Send your price list, Ada Foods");
    expect(late.body).toContain("sent, pending review");
  });
});

/** A copy of each fee reminder goes to the office (BCC), so IP Factory sees what the client was sent (ET, 11 December 2026). */
describe("the office's copy of a fee reminder", () => {
  it("copies the office on a client's fee reminder, and never on other reminders", async () => {
    vi.resetModules();
    const deliverEmail = vi.fn().mockResolvedValue({ status: "Sent" });
    vi.doMock("@server/email", async importOriginal => ({ ...(await importOriginal<typeof import("@server/email")>()), deliverEmail }));
    const { send } = await import("@server/reminders");
    await send("owner@example.com", { subject: "Due today: Month 1 service fee, ₦470,000", body: "…" }, null, true);
    await send("owner@example.com", { subject: "Coming up: Send week 5 footage", body: "…" }, null);
    expect(deliverEmail.mock.calls[0]![0]).toMatchObject({ to: "owner@example.com", bcc: "info@ipfactory.co" });
    expect(deliverEmail.mock.calls[1]![0]).not.toHaveProperty("bcc");
    vi.doUnmock("@server/email");
  });
});
