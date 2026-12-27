import { patientFetch } from "./patientFetch";
import { NoPicture, refusalIn } from "./refusal";

/**
 * Gen Points. The server takes them and keeps count; without a ticket from here it makes no
 * picture. One ticket covers one room photo: the first picture, the free second try, and repeats
 * when a picture never arrived.
 */

async function ask(body: object): Promise<void> {
  const res = await patientFetch("/api/use-gen-point", {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify(body),
  });
  if (!res.ok) throw await refusalIn(res) ?? new NoPicture("unavailable");
}

/** Throws when the shop has no points left. Takes none, so an unusable photo costs the shop nothing. */
export const checkGenPoint = (merchantId: string | undefined) => ask({ merchantId, check: true });

/** Takes one point. The ticket is made here, so asking again after a lost connection is free. */
export async function buyTicket(merchantId: string | undefined): Promise<string> {
  const ticket = crypto.randomUUID();
  await ask({ merchantId, ticket });
  return ticket;
}

// Tickets of the latest photos, for the free second try.
const tickets = new Map<string, string>();
export const ticketOf = (photo: string) => tickets.get(photo);

/** The ticket for this photo: the one already paid for, or a new one. */
export async function ticketFor(photo: string, merchantId: string | undefined, paid?: string | null): Promise<string> {
  const ticket = paid ?? await buyTicket(merchantId);
  tickets.delete(photo);
  if (tickets.size >= 3) tickets.delete(tickets.keys().next().value!);
  tickets.set(photo, ticket);
  return ticket;
}
