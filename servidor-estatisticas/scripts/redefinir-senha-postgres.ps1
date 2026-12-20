# Cria uma senha NOVA para o usuario "postgres" do PostgreSQL deste computador (Windows),
# quando ninguem sabe a senha antiga. PRECISA ser executado como Administrador.
#
# O que faz:
#  1. guarda uma copia do pg_hba.conf (regras de acesso do PostgreSQL);
#  2. libera por alguns instantes o acesso SEM senha, apenas a partir deste proprio computador (127.0.0.1);
#  3. abre o comando \password, onde VOCE digita a senha nova duas vezes (ninguem mais ve);
#  4. devolve o pg_hba.conf original e reinicia o PostgreSQL (o acesso volta a exigir senha),
#     mesmo se algo der errado no meio.
$ErrorActionPreference = 'Stop'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Execute este script como Administrador.' -ForegroundColor Red; exit 1 }

$svc = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'postgresql*' } | Select-Object -First 1
if (-not $svc) { Write-Host 'Servico do PostgreSQL nao encontrado.' -ForegroundColor Red; exit 1 }
if ($svc.PathName -notmatch '-D\s+"([^"]+)"') { Write-Host 'Pasta de dados do PostgreSQL nao encontrada.' -ForegroundColor Red; exit 1 }
$dados = $Matches[1]
$bin = Split-Path ($svc.PathName -replace '^"([^"]+)".*$', '$1') -Parent
$hba = Join-Path $dados 'pg_hba.conf'
$copia = "$hba.copia-$(Get-Date -Format yyyyMMdd-HHmmss)"

Write-Host "PostgreSQL: servico $($svc.Name)"
Copy-Item -LiteralPath $hba -Destination $copia
try {
  # libera sem senha SOMENTE o acesso por 127.0.0.1 (este computador)
  $orig = Get-Content -LiteralPath $hba
  $temp = @('host all postgres 127.0.0.1/32 trust') + $orig
  Set-Content -LiteralPath $hba -Value $temp -Encoding ASCII
  Restart-Service -Name $svc.Name
  Start-Sleep -Seconds 3

  Write-Host ''
  Write-Host 'Digite a SENHA NOVA do postgres duas vezes (nada aparece enquanto digita).' -ForegroundColor Yellow
  & (Join-Path $bin 'psql.exe') -h 127.0.0.1 -U postgres -d postgres -c '\password postgres'
  if ($LASTEXITCODE -eq 0) { Write-Host 'Senha do postgres alterada.' -ForegroundColor Green }
  else { Write-Host "Nao foi possivel alterar (codigo $LASTEXITCODE)." -ForegroundColor Red }
}
finally {
  Copy-Item -LiteralPath $copia -Destination $hba -Force
  Restart-Service -Name $svc.Name
  Write-Host 'Regras de acesso originais restauradas: o PostgreSQL voltou a exigir senha.'
  Write-Host "Copia de seguranca das regras: $copia"
}
Write-Host ''
Write-Host 'Pode fechar esta janela.'
