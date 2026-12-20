# Cria o banco da area de Estatisticas no PostgreSQL deste computador (Windows, para testes).
# Le a senha do usuario da aplicacao (PGPASSWORD) do arquivo .env e pede a senha do "postgres".
# Uso (na pasta servidor-estatisticas):  powershell -ExecutionPolicy Bypass -File scripts\criar-banco.ps1
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$envArq = Join-Path $raiz '.env'
if (-not (Test-Path $envArq)) { throw "Crie o arquivo .env (copie de .env.exemplo) antes." }
$linha = Get-Content $envArq | Where-Object { $_ -match '^\s*PGPASSWORD=' } | Select-Object -First 1
$senhaApp = ($linha -replace '^\s*PGPASSWORD=', '').Trim()
if (-not $senhaApp -or $senhaApp -like 'troque-*') { throw "Defina PGPASSWORD no .env." }
$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $psql) { throw "psql nao encontrado (PostgreSQL nao instalado?)." }
Write-Host "Digite a senha do usuario 'postgres' do PostgreSQL quando pedir."
& $psql.FullName -h 127.0.0.1 -U postgres -d postgres -v "senha_app=$senhaApp" -f (Join-Path $raiz 'sql\01-criar-banco.sql')
if ($LASTEXITCODE -eq 0) { Write-Host "Banco cprv_estatisticas criado." } else { Write-Host "Falhou (codigo $LASTEXITCODE)." }
