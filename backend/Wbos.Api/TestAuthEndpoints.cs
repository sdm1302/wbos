using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Wbos.Api;

public sealed record TestRegistration(string? Name, string? Business, string? Email, string? Password);
public sealed record TestLogin(string? Email, string? Password);

public static class TestAuthEndpoints
{
    public static void MapTestAuth(this WebApplication app)
    {
        app.MapPost("/test-auth/register", async (TestRegistration input, HttpContext ctx, AccountRegistration registration) =>
        {
            if (!IsSameOrigin(ctx)) return Results.StatusCode(403);
            if (input.Name is null || input.Business is null || input.Email is null || input.Password is null)
                return Results.BadRequest(new { error = "Invalid input." });
            var result = await registration.RegisterAsync(input.Name, input.Business, input.Email, input.Password);
            return result.Succeeded ? Results.Ok(new { status = "confirmation_required" }) : Results.BadRequest(new { error = "Unable to register." });
        }).RequireRateLimiting("test-auth");

        app.MapPost("/test-auth/login", async (TestLogin input, HttpContext ctx, SignInManager<Account> signIn) =>
        {
            if (!IsSameOrigin(ctx)) return Results.StatusCode(403);
            if (input.Email is null || input.Password is null || input.Email.Length > 254 || input.Password.Length > 128)
                return Results.BadRequest(new { error = "Invalid input." });
            var result = await signIn.PasswordSignInAsync(input.Email.Trim(), input.Password, false, lockoutOnFailure: true);
            return result.Succeeded ? Results.Ok(new { status = "signed_in", next = "/connect-whatsapp" }) :
                Results.Unauthorized();
        }).RequireRateLimiting("test-auth");

        app.MapGet("/test-auth/workspace", async (HttpContext ctx, UserManager<Account> users, WbosDbContext db, WorkspaceAccess access) =>
        {
            if (ctx.User.Identity?.IsAuthenticated != true) return Results.Unauthorized();
            var account = await users.GetUserAsync(ctx.User);
            if (account is null || !account.EmailConfirmed) return Results.Unauthorized();
            var membership = await db.BusinessMembers.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == account.Id);
            if (membership is null || !await access.CanOpenWorkspaceAsync(account.Id, membership.BusinessId))
                return Results.StatusCode(403);
            return Results.Ok(new { status = "ready" });
        });

        app.MapPost("/test-auth/logout", async (HttpContext ctx, SignInManager<Account> signIn) =>
        {
            if (!IsSameOrigin(ctx)) return Results.StatusCode(403);
            await signIn.SignOutAsync();
            return Results.NoContent();
        });
    }

    private static bool IsSameOrigin(HttpContext ctx) =>
        string.Equals(ctx.Request.Headers.Origin.ToString(),
            $"{ctx.Request.Scheme}://{ctx.Request.Host}", StringComparison.OrdinalIgnoreCase);
}
