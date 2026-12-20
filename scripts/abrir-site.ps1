# Liga o site (Astro, porta 4321) e a API de login das Estatisticas (porta 3001) neste computador
# e abre o navegador. Cada um roda numa janela propria: para desligar, feche as duas janelas.
# Se algum ja estiver ligado, nao abre de novo.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
function Test-Porta($porta) { [bool](Get-NetTCPConnection -State Listen -LocalPort $porta -ErrorAction SilentlyContinue) }

if (Test-Porta 3001) { Write-Host "Login (API) ja estava ligado." }
else {
  Write-Host "Ligando o login (API)..."
  Start-Process powershell -WorkingDirectory (Join-Path $raiz 'servidor-estatisticas') -ArgumentList '-NoExit', '-Command', '$Host.UI.RawUI.WindowTitle = ''CPRv - LOGIN (nao fechar)''; npm start'
}
if (Test-Porta 4321) { Write-Host "Site ja estava ligado." }
else {
  Write-Host "Ligando o site..."
  Start-Process powershell -WorkingDirectory $raiz -ArgumentList '-NoExit', '-Command', '$Host.UI.RawUI.WindowTitle = ''CPRv - SITE (nao fechar)''; npm run dev'
}

# espera os dois responderem (ate 60 s)
$fim = (Get-Date).AddSeconds(60)
while (-not ((Test-Porta 3001) -and (Test-Porta 4321)) -and (Get-Date) -lt $fim) { Start-Sleep -Milliseconds 500 }
if ((Test-Porta 3001) -and (Test-Porta 4321)) {
  Write-Host "Pronto. Abrindo o site..." -ForegroundColor Green
  Start-Process 'http://localhost:4321/'
} else {
  Write-Host "Algum dos dois nao ligou. Veja as janelas 'CPRv - LOGIN' e 'CPRv - SITE'." -ForegroundColor Red
  Read-Host "Aperte Enter para fechar"
}
