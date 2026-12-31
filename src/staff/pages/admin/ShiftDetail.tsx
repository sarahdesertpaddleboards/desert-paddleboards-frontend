import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  PAYOUT_METHOD_LABELS,
  staffApi,
  type Application,
  type BookingOrder,
  type ConfirmInput,
  type EventBooking,
  type Role,
  type Shift,
  type ShiftDetail,
  type ShiftTemplate,
  type Staff,
} from "../../api";
import MarkPaidControl from "../../components/MarkPaidControl";
import ShiftMessages from "../../components/ShiftMessages";
import ShiftForm, { createVenueIfNew, shiftInputFrom, shiftValuesFrom, type ShiftFormValues } from "../../components/ShiftForm";
import { arriveBy, dayLabel, describePaid, errMessage, money, shortDay, timeRange, venueLine } from "../../format";
import { ROLE_LABELS, SKILL_LABELS, SKILL_SHORT, applicationRoleLabel } from "../../roles";
import { useStaff } from "../../StaffContext";
import { ShiftBadges } from "./Shifts";

type Row = Application & { staff: Staff };

/**
 * One shift: who's confirmed (role + pay locked), who's applied (pick role and
 * pay → confirm, which emails them), add someone directly (including someone
 * new, by email: they get the shift and an invite in one email), edit /
 * cancel the shift.
 */
export default function AdminShiftDetail() {
  const { staff: me } = useStaff();
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ShiftDetail | null>(null);
  const [roster, setRoster] = useState<Staff[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [venueNames, setVenueNames] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await staffApi.admin.getEvent(id));
    } catch (err) {
      setError(errMessage(err, "Couldn't load this event."));
    }
  }, [id]);

  useEffect(() => {
    void load();
    staffApi.admin
      .listStaff()
      .then((r) => setRoster(r.staff))
      .catch(() => setRoster([]));
    staffApi.admin
      .templates()
      .then((r) => setTemplates(r.templates))
      .catch(() => setTemplates([]));
    staffApi.admin
      .venues()
      .then((r) => setVenueNames(r.venues.map((v) => v.name)))
      .catch(() => setVenueNames([]));
  }, [load]);

  if (!me) return null;
  if (me.role !== "admin") return <p className="text-sm text-muted-foreground">Admins only.</p>;
  if (!detail) return error ? <p className="text-sm text-destructive">{error}</p> : <p className="text-sm text-muted-foreground">Loading…</p>;

  const { event, applications } = detail;
  const confirmed = applications.filter((a) => a.status === "confirmed");
  const applied = applications.filter((a) => a.status === "applied");
  const others = applications.filter((a) => a.status === "declined" || a.status === "withdrawn");
  const onShift = new Set(applications.filter((a) => a.status === "confirmed").map((a) => a.staffId));
  const assignable = roster.filter((p) => p.status !== "inactive" && !onShift.has(p.id));
  const canConfirm = event.status !== "cancelled" && !event.isFull;

  async function run(fn: () => Promise<ShiftDetail | void>, ok?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fn();
      if (res) setDetail(res);
      if (ok) setNotice(ok);
    } catch (err) {
      setError(errMessage(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(input: ConfirmInput, who: string): Promise<boolean> {
    let ok = false;
    await run(async () => {
      const res = await staffApi.admin.confirm(event.id, input);
      const what = res.addedToTeam ? `${who} is added to the team and confirmed.` : `${who} is confirmed.`;
      setNotice(
        res.localMode
          ? `${what} Local dev: no email sent.${res.devLink ? ` Invite link: ${res.devLink}` : ""}`
          : res.emailed
            ? `${what} ${res.invited ? "They've been emailed the event and a link to set up their profile." : res.texted ? "Confirmation emailed and texted." : "Confirmation email sent."}`
            : `${what} But the email failed (${res.emailError || "unknown error"}). Let them know directly.`,
      );
      ok = true;
      return res;
    });
    return ok;
  }

  async function cancelShift(notify: boolean, note: string): Promise<boolean> {
    let ok = false;
    await run(async () => {
      const res = await staffApi.admin.cancelEvent(event.id, { notify, note: note || undefined });
      const parts = [event.status === "cancelled" ? "" : "Event cancelled."];
      if (!notify) parts.push(confirmed.length ? "Nobody was emailed, so let confirmed people know yourself." : "");
      else {
        if (res.notified.length) parts.push(`Told ${res.notified.join(", ")}.`);
        if (res.skipped) parts.push(`${res.skipped} already had the notice.`);
        if (res.failed.length) parts.push(`Couldn't reach ${res.failed.join(", ")}. Let them know directly.`);
        if (!res.notified.length && !res.skipped && !res.failed.length && confirmed.length) parts.push("Nobody was emailed (the event has started or passed).");
      }
      setNotice(parts.filter(Boolean).join(" ") || "Done.");
      ok = true;
      return res;
    });
    return ok;
  }

  async function saveEdit(values: ShiftFormValues) {
    await run(async () => {
      const res = await staffApi.admin.updateEvent(event.id, shiftInputFrom(values));
      await createVenueIfNew(values, venueNames);
      setEditing(false);
      return res;
    }, "Saved.");
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/staff/admin/shifts${event.isPast ? "?scope=past" : ""}`} className="text-sm text-brand hover:underline">
          ← Schedule
        </Link>
      </div>

      <Card>
        <CardHeader>
          <p className="text-xs font-bold uppercase tracking-wide text-brand">{dayLabel(event.startAt)}</p>
          <CardTitle className="text-2xl text-brand-dark">{event.title}</CardTitle>
          <CardDescription>
            {timeRange(event.startAt, event.endAt)}
            {venueLine(event) ? ` · ${venueLine(event)}` : ""}
            <span className="block">Staff arrive by {arriveBy(event.startAt)} (texts and emails say so)</span>
          </CardDescription>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <ShiftBadges shift={event} />
            {event.autoPosted ? (
              <Badge variant="outline">Auto-posted from calendar</Badge>
            ) : event.source !== "manual" ? (
              <Badge variant="outline">From calendar</Badge>
            ) : null}
          </div>
          <RolesSummary event={event} />
          {event.offCalendar && !event.isPast && event.status !== "cancelled" ? (
            <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              This session isn't on the public calendar any more (cancelled or moved in FareHarbor?). Cancel the event if it's
              not happening, and let anyone confirmed know.
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {event.notes && !editing ? <p className="rounded-lg bg-[#f4f6f7] p-3 text-sm">{event.notes}</p> : null}
          {!editing ? <ContactBox contact={detail.contact} confirmed={confirmed} /> : null}
          {editing ? (
            <ShiftForm
              templates={templates}
              initial={shiftValuesFrom({ ...event, own: detail.contact.own })}
              submitLabel="Save changes"
              busy={busy}
              error={error}
              onSubmit={saveEdit}
              onCancel={() => setEditing(false)}
              venueOptions={venueNames}
              captureNewVenueAddress
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                Edit details
              </Button>
              {event.status === "cancelled" ? (
                <>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => staffApi.admin.updateEvent(event.id, { status: "open" }), "Event reopened.")}>
                    Reopen
                  </Button>
                  {!event.isPast && confirmed.length ? (
                    <CancelShiftControl
                      label="Email confirmed staff it's cancelled"
                      confirmedCount={confirmed.length}
                      alreadyCancelled
                      disabled={busy}
                      onSubmit={(_notify, note) => cancelShift(true, note)}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  {event.isPast && event.status !== "completed" ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => staffApi.admin.updateEvent(event.id, { status: "completed" }), "Marked completed.")}>
                      Mark completed
                    </Button>
                  ) : null}
                  <CancelShiftControl
                    label="Cancel event"
                    confirmedCount={confirmed.length}
                    disabled={busy}
                    onSubmit={(notify, note) => cancelShift(notify, note)}
                  />
                </>
              )}
              {confirmed.length === 0 && applied.length === 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm("Delete this event for good?")) return;
                    setBusy(true);
                    try {
                      await staffApi.admin.deleteEvent(event.id);
                      navigate("/staff/admin/shifts", { replace: true });
                    } catch (err) {
                      setError(errMessage(err, "Couldn't delete."));
                      setBusy(false);
                    }
                  }}
                >
                  Delete
                </Button>
              ) : null}
            </div>
          )}
          {!editing && notice ? <p className="text-sm text-brand">{notice}</p> : null}
          {!editing && error ? <p className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      {event.booking ? <PublicBookingCard booking={event.booking} /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Confirmed <span className="text-muted-foreground">({confirmed.length} of {event.staffNeeded})</span>
          </CardTitle>
          <CardDescription>Role and pay are locked in once confirmed. To change them, remove the person and confirm them again.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {confirmed.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Nobody confirmed yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {confirmed.map((a) => (
                <li key={a.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <Person row={a} showRole />
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold">{money(a.payCents)}</span>
                    {a.paidAt ? (
                      <>
                        <Badge className="bg-brand text-white hover:bg-brand">Paid {shortDay(a.paidAt)}</Badge>
                        {a.paidNote ? <span className="text-xs text-muted-foreground">{a.paidNote}</span> : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm("Undo this payment? Any email already sent stays sent.")) {
                              void run(async () => {
                                await staffApi.admin.undoPaid(a.id);
                                return staffApi.admin.getEvent(event.id);
                              }, "Payment undone.");
                            }
                          }}
                        >
                          Undo
                        </Button>
                      </>
                    ) : (
                      <>
                      {event.isPast && event.status !== "cancelled" ? (
                        <MarkPaidControl
                          label="Mark paid"
                          disabled={busy}
                          onSubmit={async (note, notify) => {
                            let ok = false;
                            await run(async () => {
                              const res = await staffApi.admin.markPaid({ applicationIds: [a.id], note: note || undefined, notify });
                              setNotice(describePaid(res, notify));
                              ok = true;
                              return staffApi.admin.getEvent(event.id);
                            });
                            return ok;
                          }}
                        />
                      ) : null}
                      <RemoveControl
                        who={a.staff.name || a.staff.email}
                        canNotify={!event.isPast && event.status !== "cancelled"}
                        disabled={busy}
                        onRemove={(notify) =>
                          run(async () => {
                            const res = await staffApi.admin.decline(event.id, a.staffId, notify);
                            const who = a.staff.name || a.staff.email;
                            setNotice(
                              res.notified
                                ? `${who} is off the event and has been told${res.texted ? " by email and text" : " by email"}.`
                                : `${who} is off the event.${notify ? " The email didn't go out, so let them know directly." : " They haven't been told."}`,
                            );
                            return res;
                          })
                        }
                      />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Applied <span className="text-muted-foreground">({applied.length})</span>
          </CardTitle>
          <CardDescription>
            {event.isFull
              ? "The event is full. Edit it to add more spots."
              : "Staff put their name down as event staff (or artist / teacher). You pick who leads and who tows the trailer: choose the role, tick + trailer if they're towing, type the pay, then confirm. They get an email from you with the details."}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {applied.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No applications yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {applied.map((a) => (
                <li key={a.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <Person row={a} showRole wants />
                  <div className="flex flex-wrap items-center gap-2">
                    <ConfirmControl
                      key={`${a.id}-${event.confirmedCount}-${event.trailerConfirmed}`}
                      event={event}
                      defaultRole={a.role}
                      defaultTrailer={a.trailer}
                      disabled={busy || !canConfirm || !a.staff.profileComplete}
                      onConfirm={(c) => confirm({ ...c, staffId: a.staffId }, a.staff.name || a.staff.email)}
                    />
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => staffApi.admin.decline(event.id, a.staffId), "Declined.")}>
                      Decline
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {event.status !== "cancelled" ? (
        <AssignCard event={event} people={assignable} disabled={busy || !canConfirm} onAssign={confirm} />
      ) : null}

      {others.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Declined or withdrawn</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-border">
              {others.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 p-4 text-sm text-muted-foreground">
                  <span>{a.staff.name || a.staff.email}</span>
                  <span>{a.status === "declined" ? "Declined" : "Withdrew"}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <ShiftMessages eventId={event.id} applications={applications} version={detail} />
    </div>
  );
}

/**
 * Shown when a shift is also sold online (it has a linked booking session):
 * seats sold, price, and the share link to the ready-to-pay checkout. A
 * discount-coded version of the link is built on the Links page.
 */
function PublicBookingCard({ booking }: { booking: EventBooking }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);
  const url = `${origin}${booking.checkoutPath}`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          On sale online
          {!booking.listed ? (
            <Badge variant="outline" className="ml-2 align-middle font-normal">
              Link only
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          {booking.listed
            ? "This event shows on the public calendar with a Buy ticket button. Share the link, or build a discount-coded one on Links."
            : "Hidden from the public calendar. People can only book through this share link — send it to the community event's guests. You can also build a discount-coded one on Links."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span>
            <span className="text-muted-foreground">Price </span>
            <span className="font-semibold">{booking.priceCents != null ? money(booking.priceCents) : "—"}</span>
          </span>
          <span>
            <span className="text-muted-foreground">Sold </span>
            <span className="font-semibold">
              {booking.seatsSold} / {booking.capacity}
            </span>
          </span>
          <span>
            <span className="text-muted-foreground">Left </span>
            <span className="font-semibold">{booking.remaining}</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            readOnly
            value={url}
            aria-label="Share link"
            className="h-8 max-w-md font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                /* clipboard blocked — the field is selectable to copy by hand */
              }
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
          <a href={booking.checkoutPath} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">
            Open ↗
          </a>
        </div>
        <Link to="/staff/admin/booking-links" className="inline-block text-xs font-semibold text-brand hover:underline">
          Add a discount-code link →
        </Link>

        <BookingManifest sessionId={booking.sessionId} />
      </CardContent>
    </Card>
  );
}

/**
 * Who's booked this session — the attendee list FareHarbor would give Sarah,
 * with a per-order refund-to-card (full or partial) or give-credit control.
 */
function BookingManifest({ sessionId }: { sessionId: string }) {
  const [orders, setOrders] = useState<BookingOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    staffApi.admin
      .bookingOrders(sessionId)
      .then((r) => setOrders(r.orders))
      .catch((e) => setError(errMessage(e, "Couldn't load who's booked.")));
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(order: BookingOrder, input: { mode: "refund" | "credit"; tickets?: number; amountCents?: number; reason?: string }) {
    setBusyId(order.id);
    setError(null);
    setNotice(null);
    try {
      const res = await staffApi.admin.refundOrder({ orderId: order.id, ...input });
      const who = order.customerName || order.customerEmail || "the customer";
      const tix = res.tickets ? ` (${res.tickets} ticket${res.tickets === 1 ? "" : "s"})` : "";
      setNotice(
        res.mode === "credit"
          ? `Gave ${who} ${money(res.amountCents)} credit (code ${res.creditCode}) and emailed them.`
          : `Refunded ${money(res.amountCents)}${tix} to ${who}${res.fullyRefunded ? "" : ", partial"}${res.giftReturnedCents ? `, put ${money(res.giftReturnedCents)} back on their gift certificate,` : ""} and emailed them.`,
      );
      load();
    } catch (e) {
      setError(errMessage(e, "That didn't work."));
    } finally {
      setBusyId(null);
    }
  }

  if (error && !orders) return <p className="border-t border-border pt-3 text-sm text-destructive">{error}</p>;
  if (!orders) return <p className="border-t border-border pt-3 text-sm text-muted-foreground">Loading who's booked…</p>;

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Who's booked ({orders.filter((o) => o.status !== "refunded").reduce((n, o) => n + o.remainingQty, 0)} coming)
      </p>
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">No bookings yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {orders.map((o) => (
            <li key={o.id} className="py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {o.customerName || o.customerEmail || "Guest"}
                    {o.status === "refunded" ? (
                      <Badge variant="outline" className="ml-2 align-middle font-normal">
                        {o.creditCode ? `Credited · ${o.creditCode}` : "Refunded"}
                      </Badge>
                    ) : (
                      <>
                        <span className="ml-2 font-normal text-muted-foreground">×{o.remainingQty}</span>
                        {o.refundedQty > 0 ? (
                          <Badge variant="outline" className="ml-2 align-middle font-normal">
                            {o.refundedQty} of {o.qty} refunded
                          </Badge>
                        ) : null}
                      </>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {o.customerEmail}
                    {o.customerPhone ? ` · ${o.customerPhone}` : ""} · paid {money(o.totalCents)}
                  </p>
                </div>
                {o.status === "paid" || o.status === "partially_refunded" ? (
                  <OrderActions order={o} busy={busyId === o.id} onAction={(input) => act(o, input)} />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice ? <p className="text-sm text-brand">{notice}</p> : null}
      {error && orders ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

/**
 * Per-order refund control: refund some or all of the order's remaining tickets
 * to the card (frees those seats, auto-computes the amount), or give full credit.
 */
function OrderActions({
  order,
  busy,
  onAction,
}: {
  order: BookingOrder;
  busy: boolean;
  onAction: (input: { mode: "refund" | "credit"; tickets?: number; reason?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState(order.remainingQty);
  const [reason, setReason] = useState("");
  const canRefundCard = order.refundableCents > 0;
  const refundingAll = tickets >= order.remainingQty;
  // Match the server: refunding every remaining ticket clears the exact balance;
  // fewer tickets is the per-ticket card amount × count.
  const previewCents = refundingAll ? order.refundableCents : Math.min(order.cardPerTicketCents * tickets, order.refundableCents);

  if (!open) {
    return (
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(true)}>
        Refund / credit
      </Button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-lg border border-border bg-[#f4f6f7] p-3">
      <Input
        placeholder="Reason (optional, e.g. couldn't make it)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="h-8 text-sm"
        maxLength={192}
      />
      {canRefundCard ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Refund to card:</span>
          {order.remainingQty > 1 ? (
            <select
              aria-label="Tickets to refund"
              className="h-8 rounded-md border border-border bg-white px-2 text-sm"
              value={tickets}
              onChange={(e) => setTickets(Number(e.target.value))}
            >
              {Array.from({ length: order.remainingQty }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} of {order.remainingQty} ticket{n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm font-medium">1 ticket</span>
          )}
          <Button
            size="sm"
            disabled={busy}
            onClick={() => onAction({ mode: "refund", tickets, reason: reason.trim() || undefined })}
          >
            {busy ? "Working…" : `Refund ${money(previewCents)}`}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Nothing left to refund to a card — use credit.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Give ${order.customerName || "this customer"} ${money(order.creditableCents)} credit for a future booking? Their seats free up and they keep their payment.`)) {
              onAction({ mode: "credit", reason: reason.trim() || undefined });
            }
          }}
        >
          Give {money(order.creditableCents)} credit instead
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Person({ row, showRole, wants }: { row: Row; showRole?: boolean; wants?: boolean }) {
  const p = row.staff;
  return (
    <div className="min-w-0 text-sm">
      <p className="font-medium">
        {p.name || p.email}
        {showRole ? (
          <Badge variant="outline" className="ml-2 align-middle font-normal">
            {wants ? "Wants: " : ""}
            {applicationRoleLabel(row)}
          </Badge>
        ) : null}
        {!p.profileComplete ? (
          <span className="ml-2 text-xs font-normal text-destructive">{p.status === "invited" ? "hasn't signed up yet" : "profile incomplete"}</span>
        ) : null}
      </p>
      <p className="text-muted-foreground">
        {p.phone ? (
          <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
            {p.phone}
          </a>
        ) : (
          p.email
        )}
        {p.payoutMethod ? ` · ${PAYOUT_METHOD_LABELS[p.payoutMethod]}${p.payoutHandle ? ` ${p.payoutHandle}` : ""}` : ""}
      </p>
      {wants && p.skills.length ? (
        <p className="text-xs text-brand-dark">Can do: {p.skills.map((k) => SKILL_LABELS[k]).join(" · ")}</p>
      ) : null}
      {row.staffNote ? <p className="mt-1 italic">"{row.staffNote}"</p> : null}
    </div>
  );
}

type ConfirmChoice = Pick<ConfirmInput, "role" | "pay" | "trailer">;

/** Who's needed vs confirmed per role. */
function RolesSummary({ event }: { event: Shift }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-sm">
      {event.roles.map((r) => (
        <li key={r.role}>
          <span className={r.confirmed >= r.needed ? "text-brand" : "text-foreground"}>
            {ROLE_LABELS[r.role]} {r.confirmed}/{r.needed}
          </span>
        </li>
      ))}
      {event.trailerNeeded > 0 ? (
        <li>
          <span className={event.trailerOpen ? "text-foreground" : "text-brand"}>
            Trailer {event.trailerConfirmed}/{event.trailerNeeded}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * Role + trailer + pay picker that ends in "Confirm". Pay starts blank: Sarah
 * types what she'll pay this person for this shift (trailer included).
 */
function ConfirmControl({
  event,
  defaultRole,
  defaultTrailer,
  disabled,
  onConfirm,
  label = "Confirm",
}: {
  event: Shift;
  defaultRole?: Role;
  defaultTrailer?: boolean;
  disabled: boolean;
  onConfirm: (c: ConfirmChoice) => void;
  label?: string;
}) {
  const open = event.roles.filter((r) => r.confirmed < r.needed);
  const startRole = defaultRole && open.some((r) => r.role === defaultRole) ? defaultRole : open[0]?.role ?? event.roles[0]?.role;
  const [role, setRole] = useState<Role | undefined>(startRole);
  const [pay, setPay] = useState("");
  const [trailer, setTrailer] = useState(Boolean(defaultTrailer && event.trailerOpen));
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (role && pay.trim()) onConfirm({ role, pay: pay.trim(), trailer });
      }}
    >
      <select
        aria-label="Role"
        className="border-input h-8 rounded-md border bg-white px-2 text-sm shadow-xs"
        value={role ?? ""}
        onChange={(e) => setRole(e.target.value as Role)}
      >
        {event.roles.map((r) => (
          <option key={r.role} value={r.role} disabled={r.confirmed >= r.needed}>
            {ROLE_LABELS[r.role]}
            {r.confirmed >= r.needed ? " (full)" : ""}
          </option>
        ))}
      </select>
      {event.trailerOpen ? (
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" className="size-4 accent-[#1f3a4d]" checked={trailer} onChange={(e) => setTrailer(e.target.checked)} />
          + trailer
        </label>
      ) : null}
      <div className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
        <Input
          aria-label={trailer ? "Pay, including the trailer" : "Pay"}
          inputMode="decimal"
          className="h-8 w-24 pl-6"
          placeholder={trailer ? "Total pay" : "Pay"}
          value={pay}
          onChange={(e) => setPay(e.target.value)}
        />
      </div>
      <Button size="sm" type="submit" disabled={disabled || !role || !pay.trim()}>
        {label}
      </Button>
    </form>
  );
}

const NEW = "__new__";

/**
 * Put someone on the shift without waiting for an application: anyone on the
 * roster, or someone new by email (they're added to the team and get one email
 * with the shift and a link to set up their profile).
 */
function AssignCard({
  event,
  people,
  disabled,
  onAssign,
}: {
  event: Shift;
  people: Staff[];
  disabled: boolean;
  onAssign: (input: ConfirmInput, who: string) => Promise<boolean>;
}) {
  const [personId, setPersonId] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [formKey, setFormKey] = useState(0);
  const person = people.find((p) => p.id === personId);
  const isNew = personId === NEW;
  const ready = Boolean(person) || (isNew && /\S+@\S+\.\S+/.test(email));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Add someone directly</CardTitle>
        <CardDescription>
          Already agreed with someone? Confirm them without waiting for an application. Not on the team yet? Add them by email and
          they'll get the event plus a link to sign up.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <select
          aria-label="Staff member"
          className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs sm:w-72"
          value={personId}
          onChange={(e) => setPersonId(e.target.value)}
        >
          <option value="">Choose a person…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name || p.email}
              {p.skills.length ? ` (${p.skills.map((k) => SKILL_SHORT[k]).join(", ")})` : ""}
              {p.status === "invited" ? " (invited)" : ""}
            </option>
          ))}
          <option value={NEW}>+ Someone new, by email</option>
        </select>
        {isNew ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <Input type="email" placeholder="Their email" aria-label="Their email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input placeholder="Their name (optional)" aria-label="Their name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        ) : null}
        <ConfirmControl
          key={`${formKey}-${personId}-${event.confirmedCount}-${event.trailerConfirmed}`}
          event={event}
          defaultRole={person?.skills.find((k): k is Role => k !== "trailer" && event.roles.some((r) => r.role === k && r.confirmed < r.needed))}
          defaultTrailer={person?.skills.includes("trailer")}
          disabled={disabled || !ready}
          label={isNew ? "Add and confirm" : "Confirm"}
          onConfirm={async (c) => {
            const ok = person
              ? await onAssign({ ...c, staffId: person.id }, person.name || person.email)
              : isNew
                ? await onAssign({ ...c, email: email.trim(), name: name.trim() || undefined }, name.trim() || email.trim())
                : false;
            if (!ok) return;
            setPersonId("");
            setEmail("");
            setName("");
            setFormKey((k) => k + 1);
          }}
        />
      </CardContent>
    </Card>
  );
}

/**
 * Where to go and the PRIVATE on-site contact. Staff see the address; the
 * contact only reaches whoever's in charge, in the day-before reminder.
 */
function ContactBox({ contact, confirmed }: { contact: ShiftDetail["contact"]; confirmed: Row[] }) {
  const lead = confirmed.find((a) => a.role === "lead");
  const inCharge =
    lead ?? (confirmed.length === 1 ? confirmed[0] : confirmed.find((a) => a.role === "artist") ?? confirmed[0]);
  const source = (from: "shift" | "venue" | null) => (from === "venue" ? " (from the venue list)" : "");
  const hasContact = contact.contactName || contact.contactPhone;
  return (
    <div className="grid gap-3 rounded-lg border border-border p-3 text-sm sm:grid-cols-2">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Address{source(contact.from.address)}</p>
        <p>{contact.address || <span className="text-muted-foreground">Not set. Add it here or in Venues.</span>}</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">On-site contact · private{source(contact.from.contact)}</p>
        {hasContact ? (
          <p>
            {contact.contactName}
            {contact.contactName && contact.contactPhone ? " · " : ""}
            {contact.contactPhone ? (
              <a className="text-brand hover:underline" href={`tel:${contact.contactPhone.replace(/[^\d+]/g, "")}`}>
                {contact.contactPhone}
              </a>
            ) : null}
          </p>
        ) : (
          <p className="text-muted-foreground">None. Add one with Edit details, or in Venues.</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          {inCharge
            ? `${inCharge.staff.name || inCharge.staff.email} gets this in their reminder the day before.`
            : "Whoever's in charge (the event lead) gets this the day before."}
        </p>
      </div>
    </div>
  );
}

/** "Remove" for a confirmed person, with "let them know" (on by default). */
function RemoveControl({
  who,
  canNotify,
  disabled,
  onRemove,
}: {
  who: string;
  canNotify: boolean;
  disabled: boolean;
  onRemove: (notify: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [notify, setNotify] = useState(true);
  if (!open) {
    return (
      <Button size="sm" variant="ghost" className="text-destructive" disabled={disabled} onClick={() => setOpen(true)}>
        Remove
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5">
      <span className="text-sm">Take {who} off?</span>
      {canNotify ? (
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" className="size-4 accent-[#1f3a4d]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          Let them know
        </label>
      ) : null}
      <Button
        size="sm"
        variant="destructive"
        disabled={disabled}
        onClick={() => {
          onRemove(canNotify && notify);
          setOpen(false);
        }}
      >
        Remove
      </Button>
      <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </div>
  );
}

/**
 * "Cancel event" that opens a small panel: tick to email everyone confirmed
 * (on by default), optional note to include. With alreadyCancelled it only
 * sends the notice for a shift that was cancelled earlier.
 */
function CancelShiftControl({
  label,
  confirmedCount,
  alreadyCancelled,
  disabled,
  onSubmit,
}: {
  label: string;
  confirmedCount: number;
  alreadyCancelled?: boolean;
  disabled?: boolean;
  onSubmit: (notify: boolean, note: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notify, setNotify] = useState(true);
  const [note, setNote] = useState("");
  const people = `${confirmedCount} confirmed ${confirmedCount === 1 ? "person" : "people"}`;

  if (!open) {
    return (
      <Button size="sm" variant={alreadyCancelled ? "outline" : "ghost"} className={alreadyCancelled ? "" : "text-destructive"} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className="w-full space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="font-semibold">
        {alreadyCancelled ? `Email the ${people} that this event is cancelled?` : "Cancel this event?"}
      </p>
      {!alreadyCancelled && confirmedCount ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-[#1f3a4d]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          Email the {people} that it's cancelled
        </label>
      ) : null}
      {!alreadyCancelled && !confirmedCount ? <p className="text-muted-foreground">Nobody is confirmed, so no emails go out.</p> : null}
      {(alreadyCancelled || (notify && confirmedCount)) ? (
        <Input placeholder="Optional note to include (e.g. the reason)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      ) : null}
      <p className="text-xs text-muted-foreground">Anyone who already got a cancel notice for this event isn't emailed twice. Applicants aren't emailed.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="destructive"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await onSubmit(alreadyCancelled ? true : notify && confirmedCount > 0, note.trim());
            setBusy(false);
            if (ok) setOpen(false);
          }}
        >
          {busy ? "Working…" : alreadyCancelled ? "Send the notice" : notify && confirmedCount ? "Cancel and email them" : "Cancel event"}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
          Never mind
        </Button>
      </div>
    </div>
  );
}
