# Servidor local simples para apresentar o site do CPRv em qualquer computador com Windows.
# Usa so o PowerShell que ja vem no Windows: nao instala nada e nao precisa de administrador.
# Atende somente este computador (http://localhost), nunca a rede.
# Aberto pelo arquivo "ABRIR O SITE.bat". Para encerrar, feche esta janela.
param([switch]$SemNavegador) # usado so para teste
$ErrorActionPreference = 'Stop'
$raiz = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'site'))
if (-not (Test-Path (Join-Path $raiz 'index.html'))) {
  Write-Host 'Pasta do site nao encontrada. Extraia o .zip inteiro antes de abrir.' -ForegroundColor Red
  Read-Host 'Pressione Enter para sair'
  exit 1
}

$tipos = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.mjs' = 'text/javascript; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.geojson' = 'application/geo+json'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'
  '.gif' = 'image/gif'; '.ico' = 'image/x-icon'; '.woff2' = 'font/woff2'; '.woff' = 'font/woff'; '.txt' = 'text/plain; charset=utf-8'
  '.pdf' = 'application/pdf'; '.pmtiles' = 'application/vnd.pmtiles'; '.xml' = 'application/xml'
}

# escolhe a primeira porta livre entre 8080 e 8099
$ouvinte = $null; $porta = 0
foreach ($p in 8080..8099) {
  try {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$p/")
    $l.Start()
    $ouvinte = $l; $porta = $p; break
  } catch { }
}
if (-not $ouvinte) {
  Write-Host 'Nao foi possivel abrir uma porta (8080 a 8099).' -ForegroundColor Red
  Read-Host 'Pressione Enter para sair'
  exit 1
}

$endereco = "http://localhost:$porta/"
Write-Host ''
Write-Host '  SITE DO CPRv - modo apresentacao' -ForegroundColor Yellow
Write-Host "  Endereco: $endereco" -ForegroundColor Cyan
Write-Host '  Mantenha esta janela aberta enquanto usa o site.'
Write-Host '  Para encerrar, feche esta janela.'
Write-Host ''
if (-not $SemNavegador) { Start-Process $endereco }

function Resolver([string]$caminhoUrl) {
  # Area restrita (Estatisticas, login, administracao) so existe no servidor com login: no pendrive fica fechada
  $dec = [System.Uri]::UnescapeDataString($caminhoUrl)
  if ($dec -match '^[/\\]+(estatisticas|admin|entrar|nova-senha|solicitar-acesso|api)([/\\.]|$)') { return $null }
  $rel = $dec.TrimStart('/').Replace('/', '\')
  $alvo = [System.IO.Path]::GetFullPath((Join-Path $raiz $rel))
  if (-not $alvo.StartsWith($raiz, [System.StringComparison]::OrdinalIgnoreCase)) { return $null } # bloqueia ../
  if (Test-Path -LiteralPath $alvo -PathType Container) { $alvo = Join-Path $alvo 'index.html' }
  elseif (-not (Test-Path -LiteralPath $alvo -PathType Leaf) -and (Test-Path -LiteralPath "$alvo.html" -PathType Leaf)) { $alvo = "$alvo.html" }
  if (Test-Path -LiteralPath $alvo -PathType Leaf) { return $alvo }
  return $null
}

while ($ouvinte.IsListening) {
  try { $ctx = $ouvinte.GetContext() } catch { break }
  $req = $ctx.Request; $res = $ctx.Response
  try {
    if ($req.HttpMethod -ne 'GET' -and $req.HttpMethod -ne 'HEAD') { $res.StatusCode = 405; $res.Close(); continue }
    $arq = Resolver $req.Url.AbsolutePath
    if (-not $arq) {
      $res.StatusCode = 404
      $arq = Join-Path $raiz '404.html'
      if (-not (Test-Path -LiteralPath $arq)) { $res.Close(); continue }
    }
    $ext = [System.IO.Path]::GetExtension($arq).ToLower()
    $res.ContentType = if ($tipos.ContainsKey($ext)) { $tipos[$ext] } else { 'application/octet-stream' }
    $res.Headers.Add('Accept-Ranges', 'bytes')
    $res.Headers.Add('Cache-Control', 'no-cache')
    $fs = [System.IO.File]::Open($arq, 'Open', 'Read', 'Read')
    try {
      $tam = $fs.Length; $ini = 0; $fim = $tam - 1
      $faixa = $req.Headers['Range']
      if ($faixa -and $faixa -match '^bytes=(\d*)-(\d*)$' -and $res.StatusCode -ne 404) {
        if ($Matches[1] -ne '') { $ini = [int64]$Matches[1]; if ($Matches[2] -ne '') { $fim = [Math]::Min([int64]$Matches[2], $tam - 1) } }
        elseif ($Matches[2] -ne '') { $ini = [Math]::Max(0, $tam - [int64]$Matches[2]) }
        if ($ini -gt $fim -or $ini -ge $tam) {
          $res.StatusCode = 416; $res.Headers.Add('Content-Range', "bytes */$tam"); $res.Close(); continue
        }
        $res.StatusCode = 206
        $res.Headers.Add('Content-Range', "bytes $ini-$fim/$tam")
      }
      $qtd = $fim - $ini + 1
      $res.ContentLength64 = $qtd
      if ($req.HttpMethod -eq 'GET' -and $qtd -gt 0) {
        [void]$fs.Seek($ini, 'Begin')
        $buf = New-Object byte[] 65536
        $falta = $qtd
        while ($falta -gt 0) {
          $n = $fs.Read($buf, 0, [int][Math]::Min($buf.Length, $falta))
          if ($n -le 0) { break }
          $res.OutputStream.Write($buf, 0, $n)
          $falta -= $n
        }
      }
    } finally { $fs.Close() }
    $res.Close()
  } catch {
    try { $res.Abort() } catch { }
  }
}
