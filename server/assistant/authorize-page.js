/** The connect page: sign in, allow, or a plain error. No external assets. */
import { escapeHtml } from "../staff/email.js";
import { randomSecret } from "../staff/http.js";

const STYLE = `
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:#f4f6f7;color:#1f2937;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}
main{width:100%;max-width:440px;background:#fff;border-radius:16px;padding:28px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
h1{font-size:22px;line-height:1.25;margin:0 0 12px;color:#1f3a4d}p{margin:0 0 14px}ul{margin:0 0 18px;padding-left:20px}li{margin:4px 0}
label{display:block;font-weight:600;margin-bottom:6px}input{width:100%;font:inherit;padding:12px;border:1px solid #9ca3af;border-radius:10px;margin-bottom:14px}
button{font:inherit;font-weight:600;padding:12px 20px;border-radius:999px;border:1px solid #1f3a4d;background:#1f3a4d;color:#fff;cursor:pointer;width:100%;margin-top:8px}
button.quiet{background:#fff;color:#1f3a4d}button:focus-visible,input:focus-visible{outline:3px solid #3e7c84;outline-offset:2px}.gap{margin:16px 0 0}.small{font-size:14px;color:#4b5563}`;

const LOGIN_SCRIPT = `
const f=document.getElementById("f"),m=document.getElementById("m");
async function check(){try{const r=await fetch("/staff-api/me");if(r.ok)location.reload()}catch{}}
f.addEventListener("submit",async e=>{e.preventDefault();m.textContent="Sending…";
 const r=await fetch("/staff-api/auth/request-link",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:f.email.value})});
 const b=await r.json().catch(()=>({}));
 if(!r.ok){m.textContent=b.message||"That didn't work. Please try again.";return}
 m.textContent="Check your email. Open the link in this same browser, then come back to this tab.";
 if(b.devLink){const a=document.createElement("a");a.href=b.devLink;a.target="_blank";a.textContent=" Local test link";m.append(a)}
 setInterval(check,3000)});
addEventListener("focus",check);`;

export function page(view, status = 200) {
  const nonce = randomSecret(16);
  const app = escapeHtml(view.clientName);
  let body = "";
  let script = "";
  if (view.kind === "error") {
    body = `<h1>Can't connect</h1><p>${escapeHtml(view.message)}</p>`;
  } else if (view.kind === "login") {
    script = `<script nonce="${nonce}">${LOGIN_SCRIPT}</script>`;
    body = `<h1>Sign in to connect ${app}</h1><p>Use the email you use for the staff area. We'll send you a sign-in link.</p>
      <form id="f"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required autofocus>
      <button type="submit">Email me a link</button></form><p id="m" role="status" class="gap"></p>`;
  } else {
    body = `<h1>Let ${app} help run Desert Paddleboards?</h1>
      <p>You're signed in as <strong>${escapeHtml(view.staffName)}</strong>. It will be able to:</p>
      <ul><li>see and change events, staff and pay records</li><li>see bookings and guest lists</li><li>see website visits and sales from Google Analytics</li><li>see Facebook and Instagram ads, and pause, switch on or change them within your spending limits</li><li>change class dates, shop items and videos on the website</li></ul>
      <p>It shows you first, and waits for your yes, before it messages anyone, changes a price or removes something. It can't move money.</p>
      <form method="post" action="/oauth/authorize${escapeHtml(view.query)}">
      <button name="decision" value="allow">Allow</button><button class="quiet" name="decision" value="deny">Not now</button></form>
      <p class="small gap">You'll go back to ${escapeHtml(view.returnHost)}. Only allow this if you just started it yourself.</p>`;
  }
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Connect your assistant · Desert Paddleboards</title><style nonce="${nonce}">${STYLE}</style></head><body><main>${body}</main>${script}</body></html>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "same-origin",
        "x-frame-options": "DENY",
        // No form-action rule: browsers apply it to the redirect after Allow, which leaves this site.
        "content-security-policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`,
      },
    },
  );
}
