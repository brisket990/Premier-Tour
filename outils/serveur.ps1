# Petit serveur web local pour jouer sans rien installer (Windows PowerShell 5.1 ou PowerShell 7).
# Lancé par lancer.bat (double-clic). Sert le dossier du jeu sur http://localhost:8000/ et ouvre le navigateur.
# Fermer cette fenêtre arrête le serveur.
param([int]$Port = 8000, [switch]$SansNavigateur)

$racine = [IO.Path]::GetFullPath([IO.Path]::Combine($PSScriptRoot, '..'))
if (-not $racine.EndsWith([IO.Path]::DirectorySeparatorChar)) { $racine += [IO.Path]::DirectorySeparatorChar }

$types = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
  '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json'; '.txt' = 'text/plain; charset=utf-8'
  '.glb' = 'model/gltf-binary'; '.gltf' = 'model/gltf+json'; '.bin' = 'application/octet-stream'
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'
  '.gif' = 'image/gif'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'
  '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'; '.wav' = 'audio/wav'; '.m4a' = 'audio/mp4'
  '.mp4' = 'video/mp4'; '.webm' = 'video/webm'; '.wasm' = 'application/wasm'
  '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.otf' = 'font/otf'
}

# premier port libre à partir de 8000
$ecoute = $null
for ($p = $Port; $p -lt $Port + 20; $p++) {
  try {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$p/")
    $l.Start()
    $ecoute = $l
    break
  } catch { }
}
if (-not $ecoute) {
  Write-Host "Impossible d'ouvrir un port entre $Port et $($Port + 19)." -ForegroundColor Red
  Read-Host 'Entrée pour fermer'
  exit 1
}
$adresse = "http://localhost:$p/"
Write-Host ''
Write-Host "  L'Heure d'Or — Premier Tour" -ForegroundColor Yellow
Write-Host "  Le jeu est servi sur $adresse"
Write-Host '  Laissez cette fenêtre ouverte pendant la partie ; fermez-la pour arrêter.'
Write-Host ''
if (-not $SansNavigateur) { Start-Process $adresse }

while ($ecoute.IsListening) {
  try { $ctx = $ecoute.GetContext() } catch { break }
  $req = $ctx.Request
  $rep = $ctx.Response
  $flux = $null
  try {
    $chemin = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
    if ($chemin -eq '' -or $chemin.EndsWith('/')) { $chemin += 'index.html' }
    $fichier = [IO.Path]::GetFullPath([IO.Path]::Combine($racine, $chemin))
    if ([IO.Directory]::Exists($fichier)) { $fichier = [IO.Path]::Combine($fichier, 'index.html') }
    if (-not $fichier.StartsWith($racine, [StringComparison]::OrdinalIgnoreCase) -or -not [IO.File]::Exists($fichier)) {
      $rep.StatusCode = 404
    } else {
      $ext = [IO.Path]::GetExtension($fichier).ToLowerInvariant()
      $rep.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
      $rep.Headers['Cache-Control'] = 'no-cache'
      $rep.Headers['Accept-Ranges'] = 'bytes'
      $flux = [IO.File]::OpenRead($fichier)
      $taille = $flux.Length
      $debut = 0; $fin = $taille - 1
      $plage = $req.Headers['Range']
      if ($plage -and $plage -match '^bytes=(\d*)-(\d*)$') {           # lecture partielle (sons, vidéo)
        if ($Matches[1] -ne '') { $debut = [int64]$Matches[1]; if ($Matches[2] -ne '') { $fin = [Math]::Min([int64]$Matches[2], $taille - 1) } }
        elseif ($Matches[2] -ne '') { $debut = [Math]::Max(0, $taille - [int64]$Matches[2]) }
        if ($debut -gt $fin) { $rep.StatusCode = 416; $rep.Headers['Content-Range'] = "bytes */$taille"; $debut = -1 }
        else { $rep.StatusCode = 206; $rep.Headers['Content-Range'] = "bytes $debut-$fin/$taille" }
      }
      if ($debut -ge 0) {
        $n = $fin - $debut + 1
        $rep.ContentLength64 = $n
        if ($req.HttpMethod -ne 'HEAD') {
          [void]$flux.Seek($debut, 'Begin')
          $tampon = New-Object byte[] 65536
          while ($n -gt 0) {
            $lu = $flux.Read($tampon, 0, [int][Math]::Min($tampon.Length, $n))
            if ($lu -le 0) { break }
            $rep.OutputStream.Write($tampon, 0, $lu)
            $n -= $lu
          }
        }
      }
    }
  } catch {
    # navigateur qui abandonne une requête : sans importance
  } finally {
    if ($flux) { $flux.Dispose() }
    try { $rep.Close() } catch { }
  }
}
