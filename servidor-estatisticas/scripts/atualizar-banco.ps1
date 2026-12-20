# Aplica as atualizacoes do banco cprv_estatisticas DESTE computador
# (04: pedidos de acesso, sem e-mail; 05: permitir excluir pessoas; 06: o que cada pessoa pode ver). Nao apaga dados. Pode rodar de novo sem problema.
# Pede a senha do usuario "postgres" uma vez.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $psql) { throw "psql nao encontrado." }
Write-Host "Atualizando o banco. Nada e apagado."
Write-Host "Digite a senha do usuario 'postgres' quando pedir (nada aparece enquanto digita)."
& $psql.FullName -h 127.0.0.1 -U postgres -d cprv_estatisticas -f (Join-Path $raiz 'sql\04-pedidos.sql') -f (Join-Path $raiz 'sql\05-excluir.sql') -f (Join-Path $raiz 'sql\06-permissoes.sql')
if ($LASTEXITCODE -eq 0) { Write-Host "Banco atualizado." -ForegroundColor Green } else { Write-Host "Falhou (codigo $LASTEXITCODE)." -ForegroundColor Red }
