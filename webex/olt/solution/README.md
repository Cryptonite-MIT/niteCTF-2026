## OLT

**Category:** web / xs-leaks  
**Flag:** `nite{0n3_l45t_n1t3_w1th_th3_g4ng}`  
**Solves:** 68

> *It's the support team's last night shift, and the break-glass credential is still in the staff vault. You're just a customer... for now.*

Tessera is a helpdesk. Customers open tickets, attach screenshots, and optionally escalate a ticket URL to Trust & Safety, where an admin reviews it.

## TL;DR

1. **Script on the attachment host.** nginx copies a decoded `%0d%0a` from the filename into `Content-Disposition`. The response splits, the CSP `sandbox` and `nosniff` headers fall into the body, and the `.html` extension makes nginx serve a GIF/HTML polyglot as HTML.
2. **Cookie tossing.** From `files.tessera.test`, set our own session cookie for `path=/theme.css` on `.tessera.test`. The bot now loads only its stylesheet as us, while every page stays admin.
3. **CSS injection through the theme API** with `}`, `<` and `\` banned, using CSS nesting. The trap: after the first injection, the rest of `theme.css` is nested inside an unclosed rule. `X:not(&)` gets out.
4. **What to leak:** the admin's CSRF token from `<meta name="csrf-token">`, with `html:has([content^=...])`.
5. **Connection-pool counting oracle.** The CSP only allows same-origin requests, so the only signal is how many of Chrome's six sockets the conditional long-polls take. Six thresholds per page load leak a byte in three loads.
6. **Promotion.** A same-site POST to `/staff/members` with the leaked token makes us an agent, and `/staff/vault` returns the flag.

---

## recon

| service | internal name | exposed | notes |
|---|---|---|---|
| nginx, helpdesk vhost | `helpdesk.tessera.test` | 8080 | proxies the Express app |
| nginx, files vhost | `files.tessera.test` | 8081 | serves `/srv/files/<fid>` |
| app | `app:3000` | no | Express, express-session in Redis, helmet |
| bot | `bot:3000` | no | Chromium 149 via puppeteer, signs in as admin |
| redis | `redis:6379` | no | users, sessions, tickets |

Things that shape the attack:

- **Helpdesk headers:** CSP `default-src 'self'` (scripts, styles, images, fonts and connections all same-origin only), `frame-ancestors 'none'`, COOP `same-origin`, CORP `same-origin` and `Cache-Control: no-store` on every response.
- **Session:** the cookie is `tessera_sid`: httpOnly, `SameSite=Lax`, host-only on the helpdesk.
- **CSRF:** every POST needs `_csrf` to match a per-session token. Every page carries it in `<meta name="csrf-token">`.
- **Escalation:** only `http(s)` links to `helpdesk.tessera.test` or `files.tessera.test` are accepted. The bot opens the link and closes any popup after 3 seconds.
- **Uploads:** a magic-byte check accepts PNG, JPEG, GIF and WebP. The file is stored under a random 32-hex id.
- **Theme:** six colour fields, set through `/settings` or `PUT /api/v1/theme` (Bearer token, CORS `*`). They're injected raw into `/theme.css`, and only `}`, `<` and `\` are rejected. Admins can't change their own theme.
- **`/api/live/poll?timeout=<ms>`** is a long-poll used by the ticket page. It needs a session and holds the request open for up to 30 s.

---

## reading the source

The bot logs in as admin, navigates to the escalated URL, and sits there for 75 seconds. It allows popups but closes any new tab after 3 seconds.

```js
const REVIEW_MS = 75_000;
const POPUP_MS  = 3_000;

browser.on('targetcreated', async target => {
  if (target.type() !== 'page') return;
  await sleep(POPUP_MS);
  const p = await target.page().catch(() => null);
  if (p) await p.close().catch(() => {});
});

await page.goto(url, { waitUntil: 'load', timeout: 10_000 }).catch(() => {});
await sleep(REVIEW_MS);
```

The escalation endpoint only accepts links to `helpdesk.tessera.test` or `files.tessera.test`.

The flag lives at `/staff/vault`, readable by agents and above. Agents are created via `/staff/members`, which requires the admin's CSRF token.

```js
app.post('/staff/members', requireRole('admin'), async (req, res) => {
  await redis.hSet(`user:${target}`, 'role', role);
  res.redirect('/');
});

app.get('/staff/vault', requireRole('admin', 'agent'), (req, res) => {
  res.type('text/plain').send(`Tessera break-glass credential\n\n${FLAG}\n`);
});
```

So the goal is: get the admin's CSRF token, POST to `/staff/members` to promote our account to agent, then GET `/staff/vault`.

The theme API lives on `/api/v1` with open CORS, authenticated by a Bearer API token from the settings page.

```js
api.put('/theme', async (req, res) => {
  const theme = cleanTheme(req.body);
  await redis.hSet(`user:${req.apiUser}`, 'theme', JSON.stringify(theme));
  res.json({ ok: true, theme });
});
```

The CSRF token is a 32-hex string stored in the session, rendered into every page as `<meta name="csrf-token" content="...">`.

The long-poll endpoint is what makes the XS-Leak tick:

```js
app.get('/api/live/poll', async (req, res) => {
  const timeout = Math.min(Math.max(parseInt(req.query.timeout, 10) || 0, 0), 30000);
  const event = await new Promise(resolve => {
    const done = ev => { clearTimeout(timer); live.off(channel, done); resolve(ev); };
    const timer = setTimeout(() => done(null), timeout);
    live.on(channel, done);
    req.on('close', () => done(null));
  });
  res.json({ event });
});
```

---

## script on the attachment host

The attachment upload checks magic bytes (PNG, JPEG, GIF, WebP) and stores the file under a random 32-hex ID. Files are served by a separate `files.tessera.test` vhost.

```nginx
location ~ "^/(?<fid>[a-f0-9]{32})/(?<fname>[^/]+)$" {
    alias /srv/files/$fid;
    add_header Content-Disposition 'inline; filename="$fname"' always;
    add_header Content-Security-Policy "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Cache-Control "private, max-age=600" always;
}
```

Requesting a normal attachment as `x.html` already gets `text/html` -- nginx picks the MIME type from the requested URI's extension, not from the stored file. The sandbox CSP still blocks scripts, though.

The bug: nginx regex captures hold the **decoded** URI, and `add_header` writes them out verbatim. Requesting `/<fid>/a%0d%0a%0d%0a.html` gives:

```
HTTP/1.1 200 OK
Content-Type: text/html
Content-Length: <size of the stored file>
Content-Disposition: inline; filename="a

"
Content-Security-Policy: default-src 'none'; ... sandbox      <- now body
X-Content-Type-Options: nosniff                                <- now body
Cache-Control: private, max-age=600                            <- now body

GIF89a<script>...
```

The empty line ends the header block, so the CSP and `nosniff` become body text, and the page is HTML with no CSP on the `files.tessera.test` origin.

Two details matter:

- **Polyglot:** the upload must start with `GIF89a` to pass the check. `GIF89a<script>...</script>` is still valid HTML for the browser.
- **Truncation:** `Content-Length` is still the stored file's size, and the headers pushed into the body use up some of it. The end of the file gets cut off, so the payload needs trailing padding.

The attachment link the app generates double-encodes the filename, so the split URL has to be built by hand. It's escalated as `http://files.tessera.test/<fid>/a%0d%0a%0d%0a.html`.

---

## cookie tossing onto the stylesheet only

`files.tessera.test` and `helpdesk.tessera.test` share the parent domain `tessera.test`, so script on the files host can set a cookie scoped to the whole domain:

```js
document.cookie = `tessera_sid=${OUR_SID}; domain=tessera.test; path=/theme.css`;
```

- **Order:** Chrome sends cookies with longer paths first, so requests to `/theme.css` carry `tessera_sid=<ours>; tessera_sid=<admin>`.
- **First wins:** express-session's cookie parser keeps the first value, so the stylesheet renders our theme.
- **Everything else stays admin:** every other path only gets the admin cookie, so the page around it -- including the CSRF token in its `<head>` -- still belongs to the admin.

Tossing the cookie onto `/` instead would make the whole page ours and leave nothing to steal.

---

## CSS injection via the theme API

The settings page exposes six color fields. Values go into `/theme.css` with no escaping beyond blocking `}`, `<`, and `\`:

```css
.topbar { background-color: ${primary} }
.topbar a, .topbar .linkish { color: ${onPrimary} }
.content a, .foot a { color: ${accent} }
.panel { background-color: ${surface} }
.panel, .topbar, .foot { border-color: ${border} }
h1, h2 { color: ${heading} }
```

Without `}` you can't close the current rule. CSS nesting helps: open a nested rule, let the template's own `}` close it.

```
primary = #7a8896;html:has(COND) &{background-image:url(/api/live/poll?timeout=700)
```

```css
.topbar { background-color: #7a8896;html:has(COND) &{background-image:url(...) }
```

The `}` closes the nested rule, not `.topbar`. Everything after it in the file is now nested inside `.topbar`, and in the next field's line, `&` stands for `.topbar a, .topbar .linkish` inside `.topbar`. A second payload written the same way silently matches nothing. Only one condition ever fires, and the cause only shows up in the parsed stylesheet in devtools.

The way out is a selector that doesn't depend on its parent: `X:not(&)` matches every `X` that isn't the parent rule's element. One distinct element per field gives six rules that fire independently:

| field | selector used |
|---|---|
| primary | `&` (`.topbar` itself) |
| onPrimary | `body:not(&)` |
| accent | `.foot:not(&)` |
| surface | `.panel:not(&)` |
| border | `main:not(&)` |
| heading | `h1:not(&)` |

Each rule fires `background-image:url(/api/live/poll?timeout=700)` when its condition is true, holding one socket.

---

## connection-pool counting oracle

Chrome allows at most 6 connections per pool group. A conditional `url(/api/live/poll?timeout=700)` holds one socket for 700 ms. If N conditions are true, N sockets are taken.

From the XSS page on `files.tessera.test`:

1. PUT the theme with up to six threshold conditions via the API (Bearer auth, CORS allows it).
2. `window.open('http://helpdesk.tessera.test/')`. The popup loads as admin with our CSS applied.
3. After 350 ms, fire six credentialed probes: `fetch('/api/live/poll?timeout=200', {mode:'no-cors', credentials:'include'})`.
4. Count the probes that took over 300 ms. That count equals the number of true conditions.

Gotchas:

- **Probes must be credentialed.** Uncredentialed requests use a different pool group and never queue, so the oracle goes blind.
- **COOP and CORP don't stop timing.** They block reading the popup or the responses, not measuring how long requests take.
- **The popup must close between loads.** The bot closes popups after 3 seconds anyway, but a query takes about 1 second, so the timing is set up to let each popup's requests finish before the next query.

**Calibration:** before the main loop, run two anchor loads -- a known-false condition (`content^=" "` can never match a hex string) and a known-true baseline (`meta[name="csrf-token"]` exists on every page). Measure the median response time for each. Set the detection threshold between the two so network jitter doesn't flip the result.

**Turning a count into bits:** make the six conditions nested thresholds on the next byte: "byte < b1", "byte < b2", ..., "byte < b6". The count k tells us which of 7 intervals the byte is in. 256 values narrow to 37, then 6, then 1 -- so **3 page loads per byte and 48 for the whole token**.

**Time budget:** the bot stays for 75 s. One load takes about 1 s, so the counting oracle finishes in about 49 s with ~25 s of headroom. A plain one-bit binary search needs 128 loads and runs out of time. That's why the multi-condition-per-load design is in there.

---

## promotion and flag

With the CSRF token leaked:

```js
fetch('http://helpdesk.tessera.test/staff/members', {
  method: 'POST', mode: 'no-cors', credentials: 'include',
  body: new URLSearchParams({ _csrf: token, username: ME, role: 'agent' }),
});
```

The request is same-site, so the `SameSite=Lax` admin cookie is attached. Our account is promoted. Then:

```
GET /staff/vault

nite{0n3_l45t_n1t3_w1th_th3_g4ng}
```

---

## things that don't work (on purpose)

- **Framing or popup inspection:** `frame-ancestors 'none'` and COOP `same-origin` rule out counting frames and reading the window.
- **Reading responses:** CORP `same-origin` makes every no-cors response opaque or blocked. The API's CORS only uses Bearer auth and ignores cookies.
- **HTTP cache probing:** `no-store` everywhere. That includes the cookie-bomb trick.
- **Stealing the session:** the cookie is httpOnly and host-only on the helpdesk, so it's never sent to the files host.
- **Theme on the admin's own account:** blocked for staff in the UI, and the API needs the admin's Bearer token.
- **CSRF shortcuts:** multipart and array `_csrf` tricks are rejected, and no GET changes state.

---

## running the solver

Needs Node 20+, no packages.

```
node solve.js http://<instance>:8080
```

The script registers a user, uploads the polyglot, escalates the split URL (retrying while the reviewer is busy), and polls `/staff/vault` until the promotion lands, about 60 s in total.

Sample run:

```
[exploit] calibration fired: none=0 three=3
...
[exploit] token=f8e4fdd197c7a591be92f0e0a9cb2140 (48.9s)
[+] nite{0n3_l45t_n1t3_w1th_th3_g4ng}
```

If calibration doesn't read `none=0 three=3` on slower infrastructure, raise `SETTLE`, `P` and `C` in `exploit.js` together. The budget still has about 25 s of headroom.
