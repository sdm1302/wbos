# Updating WBOS

This repository is the source of truth for WBOS. Update the existing repository rather than creating a new repository or re-importing ZIP archives for each change.

1. Start a feature branch from the current `main` head, for example `feature/refine-signin` or `fix/google-callback`.
2. Read `AGENTS.md` and the relevant setup details in `README.md`.
3. Keep changes focused on the requested feature. Preserve mandatory WhatsApp onboarding and server-side authorisation.
4. Run `npm ci` when dependencies need installing, then `npm run typecheck`, `npm test` and `npm run build` for changes that affect behaviour or builds.
5. Open a pull request into `main`. Explain the user-visible change, checks performed and any untested integration requirements.
6. When Vercel is connected, review the branch preview before merging. Merging into the configured production branch triggers deployment.

Keep `.env.local`, connection secrets, generated launchers, dependency folders and runtime caches out of commits. Add only variable names and placeholders to `.env.example`. Production secrets belong in the hosting environment settings. Use the GitHub plugin to read and update this same repository in later ChatGPT conversations.

The `WBOS checks` workflow runs type checking, security tests and the production build for pushes to `main` and pull requests into `main`. No branch protection or required-check rule is implied by this document. Repository settings must be configured separately if enforcement is wanted.
