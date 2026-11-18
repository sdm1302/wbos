<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## WBOS project

- Canonical repository: `sdm1302/wbos`. Update this repository rather than creating replacements or using an embedded launcher as the source.
- The Next.js app lives at the repository root. Read `README.md`, `CONTRIBUTING.md` and `docs/HOSTING.md` before changing authentication or deployment behaviour.
- Use `main` for the reviewed production source and focused feature branches/pull requests for later changes. Vercel hosting is a separate integration; never claim deployment without a successful deployment result.
- Preserve the compulsory WhatsApp step. Backend checks must verify identity, membership and the connection before workspace access.
- Never commit credentials, actual `.env` files, customer data, dependencies, runtime caches or generated ZIP/PowerShell bundles.
- Typecheck, security tests and production build are the available checks. Live service integration tests require configured accounts; document their status honestly.
