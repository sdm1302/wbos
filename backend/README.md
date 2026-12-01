# WBOS .NET backend — initial foundation

This is an early foundation targeting .NET 11. It is not ready for customer use.
The existing Next.js application remains the source for the hosted preview.

## Run locally

Install the .NET 11 SDK and run:

```powershell
dotnet run --project backend/Wbos.Api
```

Open the HTTP address shown in the terminal and append `/health/live`.
This endpoint only confirms the process is running; it does not check PostgreSQL.

## Still to build

- PostgreSQL schema and a restricted application database account.
- Real sign-in, email verification, password recovery and session management.
- Tenant isolation and server-enforced mandatory WhatsApp onboarding.
- Meta Embedded Signup, server-side verification and encrypted credentials.
- Frontend integration, IIS configuration and end-to-end tests.

Never expose this foundation as a finished WBOS service. Do not commit secrets.
