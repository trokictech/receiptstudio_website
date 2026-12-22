# Receipt Studio website

This private deployment repository contains the browser build for **receiptstudio.trokic.tech**. Serve only the `public` directory at the root of an HTTPS site. The public key identifies the dedicated Supabase project. Authentication, access control, PDF issuance and mail delivery run through Supabase.

Rebuild from [receiptstudio](https://github.com/trokictech/receiptstudio) using `node scripts/build-cloud.cjs ../receiptstudio_website/public`. Review and commit the generated files here. Deploy migrations and the Edge Function from the source repository.

Use the `main` branch, no build command and the `public` output directory. Add the custom hostname to the hosting service before pointing DNS to its assigned target. Leave the main domain and mail records unchanged. Check the certificate, Auth redirect and organization permissions before live use.

Keep donor files, receipts, signatures, credentials, databases and server code out of this repository.
