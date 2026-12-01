import { Link } from "react-router-dom";
import Seo from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import SmsConsentText, { SMS_CONSENT_TITLE } from "@/staff/components/SmsConsentText";

/**
 * Public copy of the SMS opt-in on the staff profile (desertpaddleboards.com/staff/profile,
 * behind a login), for carrier / Twilio toll-free verification reviewers. Same
 * components and the same consent text component as the real page; filled with
 * example details. public/sms-opt-in-example.png is a screenshot of this page.
 */
export default function SmsOptInExample() {
  return (
    <div className="min-h-screen bg-[#f6f4ef] text-foreground">
      <Seo
        title="Staff Text Opt-In Example | Desert Paddleboards"
        description="How Desert Paddleboards event staff opt in to shift text messages on their staff profile."
        noindex
      />
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <img src="/logo.webp" alt="Desert Paddleboards" className="h-9 w-auto" />
          <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand">Staff</span>
          <nav className="ml-auto flex gap-1 text-sm">
            <span className="rounded-md px-3 py-1.5">Shifts</span>
            <span className="rounded-md px-3 py-1.5">Earnings</span>
            <span className="rounded-md bg-brand-dark px-3 py-1.5 text-white">Profile</span>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="mb-4 rounded-lg border border-brand/30 bg-white px-4 py-3 text-sm text-muted-foreground">
          <strong className="text-foreground">Opt-in example.</strong> This is the profile page every Desert Paddleboards staff
          member fills in at <strong className="text-foreground">desertpaddleboards.com/staff/profile</strong> (private, behind a
          login), shown here with example details. The text box is <strong className="text-foreground">unticked by default</strong>;
          texts start only after the staff member ticks it and saves.
        </p>

        <Card>
          <CardHeader>
            <CardTitle className="text-2xl text-brand-dark">Your profile</CardTitle>
            <CardDescription>Your name, your mobile (tick the box to get shift updates by text), and how you'd like to be paid.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="ex-email">Email</Label>
              <Input id="ex-email" readOnly value="jane.example@gmail.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ex-name">Your name</Label>
              <Input id="ex-name" readOnly value="Jane Example" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ex-phone">Mobile phone</Label>
              <Input id="ex-phone" type="tel" readOnly value="(480) 555-0123" />
              <label className="flex items-start gap-2.5 rounded-lg border-2 border-brand/50 bg-white p-3 text-sm">
                <input type="checkbox" readOnly className="mt-0.5 size-4 shrink-0 accent-[#1f3a4d]" aria-label={SMS_CONSENT_TITLE} />
                <span>
                  <span className="font-medium">{SMS_CONSENT_TITLE}</span>
                  <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                    <SmsConsentText />
                  </span>
                </span>
              </label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ex-pay">How you'd like to be paid</Label>
              <Input id="ex-pay" readOnly value="Venmo" />
            </div>
            <Button type="button">Save</Button>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Desert Paddleboards (Blue Wave Experiences Inc) · Mesa, Arizona · sarah@desertpaddleboards.com · 602.456.0884 ·{" "}
          <Link to="/sms-terms" className="underline">
            SMS Terms
          </Link>{" "}
          ·{" "}
          <Link to="/privacy" className="underline">
            Privacy Policy
          </Link>{" "}
          ·{" "}
          <Link to="/terms" className="underline">
            Terms of Service
          </Link>
        </p>
      </main>
    </div>
  );
}
