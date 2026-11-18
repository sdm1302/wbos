# Hosting WBOS on Vercel

The GitHub repository holds the code. Vercel hosts the Next.js application. Supabase stores user and business data once configured. GitHub Pages is not the deployment target because WBOS uses server actions and server-side authentication.

## Current deployment

- Vercel scope: `S` (`s-37b0`)
- Project: `wbos`
- Dashboard: https://vercel.com/s-37b0/wbos
- Stable production origin: https://wbos-xi.vercel.app
- Git source: `sdm1302/wbos`, production branch `main`
- Framework: Next.js, repository root `./`, Node.js 22, `npm ci` and `npm run build`
- Stage: hosted design preview; no Supabase, Google or Meta credentials provisioned

The first production deployment of `f302137b40e3e0c32181febb2d949555a4c4f3dd` completed successfully. Anonymous HTTP checks returned 200 for `/login` and `/preview/connect`, while `/workspace` redirected to `/login`. Vercel's GitHub app is restricted to this repository. The stable production URL is the link to share; per-deployment URLs are for inspecting individual builds.

## Deployment setup and service configuration

1. Sign in to Vercel under the intended business/team account and import this GitHub repository.
2. Keep the project root at the repository root, where `package.json` lives. Select the Next.js framework and Node.js 22 runtime. `vercel.json` supplies install/build commands.
3. Use the `main` branch as the production branch.
4. For a design-only review, leave the authentication credentials unset. Deploy and open `/login`, `/signup` and `/preview/connect` on the generated HTTPS domain. No real login is enabled in that mode.
5. To enable accounts, apply the Supabase migration and set the environment variables described in `README.md` in Vercel. Use the final HTTPS site origin as `APP_URL`, and update Supabase and Google redirect settings accordingly. Redeploy after changing environment variables.
6. Configure the Meta app, domains, webhook and permissions before enabling real WhatsApp onboarding. Do not reuse production secrets in untrusted preview deployments.

Vercel account access, repository authorisation and initial deployment are complete. Supabase, Google and Meta provisioning remain separate from hosting. Set `APP_URL` to the stable production origin when enabling authentication, configure exact provider callbacks, and redeploy after changing environment variables.

## Future changes

Make changes on a feature branch and open a pull request. Vercel can build a preview for that branch. Merge a reviewed change into `main` to trigger a production update. The last successful production deployment continues serving while new code is built.

Keep the existing project and domain so links remain stable. A commit in GitHub is not proof of successful hosting: check the Vercel deployment result after each production change.

## Before real customers

Run the live authentication and Meta checks in `VERIFICATION.md`. Complete the business's privacy and terms documents, email delivery configuration and abuse controls. Hosting does not replace these steps.
