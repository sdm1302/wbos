using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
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

builder.Services.AddDataProtection();
builder.Services.AddHttpContextAccessor();
builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies();
builder.Services.Configure<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme, options =>
{
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(1);
    options.SlidingExpiration = false;
});
builder.AddGoogleLogin();
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddFixedWindowLimiter("test-auth", limit =>
    {
        limit.PermitLimit = 30;
        limit.Window = TimeSpan.FromMinutes(1);
        limit.QueueLimit = 0;
    });
});
builder.Services.AddHttpClient("meta", client => { client.Timeout = TimeSpan.FromSeconds(20); })
    .RemoveAllLoggers();
builder.Services.AddScoped<MetaConnection>();
builder.Services.AddScoped<AccountRegistration>();
builder.Services.AddScoped<WorkspaceAccess>();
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
.AddSignInManager()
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
        var registration = scope.ServiceProvider.GetRequiredService<AccountRegistration>();
        var access = scope.ServiceProvider.GetRequiredService<WorkspaceAccess>();
        var first = await registration.RegisterAsync("Test One", "Business One", "one@example.invalid", "TestPassphrase!2026");
        var second = await registration.RegisterAsync("Test Two", "Business Two", "two@example.invalid", "TestPassphrase!2026");
        if (!first.Succeeded || !second.Succeeded)
            throw new InvalidOperationException("Registration failed.");
        var account = await users.FindByEmailAsync("one@example.invalid") ?? throw new InvalidOperationException("Account missing.");
        if (account.EmailConfirmed || account.PasswordHash is null ||
            account.PasswordHash.Contains("TestPassphrase!2026", StringComparison.Ordinal) ||
            !await users.CheckPasswordAsync(account, "TestPassphrase!2026") ||
            await users.CheckPasswordAsync(account, "incorrect"))
            throw new InvalidOperationException("Identity verification failed.");
        var firstId = await db.BusinessMembers.Where(x => x.UserId == account.Id).Select(x => x.BusinessId).SingleAsync();
        var other = await users.FindByEmailAsync("two@example.invalid") ?? throw new InvalidOperationException("Second account missing.");
        var secondId = await db.BusinessMembers.Where(x => x.UserId == other.Id).Select(x => x.BusinessId).SingleAsync();
        if (firstId == secondId || await access.IsMemberAsync(account.Id, secondId) ||
            !await access.IsMemberAsync(account.Id, firstId) ||
            await access.CanOpenWorkspaceAsync(account.Id, firstId))
            throw new InvalidOperationException("Workspace isolation verification failed.");
        var duplicate = await registration.RegisterAsync("Duplicate", "Duplicate", "one@example.invalid", "TestPassphrase!2026");
        if (duplicate.Succeeded || await db.Businesses.CountAsync() != 2)
            throw new InvalidOperationException("Duplicate registration verification failed.");
        Console.WriteLine("Identity and business storage checks passed.");
        return 0;
    }
    catch
    {
        Console.Error.WriteLine("Identity storage check failed.");
        return 1;
    }
}

if (args.Contains("--initial-schema"))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<WbosDbContext>();
    Console.Write(db.Database.GenerateCreateScript());
    return 0;
}

app.Use(async (context, next) => {
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers.CacheControl = "no-store";
    await next();
});
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapGet("/health/live", () => Results.Ok(new { status = "alive" }));

// Test routes require two explicit development flags and are never mapped in production.
if (app.Environment.IsDevelopment() &&
    app.Configuration["WBOS_DISPOSABLE_DATABASE"] == "true" &&
    app.Configuration["WBOS_ENABLE_TEST_AUTH"] == "true")
{
    app.MapTestAuth();
}
app.MapPortal();
app.MapGoogleLogin();
app.MapMetaWebhook();
await app.RunAsync();
return 0;
