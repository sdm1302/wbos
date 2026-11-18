# WBOS

A Next.js application for WBOS account creation, sign-in, password recovery, and compulsory WhatsApp Business connection. Application files live at this repository's root.

## Hosted preview

- Sign in: https://wbos-xi.vercel.app/login
- WhatsApp connection screen: https://wbos-xi.vercel.app/preview/connect
- Vercel project: https://vercel.com/s-37b0/wbos

The hosted preview runs independently of your computer. Supabase, Google OAuth and Meta credentials are not configured yet, so real account login and number connection remain unavailable. The connection preview is visual only and does not unlock a workspace.

Use this same repository for future changes. Git integration is connected to Vercel; updates to `main` trigger production builds. See `CONTRIBUTING.md` for branches and pull requests, and `docs/HOSTING.md` for hosting configuration.

## Open it on Windows

1. Extract the ZIP. Open the **WBO** folder, not the ZIP preview.
2. Install Node.js 22 LTS or newer from https://nodejs.org if you do not have Node.js.
3. Double-click **Start-WBOS.cmd**. Leave that terminal open while the website runs.
4. Open **http://localhost:3000** in your browser.

Or run these commands in a terminal opened inside WBO:

```powershell
npm ci
npm run dev
```

The pages render without credentials. Email login, Google login and WhatsApp connection do **not** simulate success. They become functional only after the setup below. `/preview/connect` lets you inspect the compulsory WhatsApp screen without an account while Supabase is unconfigured (or in development). It cannot unlock a workspace. `/preview/mobile` provides a 390-pixel visual review in development only. No dashboard or messaging features are included.

## 1 Configure Supabase

1. Create a Supabase project at https://supabase.com. Select an appropriate region for your business.
2. Open SQL Editor and run `supabase/migrations/001_initial.sql` **once in a fresh project**. The migration creates the tables, row access policies, signup trigger and server-only atomic connection function. Do this before creating accounts. The first release supports one workspace per user and one WhatsApp number per workspace.
3. Copy `.env.example` to `.env.local` (Windows: `Copy-Item .env.example .env.local`). Fill in your project URL, publishable key and service-role key. The service-role key must remain server-only.
4. In Authentication → Providers, enable email/password. **Keep Confirm email enabled.** Set a minimum password length of 12 and enable appropriate password strength and rate-limit settings.
5. In Authentication → URL Configuration set Site URL to `http://localhost:3000` for local work. Add `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/callback?next=/reset-password` to allowed redirect URLs. Add equivalent exact HTTPS URLs when deploying.
6. Configure SMTP for reliable email delivery. Supabase's test email delivery has restrictions and is unsuitable for public launch. New signup creates a workspace, but access still requires confirmed email and WhatsApp connection.
7. For confirmation links that work when opened on another device, change the Confirm signup email link to:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Confirm my email</a>
```

For Reset Password use:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Reset my password</a>
```

The OAuth/PKCE callback is also implemented. Only the fixed recovery destination is accepted in its `next` parameter; arbitrary redirects are rejected.

## 2 Enable Google sign-in

1. Create a Google OAuth web client in Google Cloud. Configure its consent screen for your business.
2. Add the Supabase callback URL shown in the Supabase Google provider settings as the Google authorised redirect URI (usually `https://YOUR-PROJECT.supabase.co/auth/v1/callback`). Do not confuse this with WBOS's `/auth/callback`.
3. Enable Google in Supabase and place the Google client ID and secret **there**, not in browser code.
4. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` in `.env.local`. Restart the application.

Google users get a workspace called “My business” initially. Editing the business profile is outside this release. Existing accounts should use their existing sign-in method; no manual identity linking is implemented here.

## 3 Configure real WhatsApp onboarding

This release implements the standard **new Cloud API number** path using Meta's documented Embedded Signup flow. Existing WhatsApp Business App numbers, coexistence and provider migration are not enabled. Do not delete an existing WhatsApp account to test this.

1. Create/configure the Meta business and developer app under your business. Complete the applicable Tech Provider verification, App Review and advanced-access requirements before onboarding unrelated customers. Development testing is limited by Meta app roles and permissions.
2. Configure Facebook Login for Business using the WhatsApp Embedded Signup configuration. Use the current v4 configuration and request the permissions needed for WhatsApp business management and messaging.
3. Set the public Meta app ID and configuration ID in `.env.local`. Keep `META_APP_SECRET` server-only. `NEXT_PUBLIC_META_GRAPH_VERSION` defaults to `v27.0`, based on the official docs checked for this implementation. Confirm the version enabled for your Meta app.
4. Set `APP_URL` to your real **HTTPS** WBOS origin. Add that domain and exact return URLs in Meta's allowed-domain / OAuth settings. Meta Embedded Signup requires HTTPS; ordinary `http://localhost:3000` is for UI/email development only.
5. Generate a 32-byte encryption key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Put the result in `TOKEN_ENCRYPTION_KEY`. Back up this secret securely: losing it makes saved credentials unreadable. Do not replace it without a migration that re-encrypts existing ciphertext.
6. Choose a random webhook verification secret for `META_WEBHOOK_VERIFY_TOKEN`. Configure Meta's webhook callback to `https://YOUR-DOMAIN/api/whatsapp/webhook`; use that same verification secret. Subscribe to `account_update`. This release handles connection-revocation events only; message processing is outside scope.
7. Run and test the flow with an eligible new number. The user chooses a six-digit two-step PIN, then signs into Meta and verifies their phone number in Meta's window. The chosen PIN is **not** the SMS verification code.

The server exchanges the returned code, checks the token/app/permissions, verifies that the phone belongs to the accessible WABA, subscribes the app, registers the number, verifies connected status, then stores the connection and encrypted credentials in one database transaction. A popup closing or client-supplied “success” flag cannot unlock access. It does not send messages or perform billing setup.

Meta tokens can expire. The workspace route checks stored expiry and revalidates the phone through Meta before every entry. Expired/revoked credentials, pending number status and network failures leave the workspace locked. Customers reconnect when required; automated token renewal and account support tooling are future work.

## Storage and access

| Table or service | Contents | Access |
| --- | --- | --- |
| Supabase Auth | Login identities, password hashes, confirmation and session handling | Auth service |
| `profiles` | User ID, full name | Own authenticated user |
| `businesses` | Business name, owner ID | Business member |
| `business_members` | User/workspace association and role | User's own membership |
| `whatsapp_connections` | WABA ID, phone ID, display number, connection status | Members can read; only server can write |
| `whatsapp_credentials` | AES-256-GCM encrypted token and PIN, token expiry | Server service role only; no browser grants |

Sessions use Supabase SSR cookies and are validated with `getUser()` on the server. The workspace route enforces account, verified email, membership and a live WhatsApp connection. Do not implement future dashboard/API routes without reusing these checks. `metaConfigured()` and missing-service behaviour fail closed; no demo cookies or localStorage flags grant access. Native Supabase rate limits apply; configure edge/IP abuse controls and CAPTCHA before public traffic. No credentials are included in this archive.

## Routes

| Route | Purpose |
| --- | --- |
| `/login` | Email/password and Google sign-in |
| `/signup` | New account with name and business |
| `/forgot-password` | Request a password reset |
| `/reset-password` | Choose a new password with a valid session |
| `/connect-whatsapp` | Authenticated mandatory WhatsApp connection |
| `/workspace` | Protected setup-complete page only |
| `/preview/connect` | Labelled visual preview; no access or connection granted |
| `/about-access` | Initial privacy/access explanation |

## Validate

```powershell
npm run typecheck
npm test
npm run build
```

Security tests cover authenticated encryption, tampering, redirect allowlisting, Meta message origins and webhook signatures. Run `supabase/tests/access.sql` in the SQL Editor of the configured **test** project to check isolation and write restrictions; it rolls back its test records. End-to-end live Google, email delivery, database policies and Meta onboarding require your own configured services and were not exercised with real accounts during creation.

Before public use, replace the initial privacy explanation with your legal entity/contact, retention/deletion process and final terms/privacy documents. Verify real signup → confirmation → mandatory WhatsApp → workspace; cancelled/expired onboarding; two-business isolation; logout; password recovery; revoked tokens; webhook delivery and your hosting's rate limiting. Live account integration testing is a release gate, not a claim of completion here.

## Design and assets

Custom ivory/evergreen styling, an original WBOS mark, self-hosted Manrope fonts, Georgia italic display typography and CSS conversation artwork. Font license: `public/fonts/OFL.txt`. WhatsApp and Google marks identify the respective services; WBOS is independent and makes no partnership or endorsement claim. No external font request or tracking script is required to render the pages. Meta's SDK loads only on the configured connection screen.

## Primary technical references

- https://supabase.com/docs/guides/auth/server-side/creating-a-client
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/implementation
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider
