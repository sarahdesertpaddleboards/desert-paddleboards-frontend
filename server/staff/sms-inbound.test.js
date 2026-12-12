import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applyDeliveryStatus, forwardEmail, keywordOf, twilioSignature, validTwilioRequest } from "./sms-inbound.js";

const url = "https://desertpaddleboards.com/staff-api/sms/inbound";
const params = { AccountSid: "ACtest", From: "+14805550123", Body: "Running 10 min late", MessageSid: "SM1" };

function nodeSig(token, u, p) {
  const data = u + Object.keys(p).sort().map((k) => k + p[k]).join("");
  return createHmac("sha1", token).update(data).digest("base64");
}

describe("twilio signature", () => {
  it("matches Twilio's algorithm", async () => {
    expect(await twilioSignature("tok", url, params)).toBe(nodeSig("tok", url, params));
  });
  it("accepts a real request and rejects tampering", async () => {
    const env = { TWILIO_AUTH_TOKEN: "tok", TWILIO_ACCOUNT_SID: "ACtest" };
    const sig = nodeSig("tok", url, params);
    expect(await validTwilioRequest(env, url, params, sig)).toBe(true);
    expect(await validTwilioRequest(env, url, { ...params, Body: "x" }, sig)).toBe(false);
    expect(await validTwilioRequest(env, url, params, null)).toBe(false);
    expect(await validTwilioRequest({ ...env, TWILIO_ACCOUNT_SID: "ACother" }, url, params, sig)).toBe(false);
  });
});

describe("keywords and email", () => {
  it("spots one-word keywords only", () => {
    expect(keywordOf(" stop. ")).toBe("STOP");
    expect(keywordOf("Stop by later?")).toBe("");
  });
  it("names the staff member and escapes the text", () => {
    const m = forwardEmail({ staff: { name: "Jane Example", email: "jane@x.com" }, from: "+14805550123", body: "<b>late</b>", media: [], keyword: "" });
    expect(m.subject).toBe("Text from Jane Example");
    expect(m.html).toContain("&lt;b&gt;late&lt;/b&gt;");
    expect(forwardEmail({ staff: null, from: "+1999", body: "STOP", media: [], keyword: "STOP" }).subject).toBe("+1999 turned off staff texts");
  });
});

describe("delivery reports", () => {
  function fakeDb() {
    const calls = [];
    return {
      calls,
      prepare: (sql) => ({ bind: (...args) => ({ run: async () => (calls.push({ sql, args }), { meta: { changes: 1 } }) }) }),
    };
  }
  it("records delivered and undelivered (with the error code)", async () => {
    const db = fakeDb();
    expect(await applyDeliveryStatus(db, { MessageSid: "SM1", MessageStatus: "delivered" })).toBe(true);
    expect(await applyDeliveryStatus(db, { MessageSid: "SM2", MessageStatus: "undelivered", ErrorCode: "30003" })).toBe(true);
    expect(db.calls[0].args.slice(0, 2)).toEqual(["delivered", null]);
    expect(db.calls[1].args.slice(0, 2)).toEqual(["undelivered", "twilio 30003"]);
    expect(db.calls[0].sql).toContain("NOT IN ('delivered', 'undelivered')");
  });
  it("ignores interim statuses", async () => {
    const db = fakeDb();
    expect(await applyDeliveryStatus(db, { MessageSid: "SM1", MessageStatus: "sent" })).toBe(false);
    expect(await applyDeliveryStatus(db, { MessageStatus: "delivered" })).toBe(false);
    expect(db.calls).toHaveLength(0);
  });
});
