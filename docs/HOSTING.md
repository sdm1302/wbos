# Hosting WBOS on Vercel

The GitHub repository holds the code. Vercel hosts the Next.js application. Supabase stores user and business data once configured. GitHub Pages is not the deployment target because WBOS uses server actions and server-side authentication.

## First deployment

1. Sign in to Vercel under the intended business/team account and import this GitHub repository.
2. Keep the project root at the repository root, where `package.json` lives. Select the Next.js framework and Node.js 22 runtime. `vercel.json` supplies install/build commands.
3. Use the `main` branch as the production branch.
4. For a design-only review, leave the authentication credentials unset. Deploy and open `/login`, `/signup` and `/preview/connect` on the generated HTTPS domain. No real login is enabled in that mode.
5. To enable accounts, apply the Supabase migration and set the environment variables described in `README.md` in Vercel. Use the final HTTPS site origin as `APP_URL`, and update Supabase and Google redirect settings accordingly. Redeploy after changing environment variables.
6. Configure the Meta app, domains, webhook and permissions before enabling real WhatsApp onboarding. Do not reuse production secrets in untrusted preview deployments.

Vercel account access, GitHub-to-Vercel authorisation, hosting plan selection and a verified deployment URL are separate from creating this repository. The presence of this file does not mean that hosting has been connected or deployed.

## Future changes

Make changes on a feature branch and open a pull request. Vercel can build a preview for that branch. Merge a reviewed change into `main` to trigger a production update. The last successful production deployment continues serving while new code is built.

Keep the existing project and domain so links remain stable. A commit in GitHub is not proof of successful hosting: check the Vercel deployment result after each production change.

## Before real customers

Run the live authentication and Meta checks in `VERIFICATION.md`. Complete the business's privacy and terms documents, email delivery configuration and abuse controls. Hosting does not replace these steps.
