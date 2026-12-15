import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { BookingProduct, Role, ShiftInput, ShiftTemplate } from "../api";
import { staffApi } from "../api";
import { fromInputs, toInputs } from "../format";
import { ROLE_LABELS, ROLES, SKILL_HINTS } from "../roles";

export interface RoleRow {
  role: Role;
  needed: string;
}

export interface ShiftFormValues {
  title: string;
  date: string;
  start: string;
  end: string;
  venue: string;
  city: string;
  /** Transient: when adding a brand-new venue inline, its address to save to the
   *  venue directory. Not part of the event payload (see createVenueIfNew). */
  newVenueAddress: string;
  roles: RoleRow[];
  trailer: boolean;
  notes: string;
  /** Shown to staff. Blank = the venue list's address. */
  address: string;
  /** PRIVATE on-site contact (admins + the event lead's day-before reminder). Blank = the venue's. */
  contactName: string;
  contactPhone: string;
  /** Sell tickets online (public, bookable event). Off = private/community. */
  sellOnline: boolean;
  /** Which venue/product the public session uses (its price/tax/fee). */
  productId: string;
  /** Seats for sale online. */
  bookingCapacity: string;
  /** Ticket price in dollars (defaults to the venue's). */
  bookingPrice: string;
  /** true = show it on the public calendar; false = link-only (community). */
  bookingListed: boolean;
}

export function emptyShiftValues(): ShiftFormValues {
  return {
    title: "",
    date: "",
    start: "",
    end: "",
    venue: "",
    city: "",
    newVenueAddress: "",
    roles: [{ role: "general", needed: "1" }],
    trailer: false,
    notes: "",
    address: "",
    contactName: "",
    contactPhone: "",
    sellOnline: false,
    productId: "",
    bookingCapacity: "",
    bookingPrice: "",
    bookingListed: true,
  };
}

/** Build form values from an existing shift / calendar session. */
export function shiftValuesFrom(s: {
  title: string;
  startAt: string;
  endAt?: string | null;
  venue?: string | null;
  city?: string | null;
  roles?: { role: Role; needed: number }[];
  trailerNeeded?: number;
  notes?: string | null;
  own?: { address: string | null; contactName: string | null; contactPhone: string | null };
}): ShiftFormValues {
  const start = toInputs(s.startAt);
  const end = toInputs(s.endAt);
  return {
    title: s.title,
    date: start.date,
    start: start.time,
    end: end.time,
    venue: s.venue ?? "",
    city: s.city ?? "",
    newVenueAddress: "",
    roles: s.roles?.length
      ? s.roles.map((r) => ({ role: r.role, needed: String(r.needed) }))
      : emptyShiftValues().roles,
    trailer: (s.trailerNeeded ?? 0) > 0,
    notes: s.notes ?? "",
    address: s.own?.address ?? "",
    contactName: s.own?.contactName ?? "",
    contactPhone: s.own?.contactPhone ?? "",
    // Online-booking fields are set only when creating (ShiftNew); editing an
    // existing shift leaves them off (the public session shows in its own card).
    sellOnline: false,
    productId: "",
    bookingCapacity: "",
    bookingPrice: "",
    bookingListed: true,
  };
}

/** Swap in a template's roles, trailer and notes, keeping the title/time/place. */
export function applyTemplate(v: ShiftFormValues, t: ShiftTemplate): ShiftFormValues {
  return {
    ...v,
    roles: t.roles.map((r) => ({ role: r.role, needed: String(r.needed) })),
    trailer: t.trailerNeeded > 0,
    notes: v.notes || t.notes || "",
  };
}

/** Same rule as the server: first template with a keyword in the title/venue, else the default. */
export function matchTemplate(templates: ShiftTemplate[], title: string, venue = ""): ShiftTemplate | undefined {
  const hay = `${title} ${venue}`.toLowerCase();
  return (
    templates.find((t) => !t.isDefault && t.keywords.some((k) => k && hay.includes(k.toLowerCase()))) ??
    templates.find((t) => t.isDefault)
  );
}

export function rolesInputFrom(rows: RoleRow[]) {
  return rows.map((r) => ({ role: r.role, needed: Number(r.needed) || 1 }));
}

export function shiftInputFrom(v: ShiftFormValues): ShiftInput {
  const input: ShiftInput = {
    title: v.title.trim(),
    startAt: fromInputs(v.date, v.start) ?? "",
    endAt: v.end ? fromInputs(v.date, v.end) : null,
    venue: v.venue.trim() || null,
    city: v.city.trim() || null,
    roles: rolesInputFrom(v.roles),
    trailerNeeded: v.trailer ? 1 : 0,
    notes: v.notes.trim() || null,
    address: v.address.trim() || null,
    contactName: v.contactName.trim() || null,
    contactPhone: v.contactPhone.trim() || null,
  };
  if (v.sellOnline && v.productId) {
    const raw = v.bookingPrice.replace(/[$,\s]/g, "");
    const priceCents = raw ? Math.round(Number(raw) * 100) : undefined;
    input.publish = {
      productId: v.productId,
      capacity: Number(v.bookingCapacity) || 0,
      listed: v.bookingListed,
      ...(priceCents != null && Number.isFinite(priceCents) ? { priceCents } : {}),
    };
  }
  return input;
}

/**
 * If the event names a brand-new venue and an address was given, save it to the
 * venue directory so it's reusable next time (and reminders have the address).
 * Matched by name, case-insensitive. Non-fatal: never blocks posting/saving.
 */
export async function createVenueIfNew(values: ShiftFormValues, knownVenues: string[]): Promise<void> {
  const name = values.venue.trim();
  const address = values.newVenueAddress.trim();
  if (!name || !address) return;
  if (knownVenues.some((n) => n.trim().toLowerCase() === name.toLowerCase())) return;
  try {
    await staffApi.admin.createVenue({ name, address });
  } catch {
    // Non-fatal: the event is already posted; Sarah can add venue details by hand.
  }
}

/**
 * Who a shift (or template) needs: one row per role with a head count, plus
 * the trailer add-on. No pay here: Sarah sets each person's pay when she
 * confirms them, because it varies by person and event.
 */
export function RolesEditor({
  roles,
  onRoles,
  trailer,
  onTrailer,
  idPrefix,
}: {
  roles: RoleRow[];
  onRoles: (rows: RoleRow[]) => void;
  trailer: boolean;
  onTrailer: (on: boolean) => void;
  idPrefix: string;
}) {
  const unused = ROLES.filter((r) => !roles.some((x) => x.role === r));
  const update = (i: number, patch: Partial<RoleRow>) => onRoles(roles.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Who's needed</Label>
        <div className="divide-y divide-border rounded-lg border border-border">
          {roles.map((r, i) => (
            <div key={r.role} className="flex flex-wrap items-center gap-2 p-2.5">
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm font-medium">{ROLE_LABELS[r.role]}</p>
                <p className="text-xs text-muted-foreground">{SKILL_HINTS[r.role]}</p>
              </div>
              <Input
                aria-label={`How many ${ROLE_LABELS[r.role]}`}
                type="number"
                min={1}
                max={50}
                className="h-8 w-16"
                value={r.needed}
                onChange={(e) => update(i, { needed: e.target.value })}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-muted-foreground"
                disabled={roles.length === 1}
                onClick={() => onRoles(roles.filter((_, j) => j !== i))}
                aria-label={`Remove ${ROLE_LABELS[r.role]}`}
              >
                ✕
              </Button>
            </div>
          ))}
        </div>
        {unused.length ? (
          <div className="flex flex-wrap gap-1.5">
            {unused.map((role) => (
              <Button
                key={role}
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => onRoles([...roles, { role, needed: "1" }].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role)))}
              >
                + {ROLE_LABELS[role]}
              </Button>
            ))}
          </div>
        ) : null}
        <p className="text-xs text-muted-foreground">You set each person's pay when you confirm them.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2.5">
        <label className="flex flex-1 basis-48 items-center gap-2 text-sm">
          <input
            id={`${idPrefix}-trailer`}
            type="checkbox"
            className="size-4 accent-[#1f3a4d]"
            checked={trailer}
            onChange={(e) => onTrailer(e.target.checked)}
          />
          <span>
            <span className="font-medium">Needs a trailer driver</span>
            <span className="block text-xs text-muted-foreground">One of the crew also tows the boards there and back</span>
          </span>
        </label>
      </div>
    </div>
  );
}

export default function ShiftForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
  templates,
  products,
  venueOptions,
  captureNewVenueAddress,
}: {
  initial: ShiftFormValues;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (values: ShiftFormValues) => void;
  onCancel?: () => void;
  /** When given, offers "Staff it like…" to copy a template's roles. */
  templates?: ShiftTemplate[];
  /** When given, shows the "Sell tickets on the website" section (create only). */
  products?: BookingProduct[];
  /** Known venue names for the picker. The current value is always selectable even if not listed. */
  venueOptions?: string[];
  /** Show an inline "address (optional)" when adding a new venue (caller saves it via createVenueIfNew). */
  captureNewVenueAddress?: boolean;
}) {
  const [v, setV] = useState<ShiftFormValues>(initial);
  const [addingVenue, setAddingVenue] = useState(false);
  const venueList = Array.from(new Set([...(venueOptions ?? []), ...(v.venue.trim() ? [v.venue.trim()] : [])])).sort((a, b) => a.localeCompare(b));
  const set = (k: "title" | "date" | "start" | "end" | "venue" | "city" | "newVenueAddress" | "notes" | "address" | "contactName" | "contactPhone") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(v);
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="sf-title">Title</Label>
        <Input id="sf-title" required value={v.title} onChange={set("title")} placeholder="Type a title, e.g. Floating Soundbath" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="sf-date">Date</Label>
          <Input id="sf-date" type="date" required value={v.date} onChange={set("date")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sf-start">Start</Label>
          <Input id="sf-start" type="time" required value={v.start} onChange={set("start")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sf-end">End (optional)</Label>
          <Input id="sf-end" type="time" value={v.end} onChange={set("end")} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sf-venue">Venue</Label>
          {addingVenue ? (
            <div className="space-y-2">
              <Input id="sf-venue" value={v.venue} onChange={set("venue")} placeholder="New venue name" autoFocus />
              {captureNewVenueAddress ? (
                <>
                  <Input aria-label="New venue address" value={v.newVenueAddress} onChange={set("newVenueAddress")} placeholder="Address (optional)" />
                  <p className="text-xs text-muted-foreground">Saved to your venues so you can pick it next time.</p>
                </>
              ) : null}
              <button
                type="button"
                className="text-xs text-brand underline"
                onClick={() => {
                  setAddingVenue(false);
                  setV((p) => ({ ...p, venue: "", newVenueAddress: "" }));
                }}
              >
                ← Pick an existing venue
              </button>
            </div>
          ) : (
            <select
              id="sf-venue"
              className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs"
              value={v.venue}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setAddingVenue(true);
                  setV((p) => ({ ...p, venue: "" }));
                } else {
                  setV((p) => ({ ...p, venue: e.target.value, newVenueAddress: "" }));
                }
              }}
            >
              <option value="">Choose a venue…</option>
              {venueList.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              <option value="__new__">➕ Add a new venue…</option>
            </select>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="sf-city">City</Label>
          <Input id="sf-city" value={v.city} onChange={set("city")} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="sf-address">Address (optional)</Label>
        <Input id="sf-address" value={v.address} onChange={set("address")} placeholder="Leave blank to use the venue list's address" />
        <p className="text-xs text-muted-foreground">Staff see this. Add where to set up in the notes below.</p>
      </div>
      {templates?.length ? (
        <div className="space-y-2">
          <Label htmlFor="sf-template">Staff it like…</Label>
          <select
            id="sf-template"
            className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs sm:w-72"
            value=""
            onChange={(e) => {
              const t = templates.find((x) => x.id === e.target.value);
              if (t) setV((prev) => applyTemplate(prev, t));
            }}
          >
            <option value="">Copy roles from a template…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <RolesEditor
        idPrefix="sf"
        roles={v.roles}
        onRoles={(roles) => setV((p) => ({ ...p, roles }))}
        trailer={v.trailer}
        onTrailer={(trailer) => setV((p) => ({ ...p, trailer }))}
      />
      <div className="space-y-2">
        <Label htmlFor="sf-notes">Notes for staff (optional)</Label>
        <Textarea id="sf-notes" rows={3} value={v.notes} onChange={set("notes")} placeholder="Type anything staff need to know" />
        <p className="text-xs text-muted-foreground">Everyone who can apply sees these. Put client phone numbers in the private contact below.</p>
      </div>
      {products?.length ? (
        <fieldset className="space-y-3 rounded-lg border border-brand/30 bg-brand/5 p-4">
          <legend className="px-1 text-sm font-semibold">Sell tickets on the website</legend>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[#1f3a4d]"
              checked={v.sellOnline}
              onChange={(e) => setV((p) => ({ ...p, sellOnline: e.target.checked }))}
            />
            <span>
              <span className="font-medium">Customers can book &amp; pay for this online</span>
              <span className="block text-xs text-muted-foreground">
                On = it shows on the public calendar with a Buy ticket button. Off = private or community event,
                staff schedule only.
              </span>
            </span>
          </label>
          {v.sellOnline ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sf-product">Venue / experience</Label>
                <select
                  id="sf-product"
                  required={v.sellOnline}
                  className="border-input flex h-9 w-full rounded-md border bg-white px-3 py-1 text-sm shadow-xs"
                  value={v.productId}
                  onChange={(e) => {
                    const pr = products.find((x) => x.id === e.target.value);
                    setV((p) => ({
                      ...p,
                      productId: e.target.value,
                      bookingCapacity: pr?.capacityDefault != null ? String(pr.capacityDefault) : p.bookingCapacity,
                      bookingPrice: pr ? String(pr.priceCents / 100) : p.bookingPrice,
                    }));
                  }}
                >
                  <option value="">Choose a venue…</option>
                  {products.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.title}
                      {pr.venueKey ? ` — ${pr.venueKey}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="sf-capacity">Seats for sale</Label>
                  <Input
                    id="sf-capacity"
                    type="number"
                    min={1}
                    max={500}
                    required={v.sellOnline}
                    value={v.bookingCapacity}
                    onChange={(e) => setV((p) => ({ ...p, bookingCapacity: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sf-price">Price per ticket</Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                      $
                    </span>
                    <Input
                      id="sf-price"
                      inputMode="decimal"
                      className="pl-6"
                      value={v.bookingPrice}
                      onChange={(e) => setV((p) => ({ ...p, bookingPrice: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <fieldset className="space-y-1.5">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="booking-listed"
                    className="mt-0.5 size-4 accent-[#1f3a4d]"
                    checked={v.bookingListed}
                    onChange={() => setV((p) => ({ ...p, bookingListed: true }))}
                  />
                  <span>
                    <span className="font-medium">Show it on the public calendar</span>
                    <span className="block text-xs text-muted-foreground">Anyone can find and book it on the website.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="booking-listed"
                    className="mt-0.5 size-4 accent-[#1f3a4d]"
                    checked={!v.bookingListed}
                    onChange={() => setV((p) => ({ ...p, bookingListed: false }))}
                  />
                  <span>
                    <span className="font-medium">Link only — don't show it on the calendar</span>
                    <span className="block text-xs text-muted-foreground">
                      For community events: people book through the share link, but it's hidden from the public calendar.
                    </span>
                  </span>
                </label>
              </fieldset>
              <p className="text-xs text-muted-foreground">
                Tax and the booking fee are added at checkout. You'll get the share link once the event is posted.
              </p>
            </div>
          ) : null}
        </fieldset>
      ) : null}
      <fieldset className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
        <legend className="px-1 text-sm font-semibold">On-site contact (private)</legend>
        <p className="text-xs text-muted-foreground">
          Only admins see this. The event lead gets it in their reminder the day before. Leave blank to use the contact from the
          venue list.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="sf-contact-name">Contact name</Label>
            <Input id="sf-contact-name" value={v.contactName} onChange={set("contactName")} placeholder="Type their name" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sf-contact-phone">Contact phone</Label>
            <Input id="sf-contact-phone" type="tel" inputMode="tel" value={v.contactPhone} onChange={set("contactPhone")} placeholder="Type their mobile" />
          </div>
        </div>
      </fieldset>
      <p className="text-xs text-muted-foreground">Times are Arizona time.</p>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
