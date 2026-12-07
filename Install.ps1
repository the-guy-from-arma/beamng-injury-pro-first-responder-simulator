[CmdletBinding()]
param(
    [string] $UserFolder = (Join-Path $env:LOCALAPPDATA 'BeamNG/BeamNG.drive/current'),
    [string] $BaseArchive,
    [switch] $EnableGraphicEffects,
    [switch] $Uninstall
)

$ErrorActionPreference = 'Stop'
$userPath = (Resolve-Path -LiteralPath $UserFolder).Path
if (!(Test-Path -LiteralPath (Join-Path $userPath 'mods') -PathType Container)) {
    throw 'Select the active BeamNG user folder containing the mods directory.'
}
$appRelative = 'ui/modules/apps/CrashInjuryPro'
$appFolder = Join-Path $userPath $appRelative
$backupFolder = Join-Path $userPath 'injury-effects-backup'
$manifestPath = Join-Path $backupFolder 'install.json'
$uiNames = @('app.js', 'app.html')
$repairName = 'beamngInjuryRepair.lua'
$names = $uiNames + $repairName
$destinations = @{
    'app.js' = Join-Path $appFolder 'app.js'
    'app.html' = Join-Path $appFolder 'app.html'
    $repairName = Join-Path $userPath "lua/ge/extensions/$repairName"
}
$marker = 'BEAMNG_INJURY_EFFECTS_V1'

function Get-Hash([string] $Path) {
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Update-Text([string] $Path, [string] $Value) {
    $temporary = Join-Path (Split-Path -Parent $Path) ([IO.Path]::GetRandomFileName())
    try {
        [IO.File]::WriteAllText($temporary, $Value, [Text.UTF8Encoding]::new($false))
        if (Test-Path -LiteralPath $Path) {
            [IO.File]::Replace($temporary, $Path, [NullString]::Value)
        } else {
            [IO.File]::Move($temporary, $Path)
        }
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

function Replace-Once([string] $Text, [string] $Before, [string] $After) {
    $index = $Text.IndexOf($Before, [StringComparison]::Ordinal)
    if ($index -lt 0 -or $Text.IndexOf($Before, $index + $Before.Length, [StringComparison]::Ordinal) -ge 0) {
        throw "Unsupported Injury Mod files. Expected exactly one occurrence of: $Before"
    }
    $Text.Remove($index, $Before.Length).Insert($index, $After)
}

function Get-Asset([string] $Name) {
    [IO.File]::ReadAllText((Join-Path $PSScriptRoot "src/$Name")).TrimEnd() + "`n"
}

if ($Uninstall) {
    if (!(Test-Path -LiteralPath $manifestPath)) { throw 'No Injury Effects installation backup was found.' }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    $installedNames = @($names | Where-Object { $manifest.files.$_ })
    foreach ($name in $installedNames) {
        $path = $destinations[$name]
        $file = $manifest.files.$name
        if (!$file -or !(Test-Path -LiteralPath $path) -or (Get-Hash $path) -ne $file.installedHash) {
            throw "The installed $name changed. The backup is still available under $backupFolder."
        }
        if ($file.wasLoose -and !(Test-Path -LiteralPath (Join-Path $backupFolder $name))) {
            throw "The backup of $name is missing."
        }
    }
    foreach ($name in $installedNames) {
        $path = $destinations[$name]
        if ($manifest.files.$name.wasLoose) {
            Update-Text $path ([IO.File]::ReadAllText((Join-Path $backupFolder $name)))
        } else {
            Remove-Item -LiteralPath $path
        }
    }
    Remove-Item -LiteralPath $manifestPath
    'Injury Effects removed. Restart BeamNG to unload the repair integration.'
    return
}

if (Test-Path -LiteralPath $manifestPath) {
    throw 'Injury Effects is installed. Use -Uninstall before installing this version.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$source = @{}
$manifest = @{ files = @{} }
$archive = $null
try {
    foreach ($name in $uiNames) {
        $path = $destinations[$name]
        $wasLoose = Test-Path -LiteralPath $path -PathType Leaf
        $manifest.files[$name] = @{ wasLoose = $wasLoose }
        if ($wasLoose) {
            $source[$name] = [IO.File]::ReadAllText($path)
            continue
        }
        if (!$archive) {
            if (!$BaseArchive) {
                $candidates = @(Get-ChildItem -LiteralPath (Join-Path $userPath 'mods') -Filter '*.zip' -File -Recurse |
                    Where-Object Name -Match '(injury.*mod|crash.*injury)')
                if ($candidates.Count -ne 1) {
                    throw 'Supply the ZIP downloaded from Pityxa with -BaseArchive.'
                }
                $BaseArchive = $candidates[0].FullName
            }
            $archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $BaseArchive).Path)
        }
        $entry = $archive.GetEntry("$appRelative/$name")
        if (!$entry -or $entry.Length -gt 8MB) { throw "The base ZIP is missing a supported $name." }
        $reader = [IO.StreamReader]::new($entry.Open())
        try { $source[$name] = $reader.ReadToEnd() } finally { $reader.Dispose() }
    }
} finally {
    if ($archive) { $archive.Dispose() }
}

if ($uiNames | Where-Object { $source[$_].Contains($marker) }) {
    throw 'The injury files already include Injury Effects. Restore the unpatched base files first.'
}
$manifest.files[$repairName] = @{ wasLoose = Test-Path -LiteralPath $destinations[$repairName] -PathType Leaf }
if ($manifest.files[$repairName].wasLoose) {
    $source[$repairName] = [IO.File]::ReadAllText($destinations[$repairName])
}

$js = $source['app.js']
$js = $js.Replace('document.documentElement.appendChild(portalRoot);', 'document.body.appendChild(portalRoot);')
$enabled = $EnableGraphicEffects.IsPresent.ToString().ToLowerInvariant()
$include = (Get-Asset 'integration.js').Replace('__INJURY_EFFECTS_DEFAULT__', $enabled)
$anchor = '      function currentOccupant() {'
$js = Replace-Once $js $anchor ($include + "`n" + $anchor)
$driverPattern = '(?m)(^      function currentOccupant\(\) \{\r?\n        return \{\r?\n          )massKg: [^\r\n]+(\r?\n          )age: [^\r\n]+'
$passengerPattern = '(?m)(^      function occupantForSeat\(def\) \{\r?\n        var tier = [^\r\n]+\r?\n        return \{\r?\n          )massKg: [^\r\n]+(\r?\n          )age: [^\r\n]+'
if ([regex]::Matches($js,$driverPattern).Count -ne 1 -or [regex]::Matches($js,$passengerPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod occupant schema.'
}
$js = [regex]::Replace($js, $driverPattern, '$1massKg: activeOccupants.driver.massKg,$2age: activeOccupants.driver.age,')
$js = [regex]::Replace($js, $passengerPattern, '$1massKg: activeOccupants[def.key].massKg,$2age: activeOccupants[def.key].age,')

$anchor = '      function updateRealisticOverlay(report, flatInjuries) {'
$js = Replace-Once $js $anchor ($anchor + "`n        updateInjuryPulse(report);")
$anchor = '      function handleIngestResult(result, impactStartMs) {'
$js = Replace-Once $js $anchor ($anchor + "`n        drawInjuryEffects(result);")
$anchor = '      function resetToIdle() {'
$js = Replace-Once $js $anchor ($anchor + "`n        clearInjuryEffectsReport();")
$anchor = '      function resetNow() {'
$js = Replace-Once $js $anchor ($anchor + "`n        activateSavedOccupants();`n        clearInjuryEffectsResponse();")
$anchor = '        if (id != null && currentVehId != null && id !== currentVehId) return;'
$js = Replace-Once $js $anchor '        if (staleInstance() || (id != null && currentVehId != null && Number(id) !== Number(currentVehId))) return;'
$anchor = "      scope.`$on('CrashInjuryProVehicleReset', resetNowFor);"
$js = Replace-Once $js $anchor ($anchor + "`n" + (Get-Asset 'repair-integration.js') + (Get-Asset 'hud-integration.js'))
$ringingPattern = '(?ms)^      function startRingingTone\(\).*?(?=^      function stopRingingTone\(\))'
if ([regex]::Matches($js, $ringingPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod tinnitus functions.'
}
$ringing = Get-Asset 'tinnitus-integration.js'
$js = [regex]::Replace($js, $ringingPattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $ringing + "`n" })
$js = $js.Replace('      // Tinnitus is disabled for every crash; retain only the soft death monitor.', '')
$anchor = '      function stopRingingTone() {'
$js = Replace-Once $js $anchor ($anchor + "`n        tinnitusLoad = null;")
if ($js.Contains("      scope.`$on('CrashEmergencyRadio',function(event,message){")) {
    $anchor = "      scope.`$on('CrashEmergencyRadio',function(event,message){"
    $js = Replace-Once $js $anchor ($anchor + "`n        if (!scope.response.active || scope.response.incidentId !== message.incidentId) return;")
}

$html = $source['app.html']
$occupants = Get-Asset 'occupant-fields.html'
if ($html.Contains('<div class="cip-test-profiles">')) {
    $oldProfiles = '(?s)      <div class="cip-test-profiles">.*?(        <details><summary>Injury evidence and limits</summary>)'
    if ([regex]::Matches($html, $oldProfiles).Count -ne 1) {
        throw 'Unsupported Injury Mod preset layout.'
    }
    $html = [regex]::Replace($html, $oldProfiles,
        [System.Text.RegularExpressions.MatchEvaluator]{
            param($match)
            $occupants + '      <div class="cip-occupant-evidence">' + "`n" + $match.Groups[1].Value
        })
} else {
    $anchor = '      <div class="cip-seat-car">'
    $html = Replace-Once $html $anchor ($occupants + $anchor)
}
$settingsHeaderPattern = '(?ms)^      <div class="cip-settings-header">.*?^      </div>'
if ([regex]::Matches($html, $settingsHeaderPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod settings header.'
}
$graphicsFields = Get-Asset 'graphics-fields.html'
$html = [regex]::Replace($html, $settingsHeaderPattern,
    [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $match.Value + "`n" + $graphicsFields })
$html = "<!-- $marker -->`n<style>`n" + (Get-Asset 'panels.css') + "</style>`n" + $html
$js = "// $marker`n" + (Get-Asset 'effects.js') + (Get-Asset 'driver-hud.js') + "`n" + $js
$modified = @{ 'app.js' = $js; 'app.html' = $html; $repairName = Get-Asset $repairName }

[void][IO.Directory]::CreateDirectory($appFolder)
[void][IO.Directory]::CreateDirectory($backupFolder)
foreach ($name in $names) {
    $path = $destinations[$name]
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path))
    if ($manifest.files[$name].wasLoose) {
        Copy-Item -LiteralPath $path -Destination (Join-Path $backupFolder $name) -Force
    }
}

$written = @()
try {
    foreach ($name in $names) {
        $path = $destinations[$name]
        Update-Text $path $modified[$name]
        $written += $name
        $manifest.files[$name].installedHash = Get-Hash $path
    }
    Update-Text $manifestPath (ConvertTo-Json -InputObject $manifest -Depth 5)
} catch {
    foreach ($name in $written) {
        $path = $destinations[$name]
        if ($manifest.files[$name].wasLoose) { Update-Text $path $source[$name] }
        else { Remove-Item -LiteralPath $path }
    }
    throw
}
'Injury Effects installed. Reload the BeamNG UI with F5 from Freeroam.'
