using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Wbos.Api;

public sealed class AccountRegistration(WbosDbContext db, UserManager<Account> users)
{
    public async Task<IdentityResult> RegisterAsync(string name, string businessName, string email, string password)
    {
        name = name.Trim();
        businessName = businessName.Trim();
        email = email.Trim();
        if (name.Length is < 2 or > 100 || businessName.Length is < 2 or > 120 ||
            email.Length is < 3 or > 254 || password.Length is < 12 or > 128)
            return IdentityResult.Failed(new IdentityError { Code = "InvalidInput", Description = "Check the information provided." });

        await using var transaction = await db.Database.BeginTransactionAsync();
        var account = new Account { UserName = email, Email = email, FullName = name };
        var result = await users.CreateAsync(account, password);
        if (!result.Succeeded) return result;

        var business = new Business { Name = businessName, OwnerId = account.Id };
        db.Businesses.Add(business);
        db.BusinessMembers.Add(new BusinessMember { Business = business, UserId = account.Id, Role = "owner" });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return IdentityResult.Success;
    }
}

public sealed class WorkspaceAccess(WbosDbContext db)
{
    public Task<bool> IsMemberAsync(string userId, Guid businessId) =>
        db.BusinessMembers.AsNoTracking().AnyAsync(x => x.UserId == userId && x.BusinessId == businessId);

    // Fail closed until Meta asset ownership, token validity and revocation are checked.
    public async Task<bool> CanOpenWorkspaceAsync(string userId, Guid businessId)
    {
        if (!await IsMemberAsync(userId, businessId)) return false;
        return false;
    }
}
