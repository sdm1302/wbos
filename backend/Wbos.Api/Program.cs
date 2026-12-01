var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

// Liveness only: this endpoint does not indicate that a database or Meta is configured.
app.MapGet("/health/live", () => Results.Ok(new { status = "alive" }));

app.Run();
