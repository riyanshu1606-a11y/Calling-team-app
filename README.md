# Rynpay Calling Assistant Management

A responsive Admin + Assistant calling workspace.

## Current implementation

- Admin and assistant login using Supabase users and bcrypt password hashes.
- Admin can create assistants, activate/deactivate accounts, view call records, reports, and edit rate amounts.
- Assistants can log calls and view their own call records and earnings.
- Recording upload is explicit: assistant selects a call and an audio file they are authorized to share.
- Calls start at 50% payable when no recording is available. A recording upload sets the amount to 100%; admin can approve or reject it. Rejection returns it to 50%.
- Optional Telegram delivery and Google Sheets webhook integration.
- Supabase private Storage bucket: `call-recordings`.

## Important recording limitation

A browser website cannot silently turn on Android cellular call recording or scan protected call-recording folders. The user must select and upload an accessible audio file, or a separately built Android app with explicit OS permissions must be used. The current web app does not perform background device scanning.

## Backend / EdgeOne Pages

The Express API is in `cloud-functions/express/[[default]].js`; EdgeOne serves it under `/express`. The frontend calls `/express/*`.

1. Connect this GitHub repository to EdgeOne Pages.
2. Deploy the `feature/full-calling-management` branch for preview, or merge its PR into your production branch when ready.
3. Use the repository root as project root and serve the root static `index.html`. No frontend build step is required.
4. Confirm EdgeOne's Node.js Express Cloud Function runtime recognizes `cloud-functions/express/[[default]].js`.
5. Configure these environment variables in EdgeOne (never commit secrets):
   - `SUPABASE_URL` — URL of the NEW Supabase project
   - `SUPABASE_SERVICE_ROLE_KEY` — secret server-side key only
   - `SESSION_SECRET` — long random secret (32+ random bytes)
   - `ADMIN_NAME=Pikachu`
   - `ADMIN_EMPLOYEE_ID=TL-001`
   - `ADMIN_PASSWORD` — strong private password
   - Optional: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
   - Optional: `SHEETS_WEBHOOK_URL`, `SHEETS_WEBHOOK_SECRET`
6. Deploy and test `/express/health`, then sign in using the configured admin credentials.

## Supabase

The separate project `calling-assistant-new` was prepared with tables for users, call_records, rate_rules and audit_logs, plus a private `call-recordings` bucket. Do not point this app at the old `calling-assistant-test` project.

Initial rate values currently stored in the database are provisional and admin-editable. Confirm the correct pay slabs before real payroll use.

## Google Sheets

The app sends a JSON POST to `SHEETS_WEBHOOK_URL` with header `x-webhook-secret`. Deploy a Google Apps Script Web App that validates this secret and writes the payload to the intended spreadsheet. Direct Google Sheets connection is not included.

## Security / production checklist

- Keep the Supabase service-role key only in EdgeOne server-side environment variables.
- Set a unique long `SESSION_SECRET` and a strong admin password.
- Use HTTPS.
- Review recording consent, retention, access controls and applicable laws before collecting call audio.
- Test role permissions, upload limits, rate calculations, backups and reports before payroll use.
- This is an initial implementation; do not treat it as production-audited.
