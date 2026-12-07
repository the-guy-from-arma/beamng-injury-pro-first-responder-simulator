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
$replayName = 'beamngInjuryReplay.lua'
$luaNames = @($repairName, $replayName)
$names = $uiNames + $luaNames
$destinations = @{
    'app.js' = Join-Path $appFolder 'app.js'
    'app.html' = Join-Path $appFolder 'app.html'
    $repairName = Join-Path $userPath "lua/ge/extensions/$repairName"
    $replayName = Join-Path $userPath "lua/ge/extensions/$replayName"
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
foreach ($name in $luaNames) {
    $manifest.files[$name] = @{ wasLoose = Test-Path -LiteralPath $destinations[$name] -PathType Leaf }
    if ($manifest.files[$name].wasLoose) {
        $source[$name] = [IO.File]::ReadAllText($destinations[$name])
    }
}

$js = $source['app.js']
$js = $js.Replace('document.documentElement.appendChild(portalRoot);', 'document.body.appendChild(portalRoot);')
$js = [regex]::Replace($js, '(?ms)^      scope\.\$on\(''CrashInjuryCameraState'', function\(event, state\) \{.*?^      \}\);\r?\n', '')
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
$js = Replace-Once $js '      function buildCrashTrace(payload) {' '      function buildCrashTrace(payload, silent) {'
$traceLog = '(?m)^( {10}if \()(window\.bngApi [^\r\n]+\r?\n {12}JSON\.stringify\(''TRUE DV:)'
$js = [regex]::Replace($js, $traceLog, '$1!silent && $2')
$anchor = '      function handleIngestResult(result, impactStartMs) {'
$js = Replace-Once $js $anchor ($anchor + "`n        drawInjuryEffects(result);")
$anchor = '      function resetToIdle() {'
$js = Replace-Once $js $anchor ($anchor + "`n        resetVitalSigns();`n        clearStructureSnapshot();`n        clearInjuryEffectsReport();")
$anchor = '      function resetNow() {'
$js = Replace-Once $js $anchor ($anchor + "`n        activateSavedOccupants();`n        clearInjuryEffectsResponse();")
$anchor = '        if (id != null && currentVehId != null && id !== currentVehId) return;'
$js = Replace-Once $js $anchor '        if (staleInstance() || (id != null && currentVehId != null && Number(id) !== Number(currentVehId))) return;'
$anchor = "      scope.`$on('CrashInjuryProVehicleReset', resetNowFor);"
$js = Replace-Once $js $anchor ($anchor + "`n" + (Get-Asset 'repair-integration.js') + (Get-Asset 'hud-integration.js') +
    (Get-Asset 'report-integration.js') + (Get-Asset 'capture-history.js') + (Get-Asset 'vitals-integration.js') +
    (Get-Asset 'replay-integration.js') + (Get-Asset 'review-integration.js'))
$anchor = '      var simPaused = false;'
$js = Replace-Once $js $anchor ($anchor + "`n      var physicsPaused = false;")
$js = Replace-Once $js "        setSimPaused(running === false || running === 0 || running === 'false');" @'
        physicsPaused = running === false || running === 0 || running === 'false';
        syncInjuryPause();
'@
$anchor = "        recordForReplay('x', payload);"
$js = Replace-Once $js $anchor ("        if (skipInjuryReviewExposure(payload)) return;`n" + $anchor)
$anchor = "        recordForReplay('b', payload);"
$js = Replace-Once $js $anchor ("        if (scope.injuryReplayPlayback && !cipReplaying) return;`n" + $anchor)
$anchor = '        bufferQueue.push(payload);'
$js = Replace-Once $js $anchor ("        if (scope.injuryReplayPlayback) return;`n" + $anchor)
$anchor = '        if (!bufferQueue.length) return;'
$js = Replace-Once $js $anchor '        if (scope.injuryReviewPaused || !bufferQueue.length) return;'
$anchor = '        pendingProvisionalKnockoutMs = Date.now();'
$js = Replace-Once $js $anchor ("        if (scope.injuryReviewPaused) return;`n" + $anchor)
$anchor = '        if (report) startNewSequence(report);'
$js = Replace-Once $js $anchor '        if (report && !scope.injuryReplayPlayback) startNewSequence(report);'
$anchor = '          st.vehId = scope.vehicleInfo && scope.vehicleInfo.objID != null ? scope.vehicleInfo.objID : null;'
$js = Replace-Once $js $anchor ($anchor + "`n          rememberNativeCaptureSeed(st.vehId, st.seed);")
$ringingPattern = '(?ms)^      function loadRingingBuffer\(\).*?(?=^      function stopRingingTone\(\))'
if ([regex]::Matches($js, $ringingPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod tinnitus functions.'
}
$ringing = Get-Asset 'tinnitus-integration.js'
$js = [regex]::Replace($js, $ringingPattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $ringing + "`n" })
$js = [regex]::Replace($js, '(?m)^      var ringingAudioBuffer(?:LoadPromise)? = null;\r?\n', '')
$js = Replace-Once $js '          loadRingingBuffer();' '          unlockInjuryAudio();'
$js = Replace-Once $js '      var TINNITUS_HEAD_AIS_THRESHOLD = DIZZY_HEAD_AIS_THRESHOLD;' '      var TINNITUS_HEAD_AIS_THRESHOLD = 2;'
$js = Replace-Once $js '      var RINGING_TONE_PEAK_GAIN = 0.5;' '      var RINGING_TONE_PEAK_GAIN = 0.23;'
$js = Replace-Once $js '        if (headAis >= TINNITUS_HEAD_AIS_THRESHOLD && !tinnitusTriggeredThisSession) {' @'
        var ringingImpact = headAis >= TINNITUS_HEAD_AIS_THRESHOLD ||
          (sessionCrashPeakG >= 25 && flatInjuries.length > 0) ||
          flatInjuries.some(function (injury) { return injury.aisSeverity >= 3; });
        if (ringingImpact && !scope.deathFadeActive && !tinnitusTriggeredThisSession) {
'@
$js = Replace-Once $js '        var audio = state.dead ? { blur: 0, volumeMult: 0 } : computeAudioBlurAndVolume();' @'
        var inCabin = scope.injuryDriverView && scope.realisticMode && !scope.injuryReplayPlayback;
        if (!inCabin) state = { dead: false, unconscious: false };
        var audio = !inCabin ? { blur: 0, volumeMult: 1 } :
          (state.dead ? { blur: 0, volumeMult: 0 } : computeAudioBlurAndVolume());
'@
$js = [regex]::Replace($js, 'JSON\.stringify\((?:!scope\.inDriverCamera \|\| )?scope\.settings\.shakeOn === false', 'JSON.stringify(!scope.injuryDriverView || scope.settings.shakeOn === false')
$js = [regex]::Replace($js, '\((?:scope\.inDriverCamera && )?scope\.settings\.dynamicCamera \?', '(scope.injuryDriverView && scope.settings.dynamicCamera ?')
$js = $js.Replace('return scope.inDriverCamera && scope.realisticMode && (scope.deathFadeActive', 'return scope.injuryDriverView && scope.realisticMode && (scope.deathFadeActive')
if ($js.Contains("      scope.`$on('CrashEmergencyRadio',function(event,message){")) {
    $anchor = "      scope.`$on('CrashEmergencyRadio',function(event,message){"
    $js = Replace-Once $js $anchor ($anchor + "`n        if (scope.injuryReviewPaused || !scope.response.active || scope.response.incidentId !== message.incidentId) return;")
}
if ($js.Contains('      function updateResponseDashboard(){')) {
    $anchor = '      function updateResponseDashboard(){'
    $js = Replace-Once $js $anchor ($anchor + "`n        if (scope.injuryReviewPaused) return;")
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
$deathOverlayPattern = '(?m)^  <div class="cip-realistic-overlay cip-death-overlay"[^\r\n]*>'
if ([regex]::Matches($html, $deathOverlayPattern).Count -ne 1) { throw 'Unsupported fatal injury screen.' }
$deathOverlay = @'
  <div class="cip-realistic-overlay cip-death-overlay cip-active" role="dialog" aria-label="Fatality"
       ng-show="injuryDriverView && !injuryReplayPlayback && realisticMode && deathFadeActive && !deathScreenDismissed && !fullscreen && injuryEffectsInGame !== false">
'@
$html = [regex]::Replace($html, $deathOverlayPattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $deathOverlay })
$html = Replace-Once $html '    <div class="cip-death-text">{{ fatalInjuryText }}</div>' @'
    <div class="cip-death-text" role="alert"><strong>Fatality</strong><span>{{ fatalInjuryText }}</span></div>
'@
$html = [regex]::Replace($html, '(?m)^  <div ng-if="fullscreen" class="response-report-toolbar">.*</div>\r?\n', '')
$hudVitals = Get-Asset 'hud-vitals.html'
$replayPanel = Get-Asset 'replay-panel.html'
$miniReplay = $replayPanel.Replace('__REPLAY_CLASS__', 'injury-replay-mini').Replace('__REPLAY_SHOW__', '!fullscreen &amp;&amp; injuryReplay.mini')
$miniReplayButton = '    <button type="button" class="injury-replay-toggle" ng-if="!fullscreen" ng-click="toggleInjuryReplayMini()" ng-attr-aria-expanded="{{!!injuryReplay.mini}}">{{ injuryReplay.mini ? "Hide replay controls" : "Replay" }}</button>' + "`n"
$responsePanel = '  <section class="cip-response" ng-if="!fullscreen">'
if ($html.Contains($responsePanel)) {
    $html = Replace-Once $html $responsePanel ($responsePanel + "`n" + $miniReplayButton + $miniReplay + $hudVitals)
} else {
    $html = Replace-Once $html '  <div class="cip-body-row">' ($miniReplayButton + $miniReplay + $hudVitals + '  <div class="cip-body-row">')
}
$anchor = '  <div class="cip-body-row">'
$html = Replace-Once $html $anchor ((Get-Asset 'report-toolbar.html') + $anchor)
$reportPanelPattern = '(?m)^    <div class="cip-report-panel" ng-if="([^"]+)">'
if ([regex]::Matches($html, $reportPanelPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod report layout.'
}
$reportPages = (Get-Asset 'report-overview.html') + (Get-Asset 'report-vitals.html') +
    (Get-Asset 'report-finances.html') + (Get-Asset 'report-reconstruction.html') +
    $replayPanel.Replace('__REPLAY_CLASS__', 'injury-replay-full').Replace('__REPLAY_SHOW__', 'fullscreen &amp;&amp; injuryReport.tab === &quot;replay&quot;')
$html = [regex]::Replace($html, $reportPanelPattern,
    [System.Text.RegularExpressions.MatchEvaluator]{
        param($match)
        $reportPages + '    <div class="cip-report-panel" ng-if="(' + $match.Groups[1].Value +
            ') &amp;&amp; !fullscreen">'
    })
$html = "<!-- $marker -->`n<style>`n" + (Get-Asset 'panels.css') + "</style>`n" + $html
$modules = [ordered]@{
    'effects.js' = 'BeamNGInjuryEffects'
    'driver-hud.js' = 'BeamNGInjuryDriverHud'
    'report-costs.js' = 'BeamNGInjuryReportCosts'
    'report-reconstruction.js' = 'BeamNGInjuryReconstruction'
    'report-vitals.js' = 'BeamNGInjuryVitals'
}
$moduleCode = foreach ($file in $modules.Keys) {
    $api = $modules[$file]
    $js = $js.Replace("window.$api", "injuryModules.$api")
    $browserModule = Replace-Once (Get-Asset $file) "if (typeof module !== 'undefined' && module.exports) module.exports = api;" ''
    Replace-Once $browserModule "else root.$api = api;" "injuryModules.$api = api;"
}
$js = "// $marker`n;(function () {`n  var injuryModules = {};`n" + ($moduleCode -join "`n") + "`n" + $js + "`n})();`n"
$modified = @{ 'app.js' = $js; 'app.html' = $html }
foreach ($name in $luaNames) { $modified[$name] = Get-Asset $name }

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
