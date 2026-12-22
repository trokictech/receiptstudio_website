# Receipt Studio website

This repository contains the browser build for [Receipt Studio](https://receiptstudio.trokic.tech/). GitHub Pages serves the static files in `docs` on the `main` branch. The app uses Supabase for authentication, access control, official PDF issuance and mail delivery.

## Publishing

Publish from `main` and `/docs`. Keep `.nojekyll` and `CNAME` in that directory. The sign-in form runs only on the designated HTTPS origin. The key in the browser configuration is a Supabase publishable key.

Keep donor files, receipts, signatures, credentials, databases and server code out of this repository.
