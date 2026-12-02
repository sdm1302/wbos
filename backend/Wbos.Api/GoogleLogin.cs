using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Wbos.Api;

public static class GoogleLogin
{
    private static bool Enabled(IConfiguration cfg) => !string.IsNullOrWhiteSpace(cfg["Google:ClientId"]) && !string.IsNullOrWhiteSpace(cfg["Google:ClientSecret"]);
    public static void AddGoogleLogin(this WebApplicationBuilder builder)
    {
        if (!Enabled(builder.Configuration)) return;
        builder.Services.AddAuthentication().AddGoogle(options =>
        {
            options.ClientId = builder.Configuration["Google:ClientId"]!;
            options.ClientSecret = builder.Configuration["Google:ClientSecret"]!;
            options.SignInScheme = IdentityConstants.ExternalScheme;
            options.ClaimActions.MapJsonKey("wbos_email_verified","verified_email");
        });
    }
    public static void MapGoogleLogin(this WebApplication app)
    {
        app.MapGet("/api/google/start", (SignInManager<Account> manager) =>
            Enabled(app.Configuration) ? Results.Challenge(manager.ConfigureExternalAuthenticationProperties("Google","/api/google/complete"),["Google"]) : Results.Redirect("/#login?google=unavailable"));
        app.MapGet("/api/google/complete", async Task<IResult> (SignInManager<Account> manager, UserManager<Account> users,WbosDbContext db,HttpContext ctx) =>
        {
            var info = await manager.GetExternalLoginInfoAsync();
            var fail = Results.Redirect("/#login?google=failed");
            if (info is null || info.LoginProvider!="Google") return fail;
            var account = await users.FindByLoginAsync(info.LoginProvider,info.ProviderKey);
            if (account is null)
            {
                var email = info.Principal.FindFirstValue(ClaimTypes.Email);
                if (email is null || !string.Equals(info.Principal.FindFirstValue("wbos_email_verified"),"true",StringComparison.OrdinalIgnoreCase) || await users.FindByEmailAsync(email) is not null) return fail;
                var name = info.Principal.FindFirstValue(ClaimTypes.Name) ?? "Business owner";
                account = new Account {UserName=email,Email=email,EmailConfirmed=true,FullName=name[..Math.Min(name.Length,100)]};
                await using var transaction = await db.Database.BeginTransactionAsync();
                if (!(await users.CreateAsync(account)).Succeeded || !(await users.AddLoginAsync(account,info)).Succeeded) return fail;
                var business = new Business {Name="My business",OwnerId=account.Id};
                db.BusinessMembers.Add(new BusinessMember{Business=business,UserId=account.Id});
                await db.SaveChangesAsync();
                await transaction.CommitAsync();
            }
            var result = await manager.ExternalLoginSignInAsync(info.LoginProvider,info.ProviderKey,false);
            await ctx.SignOutAsync(IdentityConstants.ExternalScheme);
            return result.Succeeded ? Results.Redirect("/#workspace") : fail;
        });
    }
}
