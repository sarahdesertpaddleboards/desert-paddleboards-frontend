import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { staffApi, type Application, type PlaybookAck, type Role, type Shift, type Skill } from "../api";
import { summarizeEarnings, type MyShift } from "../earnings";
import { arriveBy, dayLabel, errMessage, money, timeRange, venueLine } from "../format";
import { ROLE_LABELS, ROLE_SHORT, applicationRoleLabel, applyChoices, skillMatches } from "../roles";
import { hasReadCurrent, PLAYBOOKS_BY_KEY, requiredBookKeyForRole } from "../playbooks";
import { downloadIcs, googleCalendarUrl } from "../calendar";
import { useStaff } from "../StaffContext";

type OpenShift = Shift & { my: Application | null };

/**
 * Staff home: your upcoming shifts (applied / confirmed), open shifts to put
 * your name down for, and a summary of your pay (full history on /staff/earnings).
 */
export default function StaffHome() {
  const { staff } = useStaff();
  const [open, setOpen] = useState<OpenShift[] | null>(null);
  const [mine, setMine] = useState<MyShift[]>([]);
  const [acks, setAcks] = useState<PlaybookAck[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await staffApi.shifts();
      setOpen(res.shifts);
      setMine(res.mine);
      setError(null);
    } catch (err) {
      setError(errMessage(err, "Couldn't load shifts. Check your connection and refresh."));
    }
    try {
      const { acks } = await staffApi.playbook();
      setAcks(acks);
    } catch {
      /* Handbook status is a UI convenience; the apply API enforces it too. */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!staff) return null;
  const first = staff.name ? staff.name.split(" ")[0] : null;

  const upcomingMine = mine
    .filter((m) => !m.event.isPast && m.application.status !== "declined")
    .sort((a, b) => a.event.startAt.localeCompare(b.event.startAt));
  const openToApply = (open ?? []).filter((s) => !s.my || s.my.status === "withdrawn");
  const earnings = summarizeEarnings(mine);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-dark sm:text-3xl">{first ? `Hi ${first}` : "Welcome"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Put your name down for the shifts you'd like. Sarah confirms the roster and emails you the pay.
        </p>
      </div>

      {!staff.profileComplete || (staff.role !== "admin" && open && mine.length === 0) ? (
        <GettingStarted profileDone={staff.profileComplete} applied={mine.length > 0} />
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {upcomingMine.length ? (
        <Section title="Your upcoming shifts">
          {upcomingMine.map(({ application, event }) => (
            <ShiftRow
              key={application.id}
              shift={event}
              badge={<MyStatus application={application} event={event} />}
              sub={applicationRoleLabel(application)}
              roles={<Team shift={event} meId={staff.id} />}
              action={
                application.status === "applied" ? (
                  <WithdrawButton id={event.id} onDone={load} />
                ) : application.status === "confirmed" && event.status !== "cancelled" ? (
                  <div className="space-y-1 sm:text-right">
                    <span className="text-sm font-semibold text-brand-dark">{money(application.payCents)}</span>
                    <AddToCalendar shift={event} role={applicationRoleLabel(application)} />
                  </div>
                ) : null
              }
            />
          ))}
        </Section>
      ) : null}

      <Section
        title="Open shifts"
        description={open && !openToApply.length ? "Nothing new right now. Sarah posts shifts here as they come up." : undefined}
      >
        {!open && !error ? <p className="p-4 text-sm text-muted-foreground">Loading…</p> : null}
        {openToApply.map((s) => (
          <ShiftRow
            key={s.id}
            shift={s}
            badge={s.isFull ? <Badge variant="outline">Shifts filled</Badge> : null}
            roles={
              <>
                <OpenRoles shift={s} skills={staff.skills} />
                <Team shift={s} meId={staff.id} />
              </>
            }
            action={
              s.isFull ? null : (
                <ApplyButton shift={s} skills={staff.skills} acks={acks} previous={s.my} disabled={!staff.profileComplete} onDone={load} />
              )
            }
          />
        ))}
      </Section>

      {earnings.history.length || earnings.upcomingCount ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Your pay</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Not paid yet</dt>
                <dd className="text-xl font-bold text-brand-dark">{money(earnings.owedCents)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Coming up</dt>
                <dd className="text-xl font-bold text-brand-dark">{money(earnings.upcomingCents)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Paid in {earnings.thisYear}</dt>
                <dd className="text-xl font-bold text-brand-dark">{money(earnings.paidThisYearCents)}</dd>
              </div>
            </dl>
            <Button asChild variant="outline" size="sm">
              <Link to="/staff/earnings">See all earnings</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {staff.role === "admin" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Admin</CardTitle>
            <CardDescription>Post shifts, confirm people with their pay, mark pay sent, and manage the team.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/staff/admin/shifts">Schedule</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/staff/admin/payroll">Payroll</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/staff/admin/people">People</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="p-0">
        <ul className="divide-y divide-border">{children}</ul>
      </CardContent>
    </Card>
  );
}

function ShiftRow({
  shift,
  badge,
  sub,
  roles,
  action,
}: {
  shift: Shift;
  badge?: React.ReactNode;
  sub?: string;
  roles?: React.ReactNode;
  action?: React.ReactNode;
}) {
  // Sarah opens the staff area on her phone and lands here: give admins a way
  // straight to the shift's admin page (remove people, edit, cancel).
  const isAdmin = useStaff().staff?.role === "admin";
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-bold uppercase tracking-wide text-brand">{dayLabel(shift.startAt)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{shift.title}</span>
          {badge}
        </div>
        <p className="text-sm text-muted-foreground">
          {timeRange(shift.startAt, shift.endAt)}
          {venueLine(shift) ? ` · ${venueLine(shift)}` : ""}
        </p>
        <p className="text-sm font-medium text-brand-dark">Arrive by {arriveBy(shift.startAt)}</p>
        {shift.address ? <p className="text-xs text-muted-foreground">📍 {shift.address}</p> : null}
        {sub ? <p className="text-sm font-medium text-brand-dark">{sub}</p> : null}
        {roles}
        {shift.notes ? <p className="text-sm">{shift.notes}</p> : null}
      </div>
      {action || isAdmin ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-5">
          {action}
          {isAdmin ? (
            <Link to={`/staff/admin/shift?id=${shift.id}`} className="text-sm font-medium text-brand hover:underline">
              Manage shift →
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function MyStatus({ application, event }: { application: Application; event: Shift }) {
  if (event.status === "cancelled") return <Badge variant="destructive">Cancelled</Badge>;
  if (application.status === "confirmed") return <Badge className="bg-brand text-white hover:bg-brand">Confirmed</Badge>;
  return <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">Applied · waiting on Sarah</Badge>;
}

/** Open spots staff can put their name down for ("Event staff · 2 open"), highlighting the ones they can do. */
function OpenRoles({ shift, skills }: { shift: Shift; skills: Skill[] }) {
  const choices = applyChoices(shift);
  if (!choices.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 pt-0.5">
      {choices.map((c) => {
        const mine = skillMatches(c.role, skills);
        return (
          <Badge key={c.role} variant={mine ? "default" : "outline"} className={mine ? "bg-brand text-white hover:bg-brand" : "text-muted-foreground"}>
            {ROLE_SHORT[c.role]} · {c.open} open
          </Badge>
        );
      })}
    </div>
  );
}

/** Who's confirmed on a shift ("Team: Rad (Artist) · Trevor (Event staff + trailer)"), so staff know who they're working with. */
function Team({ shift, meId }: { shift: Shift; meId: string }) {
  if (!shift.team?.length) return null;
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">Team: </span>
      {shift.team
        .map((t) => `${t.staffId === meId ? "You" : t.name} (${ROLE_SHORT[t.role]}${t.trailer ? " + trailer" : ""})`)
        .join(" · ")}
    </p>
  );
}

function ApplyButton({
  shift,
  skills,
  acks,
  previous,
  disabled,
  onDone,
}: {
  shift: Shift;
  skills: Skill[];
  acks: PlaybookAck[];
  previous: Application | null;
  disabled: boolean;
  onDone: () => Promise<void>;
}) {
  const choices = applyChoices(shift);
  // Start on what they asked for last time, else one they can do, else the first one.
  const previousRole = previous?.role === "lead" ? "general" : previous?.role;
  const start =
    choices.find((c) => c.role === previousRole)?.role ?? choices.find((c) => skillMatches(c.role, skills))?.role ?? choices[0]?.role;
  const [step, setStep] = useState<"idle" | "form" | "busy">("idle");
  const [role, setRole] = useState<Role | undefined>(start);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Must have read the handbook for the chosen role before putting your name
  // down. The apply API enforces this too; this just blocks early with a link.
  const needKey = role ? requiredBookKeyForRole(role) : null;
  const mustRead = needKey ? !hasReadCurrent(acks, needKey) : false;

  async function send() {
    if (!role) return;
    setStep("busy");
    setError(null);
    try {
      await staffApi.apply(shift.id, { role, note: note.trim() || undefined });
      await onDone();
    } catch (err) {
      setError(errMessage(err, "Couldn't apply. Try again."));
      setStep("form");
    }
  }

  if (step === "idle") {
    return (
      <Button
        size="sm"
        disabled={disabled || !choices.length}
        onClick={() => setStep("form")}
        title={disabled ? "Finish your profile first" : undefined}
      >
        I can work this
      </Button>
    );
  }
  return (
    <div className="w-full space-y-2 sm:w-64">
      {choices.length > 1 ? (
        <select
          aria-label="Role"
          className="border-input h-9 w-full rounded-md border bg-white px-3 text-sm shadow-xs"
          value={role ?? ""}
          onChange={(e) => setRole(e.target.value as Role)}
        >
          {choices.map((c) => (
            <option key={c.role} value={c.role}>
              {ROLE_LABELS[c.role]}
            </option>
          ))}
        </select>
      ) : role ? (
        <p className="text-sm">
          As <span className="font-medium">{ROLE_LABELS[role].toLowerCase()}</span>
        </p>
      ) : null}
      {role === "general" ? (
        <p className="text-xs text-muted-foreground">Sarah picks the event lead and trailer driver from the skills on your profile.</p>
      ) : null}
      <Input
        placeholder="Note for Sarah (optional)"
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
      {mustRead && needKey ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
          <p className="font-medium">Read your handbook first</p>
          <p className="mt-0.5">
            Please read the {PLAYBOOKS_BY_KEY[needKey].title} handbook and tick that you've read it before you put your name down.
          </p>
          <div className="mt-2 flex gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to={`/staff/handbook?key=${needKey}`}>Read the {PLAYBOOKS_BY_KEY[needKey].title} handbook →</Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStep("idle")}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <Button size="sm" onClick={send} disabled={step === "busy" || !role}>
              {step === "busy" ? "Sending…" : "Put my name down"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStep("idle")} disabled={step === "busy"}>
              Cancel
            </Button>
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </>
      )}
    </div>
  );
}

function WithdrawButton({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await staffApi.withdraw(id);
            await onDone();
          } catch (err) {
            setError(errMessage(err, "Couldn't withdraw."));
            setBusy(false);
          }
        }}
      >
        Withdraw
      </Button>
      {error ? <p className="max-w-56 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/** Step 1, step 2 for new staff (Sarah: "do this first, do this second"). */
function GettingStarted({ profileDone, applied }: { profileDone: boolean; applied: boolean }) {
  const Step = ({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) => (
    <li className="flex gap-3">
      <span
        className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
          done ? "bg-brand text-white" : "border-2 border-brand text-brand"
        }`}
        aria-hidden
      >
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 pt-0.5">
        <p className={`font-medium ${done ? "text-muted-foreground line-through" : ""}`}>{title}</p>
        {!done ? <div className="mt-1 text-sm text-muted-foreground">{children}</div> : null}
      </div>
    </li>
  );
  return (
    <Card className="border-brand/40 bg-brand/5">
      <CardHeader>
        <CardTitle className="text-lg">Getting started</CardTitle>
        <CardDescription>Two quick steps and you're on the team.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="space-y-4">
          <Step n={1} done={profileDone} title="Finish your profile">
            <p>Your name, mobile, what you can do, and how you'd like to be paid.</p>
            <Button asChild size="sm" className="mt-2">
              <Link to="/staff/profile">Complete profile</Link>
            </Button>
          </Step>
          <Step n={2} done={applied} title="Put your name down for shifts">
            <p>
              Tap <strong>I can work this</strong> on any open shift below. Sarah picks the team and you'll get a confirmation with
              your pay.
            </p>
          </Step>
        </ol>
      </CardContent>
    </Card>
  );
}

function AddToCalendar({ shift, role }: { shift: Shift; role: string }) {
  return (
    <p className="text-xs">
      <a className="text-brand hover:underline" href={googleCalendarUrl(shift, role)} target="_blank" rel="noreferrer">
        + Google Calendar
      </a>
      <span className="text-muted-foreground"> · </span>
      <button type="button" className="text-brand hover:underline" onClick={() => downloadIcs(shift, role)}>
        Apple / Outlook
      </button>
    </p>
  );
}
