# Square Circles

Mix your worlds. Small hangouts that bring friends from different circles to one table.

## Run it

    npm install
    npm run seed     # optional demo account: demo@example.com
    npm run dev      # http://localhost:3100

Needs Node 24 or newer. Locally, sign-in codes appear on screen and checkout runs in demo mode.

## Check it

    npm test
    npm run typecheck

## Put it online

`npm run build`, then `npm start` with `APP_URL` set to your https address. Data lives in one SQLite file (`DATABASE_PATH`), so use a host with a persistent disk and run a single instance. Back that file up. Fill in `.env` from `.env.example`: sign-in methods and payments stay off in production until their keys are there.

## Where things are

- `server/match.ts`: who gets seated together, and why. Pure functions.
- `server/events.ts`: hangouts, invites, RSVP, chat, feedback, rituals, and what guests may see.
- `server/app.ts`: account, circles and contacts. `server/auth.ts`: sign-in. `server/billing.ts`: Stripe.
- `server/shared.ts`: plans, vibes, tags, templates and place ideas. Edit copy here.
- `web/src/screens`: one file per screen. `web/src/styles.css`: the whole look.

## Hosted demo

`render.yaml` sets up a free Render service: https://render.com/deploy?repo=https://github.com/vanina-iv/squarecirles

Choose a private six-digit `DEMO_CODE` when asked. Sign in as demo@example.com with that code for sample data, or use any other email for a fresh account. No emails are sent and checkout is free. On the free plan the service sleeps when idle and its data resets to the samples on every restart.

Anyone with the code can open any account, so use made-up details only. Remove `DEMO_CODE` before a real launch.
