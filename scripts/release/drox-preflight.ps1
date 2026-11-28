# Prevol release : echoue en secondes, avant Electron, package-drox et Inno.
#
#   npm run drox:preflight
#
# 1. Chaque marqueur de scripts/lib/drox-bundle-readiness.ps1 est encore dans src/.
# 2. tsgo --noEmit sur src/tsconfig.json (meme controle que core-ci-desktop).

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$scriptsRoot = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent $scriptsRoot

. (Join-Path $scriptsRoot 'lib\drox-bundle-readiness.ps1')
Initialize-DroxBundleReadiness -RepoRoot $repoRoot

function Test-MarkerInSrc {
	param([string]$Marker)
	$src = Join-Path $repoRoot 'src'
	$rg = Get-Command rg -ErrorAction SilentlyContinue
	if ($rg) {
		& $rg.Source --fixed-strings --quiet -- $Marker $src
		return ($LASTEXITCODE -eq 0)
	}
	return [bool](Get-ChildItem -Path $src -Recurse -File -Include *.ts,*.js,*.css | Select-String -SimpleMatch -Pattern $Marker -List -Quiet)
}

Write-Host 'Drox preflight' -ForegroundColor Cyan
$issues = [System.Collections.Generic.List[string]]::new()

foreach ($marker in $script:DroxWorkbenchBundleMarkers) {
	if (-not (Test-MarkerInSrc -Marker $marker)) {
		$issues.Add("marqueur absent des sources : $marker")
	}
}
# Le bundle minifie colle clientName:"drox-ide". Les sources gardent des quotes simples.
$mainInSrc = (Test-MarkerInSrc -Marker $script:DroxMinMainMarker) -or (Test-MarkerInSrc -Marker "clientName: 'drox-ide'")
if (-not $mainInSrc) {
	$issues.Add("marqueur main absent des sources : $($script:DroxMinMainMarker)")
}
foreach ($rel in $script:DroxBundleResourceSentinels) {
	$srcPath = Join-Path $repoRoot (Join-Path 'src' $rel)
	if (-not (Test-Path -LiteralPath $srcPath)) {
		$issues.Add("ressource source manquante : src\$rel")
	}
}

if ($issues.Count -gt 0) {
	Write-Host '[drox-preflight] sources non pretes :' -ForegroundColor Red
	foreach ($i in $issues) { Write-Host "  - $i" -ForegroundColor Red }
	exit 1
}
Write-Host '[drox-preflight] marqueurs presents dans src/.' -ForegroundColor Green

Write-Host '[drox-preflight] tsgo --noEmit src/tsconfig.json' -ForegroundColor Cyan
Push-Location $repoRoot
try {
	& npx tsgo --project ./src/tsconfig.json --pretty false --incremental --noEmit
	if ($LASTEXITCODE -ne 0) {
		Write-Host '[drox-preflight] tsgo a echoue. Ship interrompu avant Electron.' -ForegroundColor Red
		exit $LASTEXITCODE
	}
} finally {
	Pop-Location
}

Write-Host '[drox-preflight] OK' -ForegroundColor Green
