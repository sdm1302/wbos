# WBOS .NET backend — draft

This is an unfinished .NET 11 and PostgreSQL backend. It is not ready for customers or deployment.
The existing Next.js preview is unchanged.

The account model uses ASP.NET Identity, confirmed-email sign-in policy, hashed passwords,
lockout, and a PostgreSQL business/member/connection model. Login, registration and workspace
routes are deliberately not exposed yet. The WhatsApp connection is not verified or usable.
No schema migration has been prepared for production.

GitHub Actions creates a disposable PostgreSQL 19 database and runs --check-identity-store.
That command requires the Development environment and WBOS_DISPOSABLE_DATABASE=true,
uses EnsureCreated, and must never target any persistent database. It tests account hashing,
password verification, and business membership storage. It is not a substitute for migration,
tenant-isolation, authentication, email, WhatsApp, or IIS integration tests.

--check-database is an operator-only connectivity check that reads ConnectionStrings__Wbos
from private configuration. Never commit connection strings or expose PostgreSQL publicly.

Account registration is implemented as a transactional service and tested only in CI; no signup API is exposed. Workspace access always denies until real Meta validation is implemented. Do not deploy.

Development-only test endpoints connect account registration, confirmed-email login, logout and the deny-by-default workspace gate. They require both WBOS_DISPOSABLE_DATABASE=true and WBOS_ENABLE_TEST_AUTH=true with ASPNETCORE_ENVIRONMENT=Development. Production has no signup/login routes. CI alone marks a disposable test account confirmed to exercise authentication; no verification shortcut is available over HTTP. SMTP, actual email links, production session security, database migrations, UI integration and Meta verification remain incomplete.
