import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TZ } from "@/lib/sessions";
import { staffApi, type Application, type ShiftMessage, type Staff } from "../api";

type Row = Application & { staff: Staff };

const KIND_LABELS: Record<string, string> = {
  confirmation: "Confirmation",
  invite: "Confirmation + invite",
  reminder: "Reminder (day before)",
  removed: "Taken off the shift",
  cancelled: "Shift cancelled",
};

/** Twilio error codes Sarah is likely to see, in plain words. */
const TWILIO_ERRORS: Record<string, string> = {
  "30003": "phone off or out of signal",
  "30004": "they've blocked the number",
  "30005": "number doesn't exist",
  "30006": "landline, can't get texts",
  "30007": "carrier blocked it",
  "30008": "carrier error",
  "21610": "they replied STOP",
};

const SKIP_REASONS: Record<string, string> = {
  test_mode: "test mode",
  twilio_not_configured: "texting not set up yet",
  demo_number: "demo person",
  demo_address: "demo person",
  no_valid_phone: "no valid mobile number",
};

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function reason(m: ShiftMessage): string {
  const e = m.error ?? "";
  const code = /\b(\d{5})\b/.exec(e)?.[1];
  if (code && TWILIO_ERRORS[code]) return TWILIO_ERRORS[code];
  if (SKIP_REASONS[e]) return SKIP_REASONS[e];
  return e;
}

/** Status chip: green = got there, blue = handed over, red = didn't arrive, grey = not sent. */
function Status({ m }: { m: ShiftMessage }) {
  let label: string;
  let tone: string;
  if (m.status === "delivered") {
    label = "Delivered";
    tone = "bg-emerald-100 text-emerald-900";
  } else if (m.status === "sent") {
    label = m.channel === "email" ? "Sent" : "Sent, no delivery report";
    tone = m.channel === "email" ? "bg-emerald-100 text-emerald-900" : "bg-sky-100 text-sky-900";
  } else if (m.status === "skipped") {
    label = "Not sent";
    tone = "bg-muted text-muted-foreground";
  } else {
    label = m.channel === "email" ? "Failed" : "Didn't arrive";
    tone = "bg-red-100 text-red-900";
  }
  const why = m.status === "delivered" || (m.status === "sent" && m.channel === "email") ? "" : reason(m);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>
      {why ? <span className="text-xs text-muted-foreground">({why})</span> : null}
    </span>
  );
}

/**
 * "Who was sent what" for one shift: every confirmation, reminder, removal
 * and cancellation, by email and text, with whether it went through.
 * `version` changes whenever the shift is reloaded (e.g. after confirming
 * someone), so a just-sent message appears straight away.
 */
export default function ShiftMessages({ eventId, applications, version }: { eventId: string; applications: Row[]; version: unknown }) {
  const [messages, setMessages] = useState<ShiftMessage[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    staffApi.admin
      .eventMessages(eventId)
      .then((r) => live && (setMessages(r.messages), setFailed(false)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [eventId, version]);

  const byStaff = new Map<string, ShiftMessage[]>();
  for (const m of messages ?? []) {
    const key = m.staffId ?? "?";
    if (!byStaff.has(key)) byStaff.set(key, []);
    byStaff.get(key)!.push(m);
  }
  // Confirmed people first (even with nothing sent yet), then anyone else who was messaged.
  const people = [
    ...applications.filter((a) => a.status === "confirmed"),
    ...applications.filter((a) => a.status !== "confirmed" && byStaff.has(a.staffId)),
  ];
  const known = new Set(people.map((a) => a.staffId));
  const strays = [...byStaff.keys()].filter((k) => !known.has(k));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Messages sent</CardTitle>
        <CardDescription>
          Every email and text about this shift. Texts change to Delivered when the phone gets them. The day-before reminder goes out
          about 24 hours ahead.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {failed ? (
          <p className="p-4 text-sm text-destructive">Couldn't load the messages. Reload the page to try again.</p>
        ) : !messages ? (
          <p className="p-4 text-sm text-muted-foreground">Loading…</p>
        ) : !people.length && !strays.length ? (
          <p className="p-4 text-sm text-muted-foreground">Nothing sent about this shift yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {people.map((a) => (
              <PersonMessages key={a.staffId} name={a.staff.name || a.staff.email} staff={a.staff} list={byStaff.get(a.staffId) ?? []} />
            ))}
            {strays.map((k) => (
              <PersonMessages key={k} name="Someone no longer on this shift" list={byStaff.get(k) ?? []} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function PersonMessages({ name, staff, list }: { name: string; staff?: Staff; list: ShiftMessage[] }) {
  const textsOff = staff && (!staff.smsOptIn || !staff.phone);
  return (
    <li className="space-y-2 p-4 text-sm">
      <p className="font-medium">
        {name}
        {textsOff ? <span className="ml-2 text-xs font-normal text-muted-foreground">texts off, email only</span> : null}
      </p>
      {list.length ? (
        <ul className="space-y-2">
          {list.map((m) => (
            <li key={m.id} className="flex gap-3">
              <span className="w-12 shrink-0 pt-0.5 text-xs font-semibold uppercase tracking-wide text-brand-dark">{m.channel === "sms" ? "Text" : "Email"}</span>
              <div className="min-w-0 space-y-0.5">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{KIND_LABELS[m.kind] ?? m.kind}</span>
                  <Status m={m} />
                </p>
                <p className="text-xs text-muted-foreground">{when(m.createdAt)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Nothing sent yet.</p>
      )}
    </li>
  );
}
