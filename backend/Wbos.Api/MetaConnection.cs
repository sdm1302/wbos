using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace Wbos.Api;

public sealed record MetaForm(string Code, string Waba, string Phone, string Pin);

public sealed class MetaConnection(IConfiguration cfg, IHttpClientFactory clients, IDataProtectionProvider keys)
{
    private string Version => cfg["Meta:Version"] ?? "v27.0";
    private bool Ready => Regex.IsMatch(Version, @"^v[0-9]+\.0$") &&
        new[]{"AppId","Secret","ConfigId"}.All(k=>!string.IsNullOrWhiteSpace(cfg["Meta:"+k]));
    private IDataProtector Protector => keys.CreateProtector("WBOS.Meta.v1");
    public IResult Config() => Ready ? Results.Ok(new { appId=cfg["Meta:AppId"], configId=cfg["Meta:ConfigId"], version=Version }) : Results.StatusCode(503);

    private async Task<JsonElement> Call(string path, string token, object? body=null)
    {
        var proof = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(cfg["Meta:Secret"]!),Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
        using var request = new HttpRequestMessage(body is null ? HttpMethod.Get : HttpMethod.Post,
            $"https://graph.facebook.com/{Version}/{path}"+(path.Contains('?')?"&":"?")+"appsecret_proof="+proof);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer",token);
        if (body is not null) request.Content = JsonContent.Create(body);
        using var response = await clients.CreateClient("meta").SendAsync(request);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<bool> OwnsNumber(string waba,string phone,string token)
    {
        string path = waba+"/phone_numbers?fields=id&limit=100";
        for (int page=0;page<100;page++)
        {
            var result = await Call(path,token);
            if (result.GetProperty("data").EnumerateArray().Any(p=>p.GetProperty("id").GetString()==phone)) return true;
            if (!result.TryGetProperty("paging",out var paging) || !paging.TryGetProperty("next",out _) ||
                !paging.TryGetProperty("cursors",out var cursors)) return false;
            path = waba+"/phone_numbers?fields=id&limit=100&after="+Uri.EscapeDataString(cursors.GetProperty("after").GetString()!);
        }
        return false;
    }

    public async Task<bool> IsActive(WhatsAppConnection connection)
    {
        if (!Ready || connection.Status!="connected") return false;
        try
        {
            var token = Protector.Unprotect(connection.ProtectedToken);
            if (!await OwnsNumber(connection.WabaId,connection.PhoneNumberId,token)) return false;
            var info = await Call(connection.PhoneNumberId+"?fields=status",token);
            return info.GetProperty("status").GetString()=="CONNECTED";
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or CryptographicException or JsonException or KeyNotFoundException) { return false; }
    }

    public async Task<IResult> Connect(Guid business,MetaForm form,WbosDbContext db)
    {
        if (!Ready) return Results.StatusCode(503);
        if (string.IsNullOrWhiteSpace(form.Code) || form.Code.Length>4096 || !Regex.IsMatch(form.Waba??"","^[0-9]{1,32}$") ||
            !Regex.IsMatch(form.Phone??"","^[0-9]{1,32}$") || !Regex.IsMatch(form.Pin??"","^[0-9]{6}$")) return Results.BadRequest();
        try
        {
            var tokenResponse = await Call("oauth/access_token",cfg["Meta:AppId"]+"|"+cfg["Meta:Secret"],new {client_id=cfg["Meta:AppId"],client_secret=cfg["Meta:Secret"],code=form.Code});
            var token = tokenResponse.GetProperty("access_token").GetString()!;
            var check = await Call("debug_token?input_token="+Uri.EscapeDataString(token),cfg["Meta:AppId"]+"|"+cfg["Meta:Secret"]);
            var info = check.GetProperty("data");
            var scopes = info.GetProperty("scopes").EnumerateArray().Select(s=>s.GetString()).ToHashSet();
            if (!info.GetProperty("is_valid").GetBoolean() || info.GetProperty("app_id").GetString()!=cfg["Meta:AppId"] ||
                !scopes.Contains("whatsapp_business_management") || !scopes.Contains("whatsapp_business_messaging") ||
                !await OwnsNumber(form.Waba!,form.Phone!,token)) return Results.StatusCode(403);
            var connection = await db.WhatsAppConnections.FindAsync(business);
            if (await db.WhatsAppConnections.AnyAsync(c=>c.PhoneNumberId==form.Phone && c.BusinessId!=business)) return Results.Conflict();
            await Call(form.Waba+"/subscribed_apps",token,new {});
            await Call(form.Phone+"/register",token,new { messaging_product="whatsapp",pin=form.Pin });
            connection ??= new WhatsAppConnection {BusinessId=business};
            connection.WabaId=form.Waba!; connection.PhoneNumberId=form.Phone!; connection.Status="connected";
            connection.ProtectedToken=Protector.Protect(token);
            if (!await IsActive(connection)) return Results.Conflict();
            if (db.Entry(connection).State==EntityState.Detached) db.WhatsAppConnections.Add(connection);
            await db.SaveChangesAsync();
            return Results.Ok();
        }
        catch (DbUpdateException) { return Results.Conflict(); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException) { return Results.StatusCode(502); }
    }
}
