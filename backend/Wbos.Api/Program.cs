using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// An explicit operator command, never an unauthenticated HTTP endpoint.
if (args.Contains("--check-database", StringComparer.Ordinal))
{
    var connectionString = builder.Configuration.GetConnectionString("Wbos");
    if (string.IsNullOrWhiteSpace(connectionString))
    {
        Console.Error.WriteLine("Database connection is not configured.");
        return 1;
    }

    try
    {
        await using var dataSource = NpgsqlDataSource.Create(connectionString);
        await using var command = dataSource.CreateCommand("SELECT 1");
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var result = await command.ExecuteScalarAsync(timeout.Token);
        if (result is not int value || value != 1)
            throw new InvalidOperationException("Database check returned an unexpected result.");
        Console.WriteLine("Database connection successful.");
        return 0;
    }
    catch
    {
        // Connection errors can contain sensitive details; don't echo them.
        Console.Error.WriteLine("Database connection failed. Check the private configuration.");
        return 1;
    }
}

var app = builder.Build();
app.MapGet("/health/live", () => Results.Ok(new { status = "alive" }));
await app.RunAsync();
return 0;
