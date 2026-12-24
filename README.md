# USDT Rewards landing page

Static, transparent app-information landing page for deployment on Tencent EdgeOne Pages.

## Files to upload to GitHub
Upload the complete contents of this project, preserving the folder structure:
- `public/index.html`
- `public/app.js`
- `functions/api/README.md` (deployment note only)
- `README.md`
- `.gitignore`

## Before deployment
1. Edit `public/app.js`.
2. Replace `APP_DOWNLOAD_URL` with the verified official app download URL.
3. Commit and push the changes.
4. In EdgeOne Pages, import the GitHub repository.
5. Set the build command to empty / no build (static site).
6. Set the output directory to `public`.

This starter does not collect or transmit visitor device data, GPS, camera images, gallery files, contacts, or messages. It does not include Telegram forwarding. Add only clearly disclosed, purpose-limited features with explicit user action and appropriate backend safeguards.
