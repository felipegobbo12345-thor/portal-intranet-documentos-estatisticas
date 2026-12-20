# APAGA todas as pessoas, sessoes e o registro de acessos do banco cprv_estatisticas DESTE computador.
# Use so para tirar dados de teste antes de comecar a usar de verdade. Pede a senha do "postgres".
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $psql) { throw "psql nao encontrado." }
Write-Host "ATENCAO: isto apaga TODAS as pessoas cadastradas e o registro de acessos do banco local." -ForegroundColor Yellow
Write-Host "Digite a senha do usuario 'postgres' quando pedir (ou feche a janela para cancelar)."
& $psql.FullName -h 127.0.0.1 -U postgres -d cprv_estatisticas -f (Join-Path $raiz 'sql\03-limpar-dados.sql')
if ($LASTEXITCODE -eq 0) { Write-Host "Banco limpo: nenhuma pessoa cadastrada." -ForegroundColor Green } else { Write-Host "Falhou (codigo $LASTEXITCODE)." -ForegroundColor Red }
