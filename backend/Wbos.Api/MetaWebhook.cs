using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
namespace Wbos.Api;

public static class MetaWebhook
{
    public static void MapMetaWebhook(this WebApplication app)
    {
        const string path = "/api/whatsapp/webhook";
        app.MapGet(path,(HttpRequest request,IConfiguration cfg) =>
        {
            var q=request.Query;
            return !string.IsNullOrEmpty(cfg["Meta:VerifyToken"]) && q["hub.verify_token"]==cfg["Meta:VerifyToken"] && q["hub.mode"]=="subscribe"
                ? Results.Text(q["hub.challenge"]) : Results.StatusCode(403);
        });
        app.MapPost(path,async Task<IResult> (HttpRequest request,IConfiguration cfg,WbosDbContext db) =>
        {
            if (string.IsNullOrEmpty(cfg["Meta:Secret"])) return Results.StatusCode(503);
            var signature=request.Headers["X-Hub-Signature-256"].ToString();
            if (signature.Length!=71 || !signature.StartsWith("sha256=",StringComparison.Ordinal)) return Results.StatusCode(403);
            using var stream=new MemoryStream();
            var buffer=new byte[8192];
            int count;
            while ((count=await request.Body.ReadAsync(buffer))>0)
            {
                if (stream.Length+count>1048576) return Results.StatusCode(413);
                stream.Write(buffer,0,count);
            }
            var data=stream.ToArray();
            var hash=HMACSHA256.HashData(Encoding.UTF8.GetBytes(cfg["Meta:Secret"]!),data);
            if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Convert.ToHexString(hash).ToLowerInvariant()),Encoding.ASCII.GetBytes(signature[7..]))) return Results.StatusCode(403);
            using var document=JsonDocument.Parse(data);
            foreach(var entry in document.RootElement.GetProperty("entry").EnumerateArray())
            foreach(var change in entry.GetProperty("changes").EnumerateArray())
            {
                if(change.GetProperty("field").GetString()!="account_update" || !change.GetProperty("value").TryGetProperty("event",out var ev)) continue;
                if(ev.GetString() is "PARTNER_REMOVED" or "ACCOUNT_DELETED" or "ACCOUNT_DISABLED")
                {
                    var id=entry.GetProperty("id").GetString();
                    await db.WhatsAppConnections.Where(c=>c.WabaId==id).ExecuteUpdateAsync(s=>s.SetProperty(c=>c.Status,"disconnected").SetProperty(c=>c.ProtectedToken,""));
                }
            }
            return Results.Ok();
        });
    }
}
