using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Wbos.Api;

var builder = WebApplication.CreateBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("Wbos");

if (args.Contains("--check-database", StringComparer.Ordinal))
{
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
            throw new InvalidOperationException("Unexpected result.");
        Console.WriteLine("Database connection successful.");
        return 0;
    }
    catch
    {
        Console.Error.WriteLine("Database connection failed. Check the private configuration.");
        return 1;
    }
}

if (!string.IsNullOrWhiteSpace(connectionString))
    builder.Services.AddDbContext<WbosDbContext>(options => options.UseNpgsql(connectionString));
else
    builder.Services.AddDbContext<WbosDbContext>();

builder.Services.AddIdentityCore<Account>(options =>
{
    options.SignIn.RequireConfirmedEmail = true;
    options.User.RequireUniqueEmail = true;
    options.Password.RequiredLength = 12;
    options.Lockout.AllowedForNewUsers = true;
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
})
.AddEntityFrameworkStores<WbosDbContext>()
.AddDefaultTokenProviders();

var app = builder.Build();

// Disposable database check only; never creates schemas on a live application database.
if (args.Contains("--check-identity-store", StringComparer.Ordinal))
{
    if (!app.Environment.IsDevelopment() ||
        builder.Configuration["WBOS_DISPOSABLE_DATABASE"] != "true" ||
        string.IsNullOrWhiteSpace(connectionString))
    {
        Console.Error.WriteLine("Identity test requires a disposable Development database.");
        return 1;
    }
    try
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<WbosDbContext>();
        if (!await db.Database.EnsureCreatedAsync())
            throw new InvalidOperationException("Database must be empty.");
        var users = scope.ServiceProvider.GetRequiredService<UserManager<Account>>();
        var account = new Account { UserName = "test@example.invalid", Email = "test@example.invalid", FullName = "Test" };
        var created = await users.CreateAsync(account, "TestPassphrase!2026");
        if (!created.Succeeded || account.EmailConfirmed || account.PasswordHash is null ||
            account.PasswordHash.Contains("TestPassphrase!2026", StringComparison.Ordinal) ||
            !await users.CheckPasswordAsync(account, "TestPassphrase!2026") ||
            await users.CheckPasswordAsync(account, "incorrect"))
            throw new InvalidOperationException("Identity verification failed.");
        var business = new Business { Name = "Test business", OwnerId = account.Id };
        db.Businesses.Add(business);
        db.BusinessMembers.Add(new BusinessMember { Business = business, UserId = account.Id, Role = "owner" });
        await db.SaveChangesAsync();
        if (!await db.BusinessMembers.AnyAsync(x => x.UserId == account.Id && x.BusinessId == business.Id))
            throw new InvalidOperationException("Business membership verification failed.");
        Console.WriteLine("Identity and business storage checks passed.");
        return 0;
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine($"Identity storage check failed: {exception.GetType().Name}: {exception.Message}");
        return 1;
    }
}

app.MapGet("/health/live", () => Results.Ok(new { status = "alive" }));
// Login, signup and workspace routes remain closed until the email and Meta flows are complete.
await app.RunAsync();
return 0;
