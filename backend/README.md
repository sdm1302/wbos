# WBOS .NET backend — draft

This is an unfinished .NET 11 and PostgreSQL backend. It is not ready for customers or deployment.
The existing Next.js preview is unchanged.

The account model uses ASP.NET Identity, confirmed-email sign-in policy, hashed passwords,
lockout, and a PostgreSQL business/member/connection model. Login, registration and workspace
routes are deliberately not exposed yet. The WhatsApp connection is not verified or usable.
The standalone database schema and migration verification are under postgres/.

GitHub Actions creates a disposable PostgreSQL 19 database and runs --check-identity-store.
That command requires the Development environment and WBOS_DISPOSABLE_DATABASE=true,
uses EnsureCreated, and must never target any persistent database. It tests account hashing,
password verification, and business membership storage. It is not a substitute for migration,
tenant-isolation, authentication, email, WhatsApp, or IIS integration tests.

--check-database is an operator-only connectivity check that reads ConnectionStrings__Wbos
from private configuration. Never commit connection strings or expose PostgreSQL publicly.

Account registration is implemented as a transactional service and tested only in CI; no signup API is exposed. Workspace access always denies until real Meta validation is implemented. Do not deploy.

Development-only test endpoints connect account registration, confirmed-email login, logout and the deny-by-default workspace gate. They require both WBOS_DISPOSABLE_DATABASE=true and WBOS_ENABLE_TEST_AUTH=true with ASPNETCORE_ENVIRONMENT=Development. Production has no signup/login routes. CI alone marks a disposable test account confirmed to exercise authentication; no verification shortcut is available over HTTP. SMTP, actual email links, production session security, database migrations, UI integration and Meta verification remain incomplete.


## Local PostgreSQL 19 on Windows

Run `backend/postgres/LocalDatabase.ps1 -Action Setup` against the dedicated local
`wbos` database with the administrator password available through pgpass.conf.
This creates the account and CRM tables and a restricted application login.
Its generated password is protected with Windows DPAPI under the current Windows
account. Rerunning setup verifies migration hashes and skips applied migrations.
`-Action Check` checks the application login. `-Action RunApi` supplies the private
connection string to the .NET process. The database is local to this computer.

Use `node backend/postgres/migrate.mjs` to apply reviewed SQL changes as the database
owner. The runner uses psql, a transaction and an advisory lock. CI applies the
schema twice to a fresh database and runs the rollback-only test in
`backend/postgres/verify.sql`. The initial identity tables come from WbosDbContext.
The CRM migrations derive from the repository’s business-workspace branch.

A trusted request handler must authenticate the user, resolve business membership
and verify the WhatsApp connection before opening a workspace. Run all CRM queries
for that request in one transaction and parameterise both transaction-local settings
`wbos.user_id` and `wbos.business_id`. The database checks membership and applies
row-level policies to CRM tables. The sample workspace uses browser storage.

Local manual account testing uses the restricted API login and the existing Next.js
email forms. Start LocalDatabase.ps1 -Action RunApi, then start the built Next.js
app on 127.0.0.1:8764 with WBOS_LOCAL_ACCOUNTS=true. Open /signup. Confirmation
and recovery links go into the current user's %LOCALAPPDATA%/WBOS/Test mail folder.
These operator-only test messages do not verify ownership of a real external mailbox.
The API enables this local flow only in Development with the explicit flag.
Real customer email delivery and Meta onboarding require service integration.
