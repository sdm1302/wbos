[CmdletBinding()]
param([ValidateSet('Setup','Check','RunApi')][string]$Action = 'Check')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$psql = Join-Path $env:ProgramFiles 'PostgreSQL/19/bin/psql.exe'
$privateDir = Join-Path $env:LOCALAPPDATA 'WBOS'
$secretFile = Join-Path $privateDir 'local-postgres.dpapi'
$connection = @('-X','-w','-h','127.0.0.1','-p','5432','-d','wbos')
$priorPassword = $env:PGPASSWORD
$priorConnection = $env:ConnectionStrings__Wbos
try {
    if ($Action -eq 'Setup') {
        & node (Join-Path $PSScriptRoot 'migrate.mjs')
        if ($LASTEXITCODE) { throw 'Database migration failed.' }
        if (!(Test-Path -LiteralPath $secretFile)) {
            $exists = & $psql @connection -U postgres -Atc "select count(*) from pg_roles where rolname='wbos_local_api'"
            if ($LASTEXITCODE -or $exists -ne '0') { throw 'Existing role or unavailable administrator login. Restore the local application credential before continuing.' }
            [IO.Directory]::CreateDirectory($privateDir) | Out-Null
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            $secret = ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
            $encoded = ConvertFrom-SecureString $secret
            $stream = [IO.File]::Open($secretFile,'CreateNew','Write','None')
            try {
                $payload = [Text.Encoding]::ASCII.GetBytes($encoded)
                $stream.Write($payload,0,$payload.Length)
            } finally { $stream.Dispose() }
        }
    }
    $secret = Get-Content -LiteralPath $secretFile -Raw | ConvertTo-SecureString
    $password = [Net.NetworkCredential]::new('', $secret).Password
    if ($Action -eq 'Setup') {
        $env:WBOS_ROLE_PASSWORD = $password
        @'
\getenv login_password WBOS_ROLE_PASSWORD
select not exists(select from pg_roles where rolname='wbos_local_api') as missing \gset
\if :missing
create role wbos_local_api login nosuperuser nocreatedb nocreaterole nobypassrls password :'login_password';
grant wbos_runtime to wbos_local_api;
\endif
'@ | & $psql @connection -U postgres -v ON_ERROR_STOP=1 --single-transaction -f -
        if ($LASTEXITCODE) { throw 'Application role setup failed.' }
    }
    $env:PGPASSWORD = $password
    $result = & $psql @connection -U wbos_local_api -Atc "select current_user='wbos_local_api' and pg_has_role(current_user,'wbos_runtime','member') and not (select rolsuper or rolcreaterole or rolcreatedb or rolbypassrls from pg_roles where rolname=current_user) and not exists(select from public.crm_contacts)"
    if ($LASTEXITCODE -or $result -ne 't') { throw 'Application role verification failed.' }
    Write-Output 'WBOS application login verified. Tenant data is hidden without a workspace context.'
    if ($Action -eq 'RunApi') {
        $env:ConnectionStrings__Wbos = "Host=127.0.0.1;Port=5432;Database=wbos;Username=wbos_local_api;Password=$password"
        $dotnet = Join-Path $root '.tools/dotnet/dotnet.exe'
        if (!(Test-Path $dotnet)) { $dotnet = 'dotnet' }
        $env:ASPNETCORE_ENVIRONMENT = 'Development'
        $env:ASPNETCORE_URLS = 'http://127.0.0.1:5077'
        $env:WBOS_LOCAL_ACCOUNTS = 'true'
        & $dotnet run --no-launch-profile --project (Join-Path $root 'backend/Wbos.Api')
        if ($LASTEXITCODE) { throw 'The backend process exited unsuccessfully.' }
    }
} finally {
    $env:PGPASSWORD = $priorPassword
    $env:ConnectionStrings__Wbos = $priorConnection
    Remove-Item Env:WBOS_ROLE_PASSWORD -ErrorAction SilentlyContinue
}
