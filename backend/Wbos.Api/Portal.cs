using System.Net;
using System.Net.Mail;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Wbos.Api;

public sealed record PortalForm(string? Name, string? Business, string? Email, string? Password, string? Id, string? Token);
public static class Portal
{
    public static void MapPortal(this WebApplication app)
    {
        var cfg = app.Configuration;
        var group = app.MapGroup("/api").RequireRateLimiting("test-auth");
        group.AddEndpointFilter(async (ctx, next) =>
        {
            var req = ctx.HttpContext.Request;
            if (HttpMethods.IsPost(req.Method) && !string.Equals(req.Headers.Origin.ToString(), $"{req.Scheme}://{req.Host}", StringComparison.OrdinalIgnoreCase))
                return Results.StatusCode(403);
            return await next(ctx);
        });
        group.MapPost("/account/{action}", async Task<IResult> (string action, PortalForm form, UserManager<Account> users, SignInManager<Account> signIn, AccountRegistration registration) =>
        {
            if (action == "logout") { await signIn.SignOutAsync(); return Results.NoContent(); }
            if (action is "confirm" or "reset")
            {
                if (form.Id is null || form.Token is null) return Results.BadRequest();
                var target = await users.FindByIdAsync(form.Id);
                if (target is null) return Results.BadRequest();
                var result = action == "confirm" ? await users.ConfirmEmailAsync(target,form.Token)
                    : await users.ResetPasswordAsync(target,form.Token,form.Password ?? "");
                return result.Succeeded ? Results.Ok() : Results.BadRequest();
            }
            var email = form.Email?.Trim() ?? "";
            if (email.Length > 254 || !MailAddress.TryCreate(email, out var address) || address.Address != email) return Results.BadRequest();
            if (action == "login")
            {
                if (string.IsNullOrEmpty(form.Password) || form.Password.Length > 128) return Results.BadRequest();
                var login = await signIn.PasswordSignInAsync(email, form.Password, false, true);
                return login.Succeeded ? Results.Ok() : Results.Unauthorized();
            }
            if (action is not ("signup" or "recover" or "resend")) return Results.NotFound();
            if (!Uri.TryCreate(cfg["Portal:Origin"],UriKind.Absolute,out var origin) || origin.Scheme != "https" ||
                string.IsNullOrEmpty(cfg["Mail:Host"]) || string.IsNullOrEmpty(cfg["Mail:From"])) return Results.StatusCode(503);
            if (action == "signup")
            {
                var result = await registration.RegisterAsync(form.Name ?? "", form.Business ?? "", email, form.Password ?? "");
                if (!result.Succeeded && result.Errors.Any(e => !e.Code.StartsWith("Duplicate",StringComparison.Ordinal))) return Results.BadRequest();
                if (!result.Succeeded) return Results.Accepted();
            }
            var account = await users.FindByEmailAsync(email);
            bool reset = action == "recover";
            if (account is null || account.EmailConfirmed != reset) return Results.Accepted();
            var token = reset ? await users.GeneratePasswordResetTokenAsync(account) : await users.GenerateEmailConfirmationTokenAsync(account);
            var link = origin.GetLeftPart(UriPartial.Authority) + "/#" + (reset ? "reset" : "confirm") + "?id=" + Uri.EscapeDataString(account.Id) + "&token=" + Uri.EscapeDataString(token);
            using var mail = new MailMessage(cfg["Mail:From"]!, email, reset ? "Reset your WBOS password" : "Confirm your WBOS email", "Open this link to continue:\n" + link);
            using var smtp = new SmtpClient(cfg["Mail:Host"]!,cfg.GetValue("Mail:Port",587)) { EnableSsl = true };
            if (cfg["Mail:User"] is string user) smtp.Credentials = new NetworkCredential(user,cfg["Mail:Password"]);
            try { await smtp.SendMailAsync(mail); } catch (SmtpException) { return Results.StatusCode(503); }
            return Results.Accepted();
        });
        group.MapGet("/workspace", async Task<IResult> (HttpContext ctx, UserManager<Account> users, WbosDbContext db, MetaConnection meta) =>
        {
            var account = await users.GetUserAsync(ctx.User);
            if (account?.EmailConfirmed != true) return Results.Unauthorized();
            var member = await db.BusinessMembers.Include(m=>m.Business).SingleOrDefaultAsync(m=>m.UserId==account.Id);
            if (member is null) return Results.StatusCode(403);
            var connection = await db.WhatsAppConnections.FindAsync(member.BusinessId);
            if (connection is null || !await meta.IsActive(connection)) return Results.StatusCode(403);
            return Results.Ok(new { business = member.Business.Name, name = account.FullName, phone = connection.PhoneNumberId });
        });
        group.MapGet("/meta/config", (HttpContext ctx, MetaConnection meta) => ctx.User.Identity?.IsAuthenticated == true ? meta.Config() : Results.Unauthorized());
        group.MapPost("/meta/connect", async Task<IResult> (MetaForm form, HttpContext ctx, UserManager<Account> users, WbosDbContext db, MetaConnection meta) =>
        {
            var account = await users.GetUserAsync(ctx.User);
            if (account?.EmailConfirmed != true) return Results.Unauthorized();
            var member = await db.BusinessMembers.SingleOrDefaultAsync(m=>m.UserId==account.Id);
            return member is null ? Results.StatusCode(403) : await meta.Connect(member.BusinessId,form,db);
        });
    }
}
