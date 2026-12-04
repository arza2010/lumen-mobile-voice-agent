# Lumen Mobile web app

Next.js 15 app. Started from LiveKit's [agent-starter-react](https://github.com/livekit-examples/agent-starter-react) (MIT, see LICENSE).

| Route | What it is | Phase |
|---|---|---|
| `/` | Caller screen (placeholder until LiveKit is configured) | 4 |
| `/dashboard` | Manager dashboard, public, reads Neon (cached 30 s) | 2 |
| `/api/token` | LiveKit token route from the starter | 4 |

## Run it

```bash
pnpm install
cp .env.example .env.local   # then fill in DATABASE_URL
pnpm dev
```

Open http://localhost:3000/dashboard.

## Notes

- Database access is server only (`lib/db.ts`). `DATABASE_URL` never reaches the browser.
- Rows marked `is_sample` show a "sample" tag. Add `?samples=hide` to the URL to hide them.
- The dashboard is public and holds mock data only. Anyone can approve or reject a pending request, which is the human step; the agent never applies a change.
- `lib/outages.json` is a copy of `agent/data/outages.json`; a test keeps them in sync.
- `vercel.json` pins the function region to fra1, next to the Neon database.
