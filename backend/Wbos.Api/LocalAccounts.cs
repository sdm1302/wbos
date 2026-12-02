using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Net;

namespace Wbos.Api;

public sealed record LocalAccountInput(string? Email, string? Password, string? Name, string? Business, string? UserId, string? Code);

public static class LocalAccounts
{
    // The pickup directory is accessible only to the Windows operator. Never serve it over HTTP.
    private static async Task Deliver(Account account, string code, bool reset)
    {
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WBOS", "Test mail");
        Directory.CreateDirectory(folder);
        var purpose = reset ? "reset" : "confirm";
        var url = $"http://127.0.0.1:8764/auth/local-link?purpose={purpose}&id={Uri.EscapeDataString(account.Id)}&code={Uri.EscapeDataString(code)}";
        var path = Path.Combine(folder,$"{DateTime.UtcNow:yyyyMMdd-HHmmssfff}-{purpose}-{Guid.NewGuid():N}.txt");
        await File.WriteAllTextAsync(path,$"WBOS local test mail\nTo: {account.Email}\n\nOpen this link on this computer:\n{url}\n");
    }

    public static void MapLocalAccounts(this WebApplication app)
    {
        var group = app.MapGroup("/local-accounts").RequireRateLimiting("local-accounts");
        group.AddEndpointFilter(async (context,next) =>
        {
            var http = context.HttpContext;
            var remote = http.Connection.RemoteIpAddress;
            if (remote is null || !IPAddress.IsLoopback(remote) || http.Request.Host.Host != "127.0.0.1" ||
                http.Request.Headers.Origin.ToString() != $"http://{http.Request.Host}") return Results.StatusCode(403);
            http.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });

        group.MapPost("/register", async (LocalAccountInput input, AccountRegistration registration, UserManager<Account> users) =>
        {
            if(input.Email is null || input.Password is null || input.Name is null || input.Business is null) return Results.BadRequest();
            IdentityResult result;
            try { result = await registration.RegisterAsync(input.Name,input.Business,input.Email,input.Password); }
            catch(DbUpdateException ex) when (ex.InnerException is PostgresException {SqlState:"23505"}) { return Results.BadRequest(); }
            if (!result.Succeeded && !result.Errors.All(e => e.Code is "DuplicateUserName" or "DuplicateEmail")) return Results.BadRequest();
            var account = await users.FindByEmailAsync(input.Email.Trim());
            if (account is not null && !account.EmailConfirmed && (result.Succeeded || await users.CheckPasswordAsync(account,input.Password)))
                await Deliver(account,await users.GenerateEmailConfirmationTokenAsync(account),false);
            return Results.Ok();
        });
        group.MapPost("/confirm",async (LocalAccountInput input, UserManager<Account> users) =>
        {
            var user = input.UserId is null ? null : await users.FindByIdAsync(input.UserId);
            if(user is null || input.Code is null) return Results.BadRequest();
            return (await users.ConfirmEmailAsync(user,input.Code)).Succeeded ? Results.Ok() : Results.BadRequest();
        });
        group.MapPost("/forgot",async (LocalAccountInput input, UserManager<Account> users) =>
        {
            var user = input.Email is null ? null : await users.FindByEmailAsync(input.Email);
            if(user?.EmailConfirmed == true) await Deliver(user,await users.GeneratePasswordResetTokenAsync(user),true);
            return Results.Ok();
        });
        group.MapPost("/reset",async (LocalAccountInput input, UserManager<Account> users) =>
        {
            var user = input.UserId is null ? null : await users.FindByIdAsync(input.UserId);
            if(user is null || input.Password?.Length is not (>=12 and <=128) || input.Code is null) return Results.BadRequest();
            return (await users.ResetPasswordAsync(user,input.Code,input.Password)).Succeeded ? Results.Ok() : Results.BadRequest();
        });
        group.MapPost("/login",async (LocalAccountInput input, SignInManager<Account> signIn) =>
        {
            if(input.Email is null || input.Password?.Length is not (>0 and <=128)) return Results.Unauthorized();
            var result = await signIn.PasswordSignInAsync(input.Email.Trim(),input.Password,false,true);
            return result.Succeeded ? Results.Ok() : Results.Unauthorized();
        });
        group.MapGet("/me",async (HttpContext ctx, SignInManager<Account> signIn, WbosDbContext db) =>
        {
            var user = await signIn.ValidateSecurityStampAsync(ctx.User);
            if(user?.EmailConfirmed != true) return Results.Unauthorized();
            var member = await db.BusinessMembers.AsNoTracking().SingleOrDefaultAsync(m=>m.UserId==user.Id);
            return member is null ? Results.Unauthorized() : Results.Ok(new {id=user.Id,businessId=member.BusinessId,role=member.Role});
        });
        group.MapPost("/logout",async (SignInManager<Account> signIn) => { await signIn.SignOutAsync(); return Results.NoContent(); });
    }
}
