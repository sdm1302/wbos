# WBOS onboarding portal

The ASP.NET Core application serves the account UI and JSON routes from one HTTPS origin. Publish with `dotnet publish backend/Wbos.Api -c Release -o publish`. CI packages the app, IIS web.config and initial PostgreSQL schema. Apply the generated SQL once to an empty application database using an administrative connection. Review schema changes separately for an existing database. The application does not create or drop production tables.

Configure ConnectionStrings__Wbos, Portal__Origin (public HTTPS origin), Mail__Host, Mail__Port, Mail__From, Mail__User and Mail__Password privately. The SMTP server must support STARTTLS. Persist and protect ASP.NET Core Data Protection keys for the IIS application identity across restarts and upgrades. Set Meta__AppId, Meta__ConfigId, Meta__Secret and Meta__Version for the approved Embedded Signup app. Register the HTTPS origin with Meta. Confirm real email delivery, signup, recovery and number registration with a business test account before rollout.

The local HTML preview uses sample data when opened from disk. The IIS homepage calls server endpoints. Opening a workspace requires a confirmed identity, a business membership and a successful live number ownership/status check. Google sign-in is available only in the original Next.js implementation at this stage.
