# Converte em PDF os arquivos Word listados em boletins-reservados\_converter.json (gerado por preparar-reservados.mjs).
# Usa o Microsoft Word instalado, sem mostrar a janela. Os originais nao sao alterados.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$lista = Join-Path $raiz 'boletins-reservados\_converter.json'
$itens = @((Get-Content -LiteralPath $lista -Raw -Encoding UTF8 | ConvertFrom-Json) | ForEach-Object { $_ })
if ($itens.Count -eq 0) { Write-Host 'Nada para converter.'; exit 0 }
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$ok = 0; $falhas = @()
try {
    foreach ($i in $itens) {
        if (Test-Path -LiteralPath $i.destino) { $ok++; continue }
        $doc = $null
        try {
            # abre somente leitura, sem converter nem registrar em "recentes"
            # senha falsa no 5o parametro: documento protegido falha em vez de travar pedindo senha
            $doc = $word.Documents.Open($i.origem, $false, $true, $false, '-')
            $doc.ExportAsFixedFormat($i.destino, 17)  # 17 = PDF
            $ok++
        } catch {
            $falhas += "$($i.origem): $($_.Exception.Message)"
        } finally {
            if ($doc) { $doc.Close(0) }
        }
        if ((($ok + $falhas.Count) % 50) -eq 0) { Write-Host "  $($ok + $falhas.Count) de $($itens.Count)..." }
    }
} finally {
    $word.Quit()
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word)
}
Write-Host "Convertidos: $ok de $($itens.Count)"
if ($falhas.Count) { Write-Host "Falhas ($($falhas.Count)):"; $falhas | ForEach-Object { Write-Host "  - $_" } }
