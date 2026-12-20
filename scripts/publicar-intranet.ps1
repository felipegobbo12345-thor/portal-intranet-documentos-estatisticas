# PUBLICAR SITE CPRv - sobe para o servidor da intranet tudo o que mudou, de uma vez, so depois da sua aprovacao.
#
# 1. Monta o site para a intranet (npm run pacote:intranet).
# 2. Compara com o que esta no servidor (Z:\ = \\dados.intranet...\site$) SEM copiar nada e mostra a lista.
# 3. So publica se voce digitar S. Nunca mexe em privado\config.php (senha do banco).
# 4. Anota a publicacao em publicacoes.txt.
# Antes de tudo, traz uma COPIA DE SEGURANCA dos PDFs enviados pelo proprio site (pasta envios do servidor)
# para backup-envios\ neste computador. Nada e apagado da copia; a pasta envios do servidor nunca e mexida.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz
$Host.UI.RawUI.WindowTitle = 'CPRv - PUBLICAR SITE'

function Parar($msg) { Write-Host ''; Write-Host $msg -ForegroundColor Red; Read-Host 'Aperte Enter para fechar'; exit 1 }

if (-not (Test-Path 'Z:\privado\config.php')) {
  Parar 'O disco Z: (pasta site$ do servidor) nao esta conectado. Abra o Z: no Explorador de Arquivos e tente de novo.'
}

# Copia de seguranca dos arquivos enviados pelo site (boletins etc.) e do indice de quem enviou/excluiu
if (Test-Path 'Z:\envios') {
  Write-Host '0/3 Copia de seguranca dos arquivos enviados pelo site...' -ForegroundColor Cyan
  $bkp = Join-Path $raiz 'backup-envios'
  & robocopy 'Z:\envios' $bkp /E /FFT /R:2 /W:2 /NP /NFL /NDL /NJH /NJS /XJ | Out-Null
  if ($LASTEXITCODE -ge 8) { Parar 'Nao foi possivel copiar os arquivos enviados pelo site (backup). Nada foi publicado.' }
  $idx = Join-Path $bkp 'indice.json.php'
  if (Test-Path $idx) {
    $hist = Join-Path $bkp 'historico-indice'
    New-Item -ItemType Directory -Force $hist | Out-Null
    Copy-Item -LiteralPath $idx -Destination (Join-Path $hist ('indice-{0:yyyy-MM-dd_HHmm}.json.php' -f (Get-Date)))
  }
  Write-Host "   Copia em $bkp" -ForegroundColor Green
}

Write-Host '1/3 Montando o site (pode levar alguns minutos)...' -ForegroundColor Cyan
& npm run pacote:intranet
if ($LASTEXITCODE -ne 0) { Parar 'Erro ao montar o site. Nada foi enviado ao servidor.' }

# o que vai para onde (o acervo de PDFs e fotos vai separado; config.php e o que sobrou do site antigo ficam intocados)
$trabalhos = @(
  @{ nome = 'Paginas do site'; de = Join-Path $raiz 'pacote-intranet'; para = 'Z:\'; extra = @('/XD', 'acervo', 'wp-content', 'envios', '/XF', 'config.php') },
  @{ nome = 'Acervo (boletins, documentos, fotos)'; de = Join-Path $raiz 'public\acervo'; para = 'Z:\acervo'; extra = @() }
)
$comum = @('/MIR', '/FFT', '/R:2', '/W:2', '/NP', '/NDL', '/NJH', '/XJ')

Write-Host ''
Write-Host '2/3 Comparando com o servidor (nada e copiado agora)...' -ForegroundColor Cyan
$totMuda = 0; $totApaga = 0; $resumo = @()
foreach ($t in $trabalhos) {
  $saida = & robocopy $t.de $t.para @comum @($t.extra) /L /NJS
  if ($LASTEXITCODE -ge 8) { Parar "Erro ao comparar '$($t.nome)'. Nada foi enviado." }
  $linhas = $saida | Where-Object { $_ -match '\t' -and $_ -match '[A-Za-z]:\\' }
  $apaga = @($linhas | Where-Object { $_ -match '\*' } | ForEach-Object { ($_ -split "`t")[-1].Trim() })
  $muda  = @($linhas | Where-Object { $_ -notmatch '\*' } | ForEach-Object { ($_ -split "`t")[-1].Trim().Replace($t.de, '') })
  $t.muda = $muda; $t.apaga = $apaga
  $totMuda += $muda.Count; $totApaga += $apaga.Count
  Write-Host ''
  Write-Host ("== {0}: {1} arquivo(s) novo(s)/alterado(s), {2} a apagar no servidor" -f $t.nome, $muda.Count, $apaga.Count) -ForegroundColor Yellow
  $muda | Select-Object -First 25 | ForEach-Object { Write-Host "   + $_" }
  if ($muda.Count -gt 25) { Write-Host ("   ... e mais {0}" -f ($muda.Count - 25)) }
  $apaga | Select-Object -First 25 | ForEach-Object { Write-Host "   - $_" -ForegroundColor Red }
  if ($apaga.Count -gt 25) { Write-Host ("   ... e mais {0} a apagar" -f ($apaga.Count - 25)) -ForegroundColor Red }
  $resumo += ("{0}: {1} enviados, {2} apagados" -f $t.nome, $muda.Count, $apaga.Count)
}

if ($totMuda + $totApaga -eq 0) {
  Write-Host ''; Write-Host 'O servidor ja esta igual ao seu computador. Nada para publicar.' -ForegroundColor Green
  Read-Host 'Aperte Enter para fechar'; exit 0
}

Write-Host ''
Write-Host ("Total: {0} arquivo(s) para enviar e {1} para apagar no servidor." -f $totMuda, $totApaga) -ForegroundColor Yellow
$ok = Read-Host 'Publicar agora no site da intranet? Digite S e aperte Enter (qualquer outra coisa cancela)'
if ($ok -notmatch '^\s*[sS]\s*$') { Write-Host 'Cancelado. Nada foi enviado.' -ForegroundColor Yellow; Read-Host 'Aperte Enter para fechar'; exit 0 }

Write-Host ''
Write-Host '3/3 Publicando...' -ForegroundColor Cyan
foreach ($t in $trabalhos) {
  if ($t.muda.Count + $t.apaga.Count -eq 0) { continue }
  Write-Host "   $($t.nome)..."
  & robocopy $t.de $t.para @comum @($t.extra) /NFL | Out-Null
  if ($LASTEXITCODE -ge 8) { Parar "Erro ao publicar '$($t.nome)' (codigo $LASTEXITCODE). Rode de novo; o que ja foi copiado fica." }
}

$quem = $env:USERNAME
Add-Content -Encoding UTF8 -LiteralPath (Join-Path $raiz 'publicacoes.txt') -Value ("{0:dd/MM/yyyy HH:mm} - publicado por {1} - {2}" -f (Get-Date), $quem, ($resumo -join ' | '))
Write-Host ''
Write-Host 'Publicado! Abrindo o site da intranet...' -ForegroundColor Green
Start-Process 'https://intranet.exemplo.gov.br/unidades/cprv/'
Read-Host 'Aperte Enter para fechar'
