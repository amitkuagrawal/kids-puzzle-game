# Deploying the backend publicly

Friend groups and the shared leaderboard only work across phones when the
FastAPI backend runs at a public HTTPS address. This guide uses:

- **Render** to run the API (free to start, $7/month Starter when you need it always on)
- **MongoDB Atlas M0** for the database (free, 512 MB)

Prices checked December 2026: https://render.com/pricing and https://www.mongodb.com/pricing

## What you need to do (accounts and payment)

1. **MongoDB Atlas** (https://www.mongodb.com/cloud/atlas/register)
   - Create a free account and a free **M0** cluster. Pick the same region as Render (Frankfurt by default).
   - Database Access: add a database user with a long password. Give it "Read and write to any database".
   - Network Access: add `0.0.0.0/0`. Render's free and Starter plans have no fixed outbound IP,
     so Atlas has to accept any address; the user password is what protects the data.
   - Connect > Drivers: copy the `mongodb+srv://...` connection string and put the password in it.
2. **Render** (https://dashboard.render.com, sign in with GitHub)
   - Allow Render to read `amitkuagrawal/kids-puzzle-game`.
   - New > Blueprint, pick the repo. Render reads `render.yaml` at the repo root.
   - When asked, paste the Atlas string into `MONGO_URL`. `ADMIN_API_KEY` is generated for you.
   - Free plan needs no card. Before the closed test, switch the service to **Starter** ($7/month, card needed)
     so it does not sleep after 15 minutes idle (a sleeping service takes about a minute to wake,
     which a child will see as a frozen leaderboard).
3. **Puzzle content loads itself.** On startup the server adds any bundled pack from
   `backend/content/` that the database doesn't have yet. To refresh packs that already exist,
   run `load_content.py` from your computer:
   ```bash
   cd backend
   pip install -r requirements.txt
   MONGO_URL='mongodb+srv://...' DB_NAME=kids_puzzle python load_content.py
   ```
   Set `SEED_CONTENT_ON_STARTUP=0` to turn the startup load off.
4. **Point the app at it.** Your address looks like `https://kids-puzzle-backend.onrender.com`.
   - Local dev: `frontend/.env` with `EXPO_PUBLIC_BACKEND_URL=https://kids-puzzle-backend.onrender.com`
   - Store builds: set the same value in `frontend/eas.json` for the `preview` and `production` profiles.
5. **Check it:** open `https://<your-address>/api/health`. It should say `{"status":"ok"}`.

## Admin dashboard

`https://<your-address>/api/admin-dashboard` asks for the admin key once and keeps it in that browser.
Find the key in Render > your service > Environment > `ADMIN_API_KEY`. Do not put it in the app.

These routes need the `X-Admin-Key` header: create/delete category, upload/bulk upload/delete puzzle,
and analytics metrics. If `ADMIN_API_KEY` is not set, they answer 503 rather than being open.

## Environment variables

| Name | Purpose |
|---|---|
| `MONGO_URL` | Atlas connection string (secret) |
| `DB_NAME` | Database name, `kids_puzzle` |
| `ADMIN_API_KEY` | Admin key for the dashboard and admin routes (secret) |
| `SEED_CONTENT_ON_STARTUP` | `1` (default) loads missing content packs at startup, `0` skips it |
| `CORS_ORIGINS` | Browser origins allowed, comma-separated. `*` is fine; the phone app ignores CORS. |

## Other hosts

Nothing here is Render-specific: any host that runs
`uvicorn server:app --host 0.0.0.0 --port $PORT` from `backend/` works (Railway, Fly.io, Google Cloud Run).
