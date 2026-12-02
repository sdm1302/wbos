using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Wbos.Api;

public sealed class Account : IdentityUser
{
    public string FullName { get; set; } = "";
}

public sealed class Business
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public string OwnerId { get; set; } = "";
    public Account Owner { get; set; } = null!;
}

public sealed class BusinessMember
{
    public Guid BusinessId { get; set; }
    public Business Business { get; set; } = null!;
    public string UserId { get; set; } = "";
    public Account User { get; set; } = null!;
    public string Role { get; set; } = "owner";
}

public sealed class WhatsAppConnection
{
    public Guid BusinessId { get; set; }
    public Business Business { get; set; } = null!;
    public string ProtectedToken { get; set; } = "";
    public string WabaId { get; set; } = "";
    public string PhoneNumberId { get; set; } = "";
    public string Status { get; set; } = "disconnected";
}

public sealed class WbosDbContext(DbContextOptions<WbosDbContext> options)
    : IdentityDbContext<Account>(options)
{
    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<BusinessMember> BusinessMembers => Set<BusinessMember>();
    public DbSet<WhatsAppConnection> WhatsAppConnections => Set<WhatsAppConnection>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<Account>().Property(x => x.FullName).HasMaxLength(100);
        builder.Entity<Business>().Property(x => x.Name).HasMaxLength(120).IsRequired();
        builder.Entity<Business>().HasOne(x => x.Owner).WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        builder.Entity<Business>().HasIndex(x => x.OwnerId).IsUnique();
        builder.Entity<BusinessMember>().HasKey(x => new { x.BusinessId, x.UserId });
        builder.Entity<BusinessMember>().HasIndex(x => x.UserId).IsUnique();
        builder.Entity<BusinessMember>().Property(x => x.Role).HasMaxLength(20).IsRequired();
        builder.Entity<BusinessMember>().HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<BusinessMember>().HasOne(x => x.Business).WithMany().HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<WhatsAppConnection>().HasKey(x => x.BusinessId);
        builder.Entity<WhatsAppConnection>().HasOne(x => x.Business).WithOne().HasForeignKey<WhatsAppConnection>(x => x.BusinessId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<WhatsAppConnection>().Property(x => x.WabaId).HasMaxLength(64).IsRequired();
        builder.Entity<WhatsAppConnection>().Property(x => x.PhoneNumberId).HasMaxLength(64).IsRequired();
        builder.Entity<WhatsAppConnection>().Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Entity<WhatsAppConnection>().HasIndex(x => x.PhoneNumberId).IsUnique();
    }
}
