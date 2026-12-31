/**
 * Client for the same-origin /staff-api Pages Functions. Cookies carry the
 * session, so every call uses credentials: "same-origin". In local dev Vite
 * proxies /staff-api to `wrangler pages dev` (see vite.config.ts).
 */

export type PayoutMethod = "venmo" | "zelle" | "cashapp" | "paypal" | "check" | "other";

/** Roles on a shift. Trailer driving is an add-on to one of these, not a role. */
export type Role = "lead" | "teacher" | "artist" | "general";
export type Skill = Role | "trailer";

export interface RoleSlot {
  role: Role;
  needed: number;
  confirmed: number;
  applied: number;
}

export interface Staff {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  payoutMethod: PayoutMethod | null;
  payoutHandle: string | null;
  role: "staff" | "admin";
  status: "invited" | "active" | "inactive";
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  invitedAt: string | null;
  createdAt: string;
  profileComplete: boolean;
  /** What they can do (they tick these on their profile). */
  skills: Skill[];
  /** They ticked "Text me shift updates" (only they can turn it on). */
  smsOptIn: boolean;
  /** Admin-only field, present on roster responses. */
  notes?: string | null;
}

export interface Shift {
  id: string;
  title: string;
  venue: string | null;
  city: string | null;
  /** Arizona-local ISO with offset, e.g. 2026-11-07T17:30:00-07:00 */
  startAt: string;
  endAt: string | null;
  source: "manual" | "fareharbor" | "city";
  fareharborItemId: number | null;
  fareharborAvailabilityPk: number | null;
  staffNeeded: number;
  roles: RoleSlot[];
  trailerNeeded: number;
  trailerConfirmed: number;
  trailerOpen: boolean;
  /** Posted automatically from the public calendar. */
  autoPosted: boolean;
  /** Admin responses only: the session has left the public calendar. */
  offCalendar?: boolean;
  notes: string | null;
  /** Where to go: the shift's own address, else the venue directory's. */
  address: string | null;
  status: "open" | "filled" | "completed" | "cancelled";
  confirmedCount: number;
  appliedCount: number;
  /** Confirmed people not yet marked paid (admin responses only). */
  unpaidCount?: number;
  isFull: boolean;
  isPast: boolean;
  createdAt: string;
  /** Who's confirmed, by first name (staff shift lists only; empty elsewhere). */
  team: TeamMember[];
  /** Present when this shift is also sold online (public calendar + checkout);
   *  null/absent = a private/community event, staff schedule only. */
  booking?: EventBooking | null;
}

/** The public, bookable session linked to a shift (native booking engine). */
export interface EventBooking {
  sessionId: string;
  productTitle: string | null;
  capacity: number;
  seatsSold: number;
  remaining: number;
  priceCents: number | null;
  status: string | null;
  /** false = link-only (bookable by link but hidden from the public calendar). */
  listed: boolean;
  /** Share link to the ready-to-pay checkout, e.g. /checkout?s=sess_… */
  checkoutPath: string;
}

export interface TeamMember {
  staffId: string;
  name: string;
  role: Role;
  trailer: boolean;
}

export type ApplicationStatus = "applied" | "confirmed" | "declined" | "withdrawn";

export interface Application {
  id: string;
  eventId: string;
  staffId: string;
  status: ApplicationStatus;
  role: Role;
  /** Applied to / confirmed to also drive the trailer. */
  trailer: boolean;
  payCents: number | null;
  staffNote: string | null;
  confirmedAt: string | null;
  paidAt: string | null;
  paidNote: string | null;
  appliedAt: string;
  updatedAt: string;
}

/** Admin-only: where to go and the PRIVATE on-site contact for a shift. */
export interface ShiftContact {
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
  venueId: string | null;
  /** Where each value came from: set on this shift, or the venue list. */
  from: { address: "shift" | "venue" | null; contact: "shift" | "venue" | null };
  /** What's set on the shift itself (blank = use the venue's). */
  own: { address: string | null; contactName: string | null; contactPhone: string | null };
}

/** Admin-only: one email or text sent about a shift. */
export interface ShiftMessage {
  id: string;
  channel: "email" | "sms";
  staffId: string | null;
  kind: string;
  /** sent = handed over to email/Twilio; texts later become delivered / undelivered. */
  status: "sent" | "delivered" | "undelivered" | "failed" | "skipped";
  error: string | null;
  createdAt: string;
  statusAt: string | null;
  to: string;
}

export interface ShiftDetail {
  event: Shift;
  contact: ShiftContact;
  applications: (Application & { staff: Staff })[];
}

export interface Venue {
  id: string;
  name: string;
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
  notes: string | null;
  shiftCount?: number;
  updatedAt: string;
}

export type VenueInput = Partial<Pick<Venue, "name" | "address" | "contactName" | "contactPhone" | "notes">>;

export interface ImportResult {
  skipped: { line: number; reason: string }[];
}

export interface ShiftInput {
  title?: string;
  startAt?: string;
  endAt?: string | null;
  venue?: string | null;
  city?: string | null;
  roles?: { role: Role; needed: number }[];
  trailerNeeded?: number;
  notes?: string | null;
  address?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  status?: "open" | "completed" | "cancelled";
  source?: "manual" | "fareharbor" | "city";
  fareharborItemId?: number | null;
  fareharborAvailabilityPk?: number | null;
  /** Sell this event online too: creates a public booking session (public
   *  calendar + checkout) linked to the shift. Omit for staff-only events. */
  publish?: { productId: string; capacity: number; priceCents?: number; listed?: boolean } | null;
}

/** One customer order on a session — the attendee manifest row. */
export interface BookingOrder {
  id: string;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  qty: number;
  /** Tickets already refunded on this order. */
  refundedQty: number;
  /** Tickets still live (people still coming) = qty − refundedQty. */
  remainingQty: number;
  totalCents: number;
  giftCents: number;
  status: "paid" | "partially_refunded" | "refunded" | string;
  createdAt: string;
  chargeCents: number;
  refundedCents: number;
  /** How much of the card charge can still be refunded. */
  refundableCents: number;
  /** Card amount per ticket, for previewing a per-ticket refund. */
  cardPerTicketCents: number;
  /** What "give credit" would issue: total less anything already returned. */
  creditableCents: number;
  /** Set when this order was credited (a gift code issued). */
  creditCode: string | null;
}

/** A sellable venue/experience Sarah can attach to an event to sell online. */
export interface BookingProduct {
  id: string;
  title: string;
  venueKey: string | null;
  priceCents: number;
  taxRate: number;
  feeRate: number;
  capacityDefault: number | null;
  fareharborItemId: number | null;
  /** Present once migration 0011 is applied (create-a-product + public-page fields). */
  kind?: string;
  city?: string | null;
  address?: string | null;
  slug?: string | null;
  summary?: string | null;
  imageUrl?: string | null;
  listedPublic?: boolean;
  status?: string;
}

/** Fields for creating a new sellable experience. Price is in integer cents. */
export interface ProductInput {
  title: string;
  venueKey?: string | null;
  city?: string | null;
  address?: string | null;
  priceCents: number;
  capacityDefault?: number | null;
  waiverRequired?: boolean;
  kind?: string;
  fareharborItemId?: number | null;
  slug?: string | null;
  summary?: string | null;
  imageUrl?: string | null;
  listedPublic?: boolean;
}

/** A confirmed shift on Sarah's payroll: the application plus its shift and person. */
export interface LedgerRow extends Application {
  paidByName: string | null;
  event: Pick<Shift, "id" | "title" | "venue" | "city" | "startAt" | "endAt" | "status" | "isPast">;
  staff: Pick<Staff, "id" | "email" | "name" | "phone" | "payoutMethod" | "payoutHandle">;
}

export interface Payroll {
  year: number;
  owed: LedgerRow[];
  upcoming: { count: number; totalCents: number };
  paid: LedgerRow[];
}

export interface MarkPaidResult {
  paidCount: number;
  totalCents: number;
  emailed: number;
  /** How many people also got a text (they opted in). */
  texted: number;
  emailErrors: { name: string; error: string }[];
  localMode: boolean;
}

type ConfirmResult = ShiftDetail & {
  emailed: boolean;
  /** They opted in to texts and the confirmation text went out. */
  texted?: boolean;
  emailError?: string;
  localMode?: boolean;
  /** They hadn't logged in yet, so the email doubled as their invite. */
  invited?: boolean;
  /** A brand-new person added to the roster by email. */
  addedToTeam?: boolean;
  devLink?: string;
};

export interface ConfirmInput {
  staffId?: string;
  /** Someone not on the team yet. */
  email?: string;
  name?: string;
  role: Role;
  /** This person's pay for this shift (covers the trailer too, if they're driving). */
  pay: string;
  trailer?: boolean;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  keywords: string[];
  roles: { role: Role; needed: number }[];
  trailerNeeded: number;
  notes: string | null;
  autoPost: boolean;
  isDefault: boolean;
  sortOrder: number;
}

export interface TemplateInput {
  name?: string;
  keywords?: string[];
  roles?: { role: Role; needed: number }[];
  trailerNeeded?: number;
  notes?: string | null;
  autoPost?: boolean;
}

/** Day-before reminders: switched off while Sarah sets up, and the last run. */
export type ReminderStatus = {
  paused: boolean;
  lastRun: { startedAt?: string; finishedAt?: string; sent?: number; failed?: number } | null;
};

export interface SyncState {
  startedAt?: string;
  finishedAt?: string;
  ok?: boolean;
  error?: string;
  created?: number;
  moved?: number;
  missing?: number;
  skipped?: number;
  sessions?: number;
  fareharborOk?: boolean;
}

/** A staff member's "I've read and understood" tick for one handbook (Staff Book). */
export interface PlaybookAck {
  bookKey: string;
  bookVersion: string;
  ackedAt: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/staff-api${path}`, {
    method,
    credentials: "same-origin",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || "request_failed", data?.message);
  }
  return data as T;
}

export const staffApi = {
  me: () => call<{ staff: Staff }>("GET", "/me"),
  updateMe: (patch: Partial<Pick<Staff, "name" | "phone" | "payoutMethod" | "payoutHandle" | "skills" | "smsOptIn">>) =>
    call<{ staff: Staff; texted?: boolean }>("PATCH", "/me", patch),
  requestLink: (to: { email: string } | { phone: string }) =>
    call<{ ok: true; devLink?: string }>("POST", "/auth/request-link", to),
  verify: (token: string) => call<{ ok: true; staff: Staff; next: string }>("POST", "/auth/verify", { token }),
  logout: () => call<{ ok: true }>("POST", "/auth/logout"),

  /** My handbook read-acknowledgements. */
  playbook: () => call<{ acks: PlaybookAck[] }>("GET", "/playbook"),
  /** Tick "I've read and understood" for a handbook. */
  ackPlaybook: (bookKey: string, bookVersion: string) =>
    call<{ ack: PlaybookAck }>("POST", "/playbook", { bookKey, bookVersion }),

  shifts: () =>
    call<{ shifts: (Shift & { my: Application | null })[]; mine: { application: Application; event: Shift }[] }>(
      "GET",
      "/shifts",
    ),
  apply: (id: string, input: { role: Role; note?: string }) =>
    call<{ application: Application }>("POST", `/shifts/${id}/apply`, input),
  withdraw: (id: string) => call<{ application: Application }>("POST", `/shifts/${id}/withdraw`),

  admin: {
    listStaff: () => call<{ staff: Staff[] }>("GET", "/admin/staff"),
    /** Every staff member's handbook acknowledgements, keyed by staff id. */
    playbookAcks: () => call<{ acks: Record<string, PlaybookAck[]> }>("GET", "/admin/playbook"),
    invite: (input: { email: string; name?: string; role?: "staff" | "admin" }) =>
      call<{ staff: Staff; emailed?: boolean; emailError?: string; devLink?: string }>("POST", "/admin/staff", input),
    updateStaff: (id: string, patch: Record<string, unknown>) =>
      call<{ staff: Staff }>("PATCH", `/admin/staff/${id}`, patch),
    resendInvite: (id: string) =>
      call<{ staff: Staff; emailed?: boolean; emailError?: string; devLink?: string }>(
        "POST",
        `/admin/staff/${id}/resend-invite`,
      ),
    signInLink: (id: string) => call<{ url: string }>("POST", `/admin/staff/${id}/sign-in-link`),
    listEvents: (scope: "upcoming" | "past") =>
      call<{ scope: string; events: Shift[] }>("GET", `/admin/events?scope=${scope}`),
    createEvent: (input: ShiftInput) => call<{ event: Shift }>("POST", "/admin/events", input),
    getEvent: (id: string) => call<ShiftDetail>("GET", `/admin/events/${id}`),
    eventMessages: (id: string) => call<{ messages: ShiftMessage[] }>("GET", `/admin/events/${id}/messages`),
    updateEvent: (id: string, patch: ShiftInput) => call<ShiftDetail>("PATCH", `/admin/events/${id}`, patch),
    /** Cancel a shift; notify (default true) emails/texts everyone confirmed. Also re-sends for an already-cancelled shift (skips anyone already told). */
    cancelEvent: (id: string, input: { notify: boolean; note?: string }) =>
      call<ShiftDetail & { notified: string[]; failed: string[]; skipped: number }>("POST", `/admin/events/${id}/cancel`, input),
    deleteEvent: (id: string) => call<{ ok: true }>("DELETE", `/admin/events/${id}`),
    confirm: (id: string, input: ConfirmInput) => call<ConfirmResult>("POST", `/admin/events/${id}/confirm`, input),
    /** Decline an applicant, or take a confirmed person off (notify: tell them, default true). */
    decline: (id: string, staffId: string, notify = true) =>
      call<ShiftDetail & { notified?: boolean; emailed?: boolean; texted?: boolean }>("POST", `/admin/events/${id}/decline`, {
        staffId,
        notify,
      }),
    payroll: (year?: number) => call<Payroll>("GET", `/admin/pay${year ? `?year=${year}` : ""}`),
    markPaid: (input: { applicationIds: string[]; note?: string; notify: boolean }) =>
      call<MarkPaidResult>("POST", "/admin/pay/mark-paid", input),
    templates: () => call<{ templates: ShiftTemplate[] }>("GET", "/admin/templates"),
    createTemplate: (input: TemplateInput) => call<{ template: ShiftTemplate }>("POST", "/admin/templates", input),
    updateTemplate: (id: string, input: TemplateInput) =>
      call<{ template: ShiftTemplate }>("PATCH", `/admin/templates/${id}`, input),
    deleteTemplate: (id: string) => call<{ ok: true }>("DELETE", `/admin/templates/${id}`),
    syncState: () => call<{ state: SyncState | null; windowDays: number }>("GET", "/admin/sync"),
    syncNow: () => call<{ state: SyncState; windowDays: number }>("POST", "/admin/sync"),
    reminders: () => call<ReminderStatus>("GET", "/admin/reminders"),
    setRemindersPaused: (paused: boolean) => call<ReminderStatus>("POST", "/admin/reminders", { paused }),
    undoPaid: (applicationId: string) => call<{ ok: true }>("POST", "/admin/pay/undo", { applicationId }),
    venues: () => call<{ venues: Venue[]; missing: { name: string; shiftCount: number }[] }>("GET", "/admin/venues"),
    createVenue: (input: VenueInput) => call<{ venue: Venue }>("POST", "/admin/venues", input),
    updateVenue: (id: string, input: VenueInput) => call<{ venue: Venue }>("PATCH", `/admin/venues/${id}`, input),
    deleteVenue: (id: string) => call<{ ok: true }>("DELETE", `/admin/venues/${id}`),
    importVenues: (text: string) =>
      call<ImportResult & { created: number; updated: number }>("POST", "/admin/venues/import", { text }),
    importStaff: (text: string, sendInvites: boolean) =>
      call<ImportResult & { added: string[]; updated: string[]; unchanged: string[]; invited: string[] }>(
        "POST",
        "/admin/staff/import",
        { text, sendInvites },
      ),
    bookingLinks: () => call<BookingLinksData>("GET", "/admin/booking-links"),
    bookingProducts: () => call<{ products: BookingProduct[] }>("GET", "/admin/booking-products"),
    createBookingProduct: (input: ProductInput) => call<{ product: BookingProduct }>("POST", "/admin/booking-products", input),
    bookingOrders: (sessionId: string) =>
      call<{ orders: BookingOrder[]; attending: number }>("GET", `/admin/booking-orders?session=${encodeURIComponent(sessionId)}`),
    refundOrder: (input: { orderId: string; mode: "refund" | "credit"; tickets?: number; amountCents?: number; reason?: string }) =>
      call<{ ok: true; mode: "refund" | "credit"; amountCents: number; giftReturnedCents?: number; tickets?: number; creditCode?: string; fullyRefunded?: boolean }>(
        "POST",
        "/admin/booking-orders",
        input,
      ),
  },
};

/** A bookable session the admin can turn into a /checkout link. */
export interface BookingLinkSession {
  sessionId: string;
  productId: string;
  title: string;
  venueKey: string | null;
  kind: string;
  startAt: string;
  endAt: string | null;
  priceCents: number;
  taxRate: number;
  feeRate: number;
  capacity: number;
  remaining: number;
  soldOut: boolean;
}

/** An active discount code that can be baked into a link. */
export interface BookingLinkDiscount {
  id: string;
  code: string;
  description: string | null;
  kind: "percent" | "fixed";
  value: number;
  /** null = applies to any product in the org. */
  productId: string | null;
  minSubtotalCents: number;
  maxRedemptions: number | null;
  timesRedeemed: number;
  /** Usable right now (in window + under its cap). Checkout re-validates. */
  live: boolean;
}

/** An issued gift certificate (admin view). */
export interface BookingLinkGiftCert {
  id: string;
  /** Display form (dashed). */
  code: string;
  initialCents: number;
  balanceCents: number;
  status: "active" | "disabled";
  purchaserName: string | null;
  recipientName: string | null;
  createdAt: string;
}

export interface BookingLinksData {
  sessions: BookingLinkSession[];
  discounts: BookingLinkDiscount[];
  giftCertificates: BookingLinkGiftCert[];
}

export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
  venmo: "Venmo",
  zelle: "Zelle",
  cashapp: "Cash App",
  paypal: "PayPal",
  check: "Check",
  other: "Other",
};

export const PAYOUT_HANDLE_HINT: Record<PayoutMethod, string> = {
  venmo: "Your Venmo username, e.g. @sarah-williams",
  zelle: "The email or phone number linked to your Zelle",
  cashapp: "Your $Cashtag, e.g. $sarahw",
  paypal: "Your PayPal email or @username",
  check: "Name to write on the check",
  other: "How Sarah should pay you",
};
