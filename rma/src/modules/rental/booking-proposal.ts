import "server-only";
import { and, desc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { customer, message, rental, vehicle } from "@/platform/db/schema";
import { booking } from "@/platform/db/rental-extras";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { availabilityForFleet, matchVehicles, parseChatBookingFacts, rentalEligibility, type BookingAvailability, type ChatBookingFacts } from "./booking-proposal-rules";

export interface BookingProposal {
  facts: ChatBookingFacts;
  messagesRead: number;
  lastMessageAt: Date | null;
  candidates: BookingAvailability[];
  availability: BookingAvailability[];
  eligibility: ReturnType<typeof rentalEligibility>;
  note: string | null;
}

async function readChatWithDeepseek(lines: string[], today: string): Promise<ChatBookingFacts> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY is not configured");
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.CHAT_EXTRACTION_DEEPSEEK_MODEL?.trim() || "deepseek-flash",
      max_tokens: 400,
      temperature: 0,
      // With thinking on, deepseek-flash can spend the whole budget reasoning and answer
      // with an empty message (this broke the panel on 2026-12-01).
      thinking: { type: "disabled" },
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `You read a WhatsApp chat between a car-rental company in Dubai and one customer. Today is ${today}. Return ONE JSON object with exactly these keys: car (the car the customer wants, as they wrote it, or null), startDate (YYYY-MM-DD or null), endDate (YYYY-MM-DD or null), days (ONLY when the customer stated a length such as \"one week\" or \"3 days\": that length in days; otherwise null), dailyRateAed (the daily price AGREED in the chat or null), totalAed (the total price AGREED in the chat or null). Use the latest request if the customer changed their mind. A date without a year means the next such date on or after today. Never invent a value: use null when it was not said. A price only counts when staff stated it or the customer accepted it.`,
        },
        { role: "user", content: lines.join("\n").slice(-6000) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Chat reading failed: HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  try {
    return parseChatBookingFacts(JSON.parse(body.choices?.[0]?.message?.content ?? ""));
  } catch {
    throw new Error("Chat reading returned no structured data");
  }
}

/**
 * What the customer asked for in WhatsApp, matched to real fleet cars with availability.
 * A proposal only: the booking is created by the manager in the normal New-booking form.
 */
export async function proposeBookingFromChat(home: string, customerId: string, now = new Date()): Promise<BookingProposal> {
  const data = await withDrizzleTenant(home, async (tx) => {
    const [person] = await tx.select({
      phone: customer.phone,
      documentsReviewedAt: customer.documentsReviewedAt,
      driverLicenseExpiry: customer.driverLicenseExpiry,
      emiratesId: customer.emiratesId,
      emiratesIdExpiry: customer.emiratesIdExpiry,
      passportNumber: customer.passportNumber,
      passportExpiry: customer.passportExpiry,
    }).from(customer).where(eq(customer.id, customerId)).limit(1);
    if (!person) throw new Error("Customer not found");
    const tail = (person.phone ?? "").replace(/\D/g, "").slice(-9);
    const digits = (value: unknown) => sql`right(regexp_replace(coalesce(${value}, ''), '\\D', '', 'g'), 9)`;
    const chat = tail.length < 9 ? [] : await tx.select({ direction: message.direction, body: message.body, createdAt: message.createdAt })
      .from(message).where(and(
        eq(message.channel, "whatsapp"),
        gte(message.createdAt, new Date(now.getTime() - 21 * 86_400_000)),
        or(
          and(eq(message.direction, "inbound"), sql`${tail} in (${digits(message.fromPn)}, ${digits(message.from)})`),
          and(eq(message.direction, "outbound"), sql`${digits(message.to)} = ${tail}`),
        ),
      )).orderBy(desc(message.createdAt)).limit(40);
    const fleet = await tx.select({ id: vehicle.id, make: vehicle.make, model: vehicle.model, plate: vehicle.plate, status: vehicle.status })
      .from(vehicle).where(and(eq(vehicle.division, "rent"), ne(vehicle.status, "sold"))).orderBy(vehicle.make, vehicle.model);
    const [previousRental] = await tx.select({ id: rental.id }).from(rental)
      .where(and(eq(rental.customerId, customerId), ne(rental.status, "cancelled"))).limit(1);
    return { chat: chat.reverse(), fleet, person, returningClient: Boolean(previousRental) };
  });

  const lines = data.chat
    .filter((row) => row.body && !/^\[(image|video|voice|voice\/audio|document|sticker|location|contact)\]$/.test(row.body.trim()))
    .map((row) => `${row.direction === "inbound" ? "Customer" : "Staff"} (${row.createdAt.toISOString().slice(0, 10)}): ${row.body}`);
  const empty: ChatBookingFacts = { car: null, startDate: null, endDate: null, days: null, dailyRateAed: null, totalAed: null };
  const today = new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10); // Dubai date
  const eligibilityInput = {
    documentsReviewed: Boolean(data.person.documentsReviewedAt),
    returningClient: data.returningClient,
    drivingLicenseExpiry: data.person.driverLicenseExpiry,
    emiratesId: data.person.emiratesId,
    emiratesIdExpiry: data.person.emiratesIdExpiry,
    passportNumber: data.person.passportNumber,
    passportExpiry: data.person.passportExpiry,
  };
  if (lines.length === 0) {
    return { facts: empty, messagesRead: 0, lastMessageAt: null, candidates: [], availability: availabilityForFleet(data.fleet, []), eligibility: rentalEligibility({ ...eligibilityInput, requiredUntil: today }), note: "No WhatsApp messages from this customer's phone in the last 21 days." };
  }

  // The chat reading is a convenience: if it fails, the manager still gets the panel and
  // picks the car and dates by hand instead of seeing an error.
  let facts = empty;
  let readError: string | null = null;
  try {
    facts = await readChatWithDeepseek(lines, today);
  } catch (error) {
    readError = `The chat could not be read automatically (${error instanceof Error ? error.message : "unknown error"}). Choose the car and dates yourself.`;
  }
  const matched = matchVehicles(facts.car, data.fleet);
  const availability = await withDrizzleTenant(home, async (tx) => {
    if (!facts.startDate || !facts.endDate) return availabilityForFleet(data.fleet, []);
    const start = new Date(`${facts.startDate}T00:00:00Z`);
    const end = new Date(`${facts.endDate}T23:59:59Z`);
    const [rentals, imported] = await Promise.all([
      tx.select({ vehicleId: rental.vehicleId, returnDate: rental.returnDate, extensionStatus: rental.extensionStatus }).from(rental).where(and(
        inArray(rental.status, ["reserved", "active"]),
        lte(rental.startDate, end),
        or(gte(rental.returnDate, start), and(eq(rental.status, "active"), eq(rental.extensionStatus, "long_term"))),
      )),
      tx.select({ vehicleId: booking.vehicleId, dateTo: booking.dateTo }).from(booking).where(and(
        inArray(booking.status, ["booked", "active"]),
        lte(booking.dateFrom, facts.endDate!),
        gte(booking.dateTo, facts.startDate!),
      )),
    ]);
    return availabilityForFleet(data.fleet, [
      ...rentals.map((row) => ({ vehicleId: row.vehicleId, busyUntil: row.extensionStatus === "long_term" ? "long-term" : row.returnDate.toISOString().slice(0, 10) })),
      ...imported.map((row) => ({ vehicleId: row.vehicleId, busyUntil: row.dateTo })),
    ]);
  });
  const byId = new Map(availability.map((car) => [car.id, car]));
  const candidates = matched.flatMap((car) => {
    const match = byId.get(car.id);
    return match ? [match] : [];
  });
  const note = readError ? readError
    : !facts.car ? "The customer did not name a car."
    : matched.length === 0 ? `No car in the fleet matches "${facts.car}".`
    : !facts.startDate || !facts.endDate ? "Dates are incomplete, so availability was not checked."
    : candidates.every((c) => !c.available) ? "Every matching car is booked for these dates."
    : null;
  return { facts, messagesRead: lines.length, lastMessageAt: data.chat[data.chat.length - 1]?.createdAt ?? null, candidates, availability, eligibility: rentalEligibility({ ...eligibilityInput, requiredUntil: facts.endDate ?? today }), note };
}
