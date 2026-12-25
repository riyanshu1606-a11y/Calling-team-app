# Rynpay Calling Assistant Management

## Project files
- `index.html`: responsive login and starter dashboards
- `server.js`: Express API, session authentication, admin-only assistant creation
- `package.json`: dependencies and start command
- `.env.example`: environment variable template
- `schema.sql`: PostgreSQL users table

## Important hosting note
This project is a Node.js application, not a static-only HTML site. It needs a Node.js host and a PostgreSQL database. A static Pages deployment alone cannot run `server.js`.

## Setup
1. Create a PostgreSQL database (for example, Neon).
2. Set the environment variables shown in `.env.example` in your host dashboard:
   - `DATABASE_URL`
   - `DATABASE_SSL=true`
   - `SESSION_SECRET` (long random secret)
   - `ADMIN_NAME=Pikachu`
   - `ADMIN_EMPLOYEE_ID=TL-001`
   - `ADMIN_PASSWORD` (set a strong private password)
   - `NODE_ENV=production`
3. Deploy this repository as a Node.js web service with build command `npm install` and start command `npm start`.
4. Open the deployed URL. The server creates the first Admin account automatically if it does not already exist.
5. Sign in using Employee ID `TL-001` and the private password you set in the host environment.

## Security
- Do not commit `.env` or real passwords.
- The requested password `Admin` is weak. Set a strong password before deploying publicly.
- Passwords are hashed with bcrypt. Sessions use HTTP-only cookies.
- This is a starter: add rate limiting, CSRF protection, secure persistent session storage, audit logs, account edit/deactivation, and backups before production use.
- Call logging, earnings, recording uploads, Telegram delivery, and spreadsheet integration are not implemented yet.
