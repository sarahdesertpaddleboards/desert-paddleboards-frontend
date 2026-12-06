import { Link } from "react-router-dom";

/**
 * The exact consent wording next to the "Text me shift updates" checkbox.
 * Shared by the real staff profile, the public opt-in example (/sms-opt-in)
 * and /sms-terms, so what carriers review is always what staff see.
 * (Twilio toll-free verification rejected a plain mock-up in Nov 2026:
 * "Opt-In Example Must Be Complete, Branded, and Legible".)
 */
export const SMS_CONSENT_TITLE = "Text me shift updates";

export default function SmsConsentText({ linkClassName = "text-brand underline" }: { linkClassName?: string }) {
  return (
    <>
      By ticking this box, I agree to receive automated text messages from <strong>Desert Paddleboards</strong> at the mobile
      number above about my shifts: confirmations, changes, reminders, pay updates and login links I request. Msg frequency
      varies (typically a few a month). Msg &amp; data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a
      condition of working with us.{" "}
      <Link to="/sms-terms" className={linkClassName} target="_blank">
        SMS Terms
      </Link>{" "}
      &amp;{" "}
      <Link to="/privacy" className={linkClassName} target="_blank">
        Privacy Policy
      </Link>
      .
    </>
  );
}
