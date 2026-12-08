# ClearFlow

ClearFlow keeps project communications, actions, decisions, and risks in a shared project workspace.

## Create or join a project

Create an account, then sign in with your email and password. On the dashboard, choose **Create project** or **Join project**.

| Capability | Project admin | Project member |
| --- | --- | --- |
| Read project communications and analysis | Yes | Yes |
| Post team updates and record external communications | Yes | Yes |
| Update action and decision status | Yes | Yes |
| Create and revoke project codes, remove members | Yes | |
| Run live analysis and delete project records | Yes | |

The project creator is its admin. An account can administer its own projects and join other projects as a member. To invite someone, open **Manage access** in the project and select **Create code**. Share the code privately with the intended recipient. Each code grants member access to one signed-in account and expires after one use or 24 hours. The recipient enters it under **Join project**.

Team updates show the authenticated author's name. You can also capture communications from clients, contractors, and other sources. These records include the original sender and the account that posted them. The shared workspace refreshes about every 15 seconds while visible and when the browser regains focus.

## Run locally

Use Node.js 22.12 or newer. Run `npm ci` from the repository root to install dependencies for the frontend and backend workspace.

- For a disposable local workspace, run `npm run sample-login`. Open the link it prints and use the generated email and password, or create another account to test joining a project. The command can reuse a standard Windows MongoDB installation and otherwise downloads a test binary. Press Ctrl+C to stop it.
- To use your development database, keep an existing `backend/.env` or copy `backend/.env.example` to `backend/.env`. Set `MONGODB_URI` to a development replica set and add `GEMINI_API_KEY` to enable live analysis. Run `npm run dev` from the root and `npm --prefix backend run dev` in a second terminal. Open `http://localhost:5173`.

Run `npm run lint`, `npm run build`, and `npm --prefix backend test`. The integration test uses disposable MongoDB and a substitute for Gemini. It accepts a preinstalled MongoDB binary through `MONGOMS_SYSTEM_BINARY`.

## Deploy a Vercel preview

Use the repository root and the **Vite** preset. Keep Vercel's install command set to the repository default so it installs both packages. Vercel serves the Vite build and runs the Express API under `/api` through a Node.js function.

In **Settings → Environment Variables**, configure `MONGODB_URI` for a preview MongoDB replica set reachable from Vercel. Set `CLIENT_URL` to the exact HTTPS preview origin when using an alias that differs from Vercel's generated domains. Use a separate `GEMINI_API_KEY` if the preview needs live analysis. Keep those keys in the server environment.

After redeploying, check that `/api/health` returns JSON with HTTP 200 and `/api/auth/session` returns JSON with HTTP 401 in a signed-out browser. Then test sign-in and joining a project on the preview.

## Before launch

- Connect the custom domain and TLS. Set the exact HTTPS `CLIENT_URL` and use a production runtime. For a standalone Node.js deployment, ship the built `dist` alongside the backend so Express can serve the frontend and API on the same origin.
- Configure production MongoDB and Gemini credentials through the hosting service. Set `TRUSTED_PROXY_CIDRS` for the proxies that sanitize forwarded headers. Configure shared ingress rate limits when using multiple instances. The built-in limits are local to each process.
- Add a verified-email and account recovery flow before opening sign-up to the public. Registration currently treats the email as a sign-in identifier. Project codes confer access independently of email and should be sent only to intended collaborators. Review volume and pagination under expected project sizes.
- Existing accounts with a password can sign in using that password. Projects retain their assigned admin. Review any legacy projects with missing or null owners and any old account invitations that were never completed before opening access.
- Set the privacy contact and review the legal pages and provider data handling. Verify the favicon, domain, project joins, access removal, and live analysis before announcing launch.
