# VELORA

VELORA is a digital publishing platform built with React, TypeScript, Express, PostgreSQL, and Supabase Auth/Storage. Its Vercel deployment serves the Vite frontend and runs the API as serverless functions. Book files are uploaded directly to a private Supabase Storage bucket, so large manuscripts do not pass through Vercel function request limits.

## Features

- Google OAuth sign-in and account creation through Supabase Auth, followed by unique username setup.
- Author profiles, drafts, book editing and deletion, publishing status, and admin moderation.
- PDF and EPUB discovery and reading, genre/search filters, and featured books.
- Private file storage with server-checked ownership and short-lived signed read/download URLs.

## Supabase setup

Create a Supabase project, then configure the following:

1. In **Project Settings → API**, copy the project URL and publishable (or legacy anon) key.
2. In **Project Settings → Database**, copy the transaction-pooler connection string and replace its password. Use that as `DATABASE_URL`.
3. In **Project Settings → API**, copy the `service_role` secret key for the server-only `SUPABASE_SERVICE_ROLE_KEY`. Never use it in a `VITE_` variable, the browser, source control, or chat.
4. In **Authentication → Providers → Google**, enable Google and add the OAuth client ID and secret from your Google Cloud OAuth client. Add the Supabase callback URL shown on that provider page to the authorized redirect URIs in Google Cloud.
5. In **Authentication → URL Configuration**, add `http://localhost:5173/auth/callback` and `https://YOUR-VERCEL-DOMAIN/auth/callback` to the allowed redirect URLs.
6. Supabase Storage must be enabled. On API startup, VELORA creates the private `velora-books` bucket and owner-scoped upload/delete policies, as well as its database tables and default genres.

The database pooler connection string uses a password; keep it private. Do not send database credentials or the `service_role` key in chat.

## Environment variables

Copy `.env.example` to `.env` for local development. Set:

- `DATABASE_URL`: Supabase transaction-pooler connection string.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY`: server-side Auth verification. The anon/publishable key is public.
- `SUPABASE_SERVICE_ROLE_KEY`: server-only Storage operations; never expose it to Vite.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: browser Auth and user-owned Storage uploads.
- `ADMIN_EMAILS`: comma-separated email addresses granted administrator access.
- `MAX_BOOK_SIZE_MB` and `MAX_COVER_SIZE_MB`: upload limits.

Set all of these in Vercel **Project Settings → Environment Variables** for Production (and Preview if needed). `NODE_ENV` is set by Vercel. Do not upload `.env`; `.vercelignore` excludes environment files and `.gitignore`.

## Run locally

Use Node.js 20+ and npm. Set the Supabase variables above in `.env`, then run:

```sh
npm ci
npm run dev
```

Open <http://localhost:5173>. Local development uses the Supabase project configured in `.env`; no local PostgreSQL or SMTP server is required. Google sign-in requires the Google provider and local callback URL to be configured in Supabase.

After Google sign-in, new authors choose a unique username (3–24 letters, numbers, or underscores) before continuing. Usernames can be changed later from the author profile settings.

## Deploy to Vercel

From the project directory, sign in with the Vercel CLI and deploy:

```sh
npx vercel login
npx vercel
npx vercel --prod
```

The Vercel configuration builds the frontend and bundles the API as a serverless function. Configure all required environment variables in the Vercel project before the production deployment, then add the resulting Vercel domain to Supabase's Site URL and allowed redirect URLs. The `.vercelignore` excludes `.gitignore`, `.env` files, local uploads, generated builds, and dependencies from the uploaded source.

## Security and operations

- The service-role key and database password are server-only secrets. The frontend receives only the publishable key.
- Authenticated API requests validate their Supabase access token; database access is performed by the server, not directly by the browser.
- Manuscripts and covers are stored in a private bucket. Authors can upload/delete only within their own Storage folder; the API issues time-limited URLs only after checking book visibility and ownership.
- Configure `ADMIN_EMAILS` before creating the administrator account. Admin role assignment is performed by the server.
- Configure Supabase Auth email rate limits and production email delivery before public launch.
- Back up the Supabase database and Storage bucket according to your Supabase plan.
