[CmdletBinding()]
param(
    [string] $UserFolder = (Join-Path $env:LOCALAPPDATA 'BeamNG/BeamNG.drive/current'),
    [string] $BaseArchive,
    [Alias('BlueLineAudioFolder')] [string] $RadioAudioFolder,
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
$passengerName = 'injuryPassengerModels.lua'
$passengerAssetsName = 'injurypro-passengers.zip'
$replayName = 'beamngInjuryReplay.lua'
$responseName = 'crashEmergencyResponse.lua'
$patientCareName = 'crashPatientCare.lua'
$medicalName = 'crashMedicalInterventions.lua'
$mouseName = 'crashSceneMouse.lua'
$fleetName = 'crashEmergencyFleet.lua'
$sceneName = 'crashSceneCommand.lua'
$laneGeometryName = 'crashLaneGeometry.lua'
$laneControlName = 'crashLaneControl.lua'
$trafficDetourName = 'crashTrafficDetour.lua'
$trafficPlanName = 'crashTrafficPlan.lua'
$sceneCameraName = 'injurySceneCamera.lua'
$captureName = 'crashInjuryProCapture.lua'
$captureRelative = "lua/vehicle/extensions/auto/$captureName"
$radioName = 'crashSceneRadio.lua'
$secondaryName = 'crashSecondaryPatients.lua'
$vehicleContactsName = 'crashVehicleContacts.lua'
$contactName = 'crashOtherVehicleCapture.lua'
$luaNames = @($radioName, $secondaryName, $vehicleContactsName, $contactName, $medicalName, $mouseName, $repairName,
    $passengerName, $replayName, $responseName, $patientCareName, $fleetName, $sceneName, $sceneCameraName,
    $laneGeometryName, $laneControlName, $trafficDetourName, $trafficPlanName)
$brandName = 'thunderlink-mark.png'
$names = $uiNames + $luaNames
$voiceFiles = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'radio/thunderlink-radio.json') | ConvertFrom-Json -AsHashtable
$extraVoiceFiles = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'radio/thunderlink-ems.json') | ConvertFrom-Json -AsHashtable
$recordedVoiceNames = @($voiceFiles.Keys) + @($extraVoiceFiles.Keys)
$knownVoiceFiles = $recordedVoiceNames + @($recordedVoiceNames -replace '^thunderlink_', 'blueline_') +
    @('blueline_crash_two.wav', 'blueline_ambulance.wav', 'blueline_fire.wav',
      'blueline_on_scene.wav', 'blueline_police.wav', 'blueline_responding.wav', 'blueline_arrival_confirmed.wav')
$sceneVoiceLines = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'src/scene-voice.json') | ConvertFrom-Json -AsHashtable
$generatedAudioNames = @($sceneVoiceLines.Keys | ForEach-Object { "$_.wav" }) + @('ems_death_tone.wav', 'ems_dispatch_tones.wav')
$destinations = @{
    'app.js' = Join-Path $appFolder 'app.js'
    'app.html' = Join-Path $appFolder 'app.html'
    $radioName = Join-Path $userPath "lua/ge/extensions/$radioName"
    $secondaryName = Join-Path $userPath "lua/ge/extensions/$secondaryName"
    $vehicleContactsName = Join-Path $userPath "lua/ge/extensions/$vehicleContactsName"
    $contactName = Join-Path $userPath "lua/vehicle/extensions/auto/$contactName"
    $repairName = Join-Path $userPath "lua/ge/extensions/$repairName"
    $passengerName = Join-Path $userPath "lua/ge/extensions/$passengerName"
    $passengerAssetsName = Join-Path $userPath "mods/$passengerAssetsName"
    $replayName = Join-Path $userPath "lua/ge/extensions/$replayName"
    $responseName = Join-Path $userPath "lua/ge/extensions/$responseName"
    $medicalName = Join-Path $userPath "lua/ge/extensions/$medicalName"
    $mouseName = Join-Path $userPath "lua/ge/extensions/$mouseName"
    $patientCareName = Join-Path $userPath "lua/ge/extensions/$patientCareName"
    $fleetName = Join-Path $userPath "lua/ge/extensions/$fleetName"
    $sceneName = Join-Path $userPath "lua/ge/extensions/$sceneName"
    $laneGeometryName = Join-Path $userPath "lua/ge/extensions/$laneGeometryName"
    $laneControlName = Join-Path $userPath "lua/ge/extensions/$laneControlName"
    $trafficDetourName = Join-Path $userPath "lua/ge/extensions/$trafficDetourName"
    $trafficPlanName = Join-Path $userPath "lua/ge/extensions/$trafficPlanName"
    $sceneCameraName = Join-Path $userPath "lua/ge/extensions/core/cameraModes/$sceneCameraName"
    $captureName = Join-Path $userPath $captureRelative
    $brandName = Join-Path $appFolder "brand/$brandName"
}
foreach ($name in ($knownVoiceFiles + $generatedAudioNames)) {
    $destinations[$name] = Join-Path $appFolder "audio/dispatch/$name"
}
$marker = 'BEAMNG_INJURY_EFFECTS_V1'

function Get-Hash([string] $Path) {
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Update-File([string] $Path, [byte[]] $Value) {
    $temporary = Join-Path (Split-Path -Parent $Path) ([IO.Path]::GetRandomFileName())
    try {
        [IO.File]::WriteAllBytes($temporary, $Value)
        if (Test-Path -LiteralPath $Path) {
            [IO.File]::Replace($temporary, $Path, [NullString]::Value)
        } else {
            [IO.File]::Move($temporary, $Path)
        }
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

function Update-Text([string] $Path, [string] $Value) {
    Update-File $Path ([Text.Encoding]::UTF8.GetBytes($Value))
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

function New-InjuryTone([bool] $Dispatch) {
    $stream = [IO.MemoryStream]::new()
    $writer = [IO.BinaryWriter]::new($stream)
    try {
        $rate = 16000
        $length = if ($Dispatch) { 14400 } else { 52000 }
        $writer.Write([byte[]][Text.Encoding]::ASCII.GetBytes('RIFF'))
        $writer.Write([int](36 + 2 * $length))
        $writer.Write([byte[]][Text.Encoding]::ASCII.GetBytes('WAVEfmt '))
        $writer.Write([int]16)
        $writer.Write([int16]1)
        $writer.Write([int16]1)
        $writer.Write([int]$rate)
        $writer.Write([int](2 * $rate))
        $writer.Write([int16]2)
        $writer.Write([int16]16)
        $writer.Write([byte[]][Text.Encoding]::ASCII.GetBytes('data'))
        $writer.Write([int](2 * $length))
        for ($sample = 0; $sample -lt $length; $sample++) {
            $t = $sample / $rate
            if ($Dispatch) {
                $frequency = if ($t -lt .45) { 520 } else { 650 }
                $edge = $t % .45
                $gain = [Math]::Max(0, [Math]::Min(1, [Math]::Min($edge / .03, (.39 - $edge) / .05)))
            } else {
                $frequency = 620
                $gain = [Math]::Max(0, [Math]::Min(1, [Math]::Min($t / .08, (3.2 - $t) / .5)))
            }
            $writer.Write([int16](10500 * $gain * [Math]::Sin(2 * [Math]::PI * $frequency * $t)))
        }
        return ,$stream.ToArray()
    } finally { $writer.Dispose() }
}

if ($Uninstall) {
    if (!(Test-Path -LiteralPath $manifestPath)) { throw 'No Injury Effects installation backup was found.' }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    $installedNames = @(($names + $captureName + $brandName + $passengerAssetsName + $knownVoiceFiles + $generatedAudioNames) | Where-Object { $manifest.files.$_ })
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
$capture = $null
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
    $captureLoose = Test-Path -LiteralPath $destinations[$captureName] -PathType Leaf
    if ($captureLoose) {
        $capture = [IO.File]::ReadAllText($destinations[$captureName])
    } else {
        if (!$archive -and $BaseArchive) {
            $archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $BaseArchive).Path)
        }
        if ($archive) {
            $entry = $archive.GetEntry($captureRelative)
            if ($entry -and $entry.Length -le 1MB) {
                $reader = [IO.StreamReader]::new($entry.Open())
                try { $capture = $reader.ReadToEnd() } finally { $reader.Dispose() }
            }
        }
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

$audio = @{}
if ($RadioAudioFolder) {
    $voiceRoot = (Resolve-Path -LiteralPath $RadioAudioFolder).Path
    foreach ($name in $extraVoiceFiles.Keys) {
        if (Test-Path -LiteralPath (Join-Path $voiceRoot $extraVoiceFiles[$name]) -PathType Leaf) {
            $voiceFiles[$name] = $extraVoiceFiles[$name]
        }
    }
    foreach ($name in $voiceFiles.Keys) {
        if (Test-Path -LiteralPath $destinations[$name]) { throw "A local scanner file already exists at $($destinations[$name])." }
        $file = Get-Item -LiteralPath (Join-Path $voiceRoot $voiceFiles[$name])
        if ($file.PSIsContainer -or $file.Length -lt 44 -or $file.Length -gt 4MB) {
            throw "Invalid radio WAV file: $($file.FullName)"
        }
        [byte[]] $clip = [IO.File]::ReadAllBytes($file.FullName)
        if ([Text.Encoding]::ASCII.GetString($clip, 0, 4) -ne 'RIFF' -or [Text.Encoding]::ASCII.GetString($clip, 8, 4) -ne 'WAVE') {
            throw "Invalid radio WAV header: $($file.FullName)"
        }
        $audio[$name] = $clip
    }
}
$audio['ems_death_tone.wav'] = New-InjuryTone $false
$audio['ems_dispatch_tones.wav'] = New-InjuryTone $true
$hasSceneVoice = $false
try {
    Add-Type -AssemblyName System.Speech
    $speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
    try {
        $speaker.Rate = 1
        foreach ($line in $sceneVoiceLines.GetEnumerator()) {
            $wave = [IO.MemoryStream]::new()
            try {
                $speaker.SetOutputToWaveStream($wave)
                $speaker.Speak($line.Value)
                $speaker.SetOutputToNull()
                $audio[$line.Key + '.wav'] = $wave.ToArray()
            } finally { $wave.Dispose() }
        }
        $hasSceneVoice = $true
    } finally { $speaker.Dispose() }
} catch {
    Write-Warning 'Windows speech voices are unavailable. Local recordings and monitor tones can still be used.'
}
$assets = $audio.Clone()
$assets[$brandName] = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot "src/$brandName"))
$assets[$passengerAssetsName] = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot "src/$passengerAssetsName"))
foreach ($name in $assets.Keys) {
    if (Test-Path -LiteralPath $destinations[$name]) { throw "A managed asset already exists at $($destinations[$name])." }
    $manifest.files[$name] = @{ wasLoose = $false }
}
$names += @($assets.Keys)
$js = $js.Replace('document.documentElement.appendChild(portalRoot);', 'document.body.appendChild(portalRoot);')
$js = [regex]::Replace($js, "(appRootEl\.querySelectorAll\(')(\.cip-realistic-overlay)", '$1.injury-ems-backdrop, .injury-command, .injury-dispatch-shade, .injury-gm-world, $2')
$js = [regex]::Replace($js, '(?ms)^      scope\.\$on\(''CrashInjuryCameraState'', function\(event, state\) \{.*?^      \}\);\r?\n', '')
$enabled = $EnableGraphicEffects.IsPresent.ToString().ToLowerInvariant()
$include = (Get-Asset 'integration.js').Replace('__INJURY_EFFECTS_DEFAULT__', $enabled)
$reportAccess = [regex]::Match($js, '(?ms)^      scope.toggleFullscreen = function \(\) \{.*?(?=^      scope.dismissDeathScreen =)')
if (!$reportAccess.Success) { throw 'Unsupported Injury Mod crash report controls.' }
$js = Replace-Once $js $reportAccess.Value ((Get-Asset 'report-saved-monitor.js') + "`n" + (Get-Asset 'report-access.js'))
$fullscreenEscape = [regex]::Match($js, '(?m)^        if \(!scope\.fullscreen\) return;\r?\n        scope\.fullscreen = false;\r?\n        applyFullscreenDom\(false\);')
if (!$fullscreenEscape.Success) { throw 'Unsupported Injury Mod fullscreen Escape handler.' }
$js = Replace-Once $js $fullscreenEscape.Value "        if (!scope.fullscreen) return;`n        setFullReportOpen(false);"
$js = Replace-Once $js '      function paintReportFigures() {' "      function paintReportFigures() {`n        paintSavedReportFigures();"
$js = Replace-Once $js '      function bodyFigureSvgFor(ns) {' '      function bodyFigureSvgFor(ns, side) {'
$js = Replace-Once $js "if (seatSideForNs(ns) === 'left')" "if ((side || seatSideForNs(ns)) === 'left')"
$legacyReportOpen = [regex]::Match($js, '(?ms)^      scope.openReport = function \(\) \{.*?^      \};\r?\n')
if (!$legacyReportOpen.Success) { throw 'Unsupported Injury Mod crash report entry point.' }
$js = Replace-Once $js $legacyReportOpen.Value ''
$anchor = '      function currentOccupant() {'
$js = Replace-Once $js $anchor ($include + "`n" + $anchor)
$anchor = '      var FRONT_ROW_RESTRAINTS = '
$js = Replace-Once $js $anchor ((Get-Asset 'cabin-seats.js') + "`n" + $anchor)
$js = Replace-Once $js "return def.row === 'rear' ? REAR_ROW_RESTRAINTS : FRONT_ROW_RESTRAINTS;" "return def.cabinSeat || def.row === 'rear' ? REAR_ROW_RESTRAINTS : FRONT_ROW_RESTRAINTS;"
$js = Replace-Once $js "return seatDefByKey(key).row === 'front' && vehicleHasAirbags();" "return !seatDefByKey(key).cabinSeat && seatDefByKey(key).row === 'front' && vehicleHasAirbags();"
$js = Replace-Once $js "return e.airbag && seatDefByKey(key).row === 'front' ? 'beltedAirbag' : 'beltedOnly';" "return e.airbag && !seatDefByKey(key).cabinSeat && seatDefByKey(key).row === 'front' ? 'beltedAirbag' : 'beltedOnly';"
$js = Replace-Once $js "          ['driver', 'frontRight', 'rearLeft', 'rearRight'].forEach(syncTierFromGear);" @'
          SEAT_DEFS.forEach(function (def) {
            if (def.cabinSeat) ensureCabinSeatSettings(def.key);
            syncTierFromGear(def.key);
          });
'@
$js = Replace-Once $js "        if (seatOverride[key]) return true;" "        if (scope.injuryCabinLayout) return !!seatDef(key);`n        if (seatOverride[key]) return true;"
$js = Replace-Once $js '        return !!(entry && entry.occupied);' "        var def = seatDef(key);`n        return !!((def && def.stockOccupant) || (entry && entry.occupied));"
$js = Replace-Once $js "      scope.toggleSeatOccupied = function (key) {`n        if (key === 'driver') return;" "      scope.toggleSeatOccupied = function (key) {`n        if (key === 'driver' || !seatDef(key) || seatDef(key).stockOccupant) return;"
$js = Replace-Once $js "        var x = (def.side === 'right' ? 1 : -1) * SEAT_OFFSET_LATERAL_M;" "        var x = (def.side === 'right' ? 1 : def.side === 'center' ? 0 : -1) * SEAT_OFFSET_LATERAL_M;"
$js = Replace-Once $js "        return { x: x, y: (def.row === 'front' ? 1 : -1) * SEAT_OFFSET_LONGITUDINAL_M };" "        return { x: x, y: (def.cabinSeat ? def.longitudinal : (def.row === 'front' ? 1 : -1)) * SEAT_OFFSET_LONGITUDINAL_M };"
$vehicleInfoHandler = [regex]::Match($js, '(?ms)^      scope\.\$on\(''CrashInjuryProVehicleInfo'', function \(event, info\) \{.*?^      \}\);')
if (!$vehicleInfoHandler.Success) { throw 'Unsupported Injury Mod vehicle information handler.' }
$updatedVehicleInfo = $vehicleInfoHandler.Value.Replace('scope.$evalAsync(function () {', 'withCabinSeats(info, function (updatedInfo) { scope.$evalAsync(function () {').Replace('          scope.vehicleInfo = info || null;', "          info = updatedInfo;`n          applyCabinSeats(info);`n          scope.vehicleInfo = info || null;")
$updatedVehicleInfo = [regex]::Replace($updatedVehicleInfo, '(?m)^        \}\);$', '        }); });')
$js = Replace-Once $js $vehicleInfoHandler.Value $updatedVehicleInfo
$driverPattern = '(?m)(^      function currentOccupant\(\) \{\r?\n        return \{\r?\n          )massKg: [^\r\n]+(\r?\n          )age: [^\r\n]+'
$passengerPattern = '(?m)(^      function occupantForSeat\(def\) \{\r?\n        var tier = [^\r\n]+\r?\n        return \{\r?\n          )massKg: [^\r\n]+(\r?\n          )age: [^\r\n]+'
if ([regex]::Matches($js,$driverPattern).Count -ne 1 -or [regex]::Matches($js,$passengerPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod occupant schema.'
}
$js = [regex]::Replace($js, $driverPattern, '$1massKg: activeOccupants.driver.massKg,$2age: activeOccupants.driver.age,')
$js = [regex]::Replace($js, $passengerPattern, '$1massKg: activeOccupants[def.key].massKg,$2age: activeOccupants[def.key].age,')

$anchor = '        var next = P.progressPatient(base, all, state, {'
$vitalsProgress = @'
        var impact = state.impact;
        if (result && !aftermathBuffer && result.events.length) {
          var impactPeakG = tracePeakG(trace) * exposure.scalar;
          if (impactPeakG > 6) impact = { peakG: impactPeakG, atS: totalElapsedS };
        }
        var vitalsModel = injuryModules.BeamNGInjuryVitals;
        var appliedEmsCare = emsCareFor(seat.key);
        var woundScale = state.dead ? 0 : bleedElapsedScale(all);
        var breathingSeverity = vitalsModel.respiratorySeverity(all);
        var respiratoryTime = state.respiratoryTime || 0;
        var heart = vitalsModel.circulation({
          condition: conditionView(base.systemicEffects, all, state.dead),
          bloodLostMl: state.bloodLostM3 * 1000000, impact: impact, dead: state.dead, fieldCare: appliedEmsCare,
          breathingReserve: vitalsModel.respiratoryReserve(breathingSeverity, respiratoryTime)
        }, occupant, totalElapsedS - elapsedS / 2);
        var bleedRateScale = woundScale * heart.flowScale;
'@
$js = Replace-Once $js $anchor ($vitalsProgress + "`n" + $anchor)
$js = Replace-Once $js '          elapsedS: elapsedS * bleedElapsedScale(all), massKg: occupant.massKg,' '          elapsedS: elapsedS * bleedRateScale, massKg: occupant.massKg,'
$js = Replace-Once $js '          externalBleedingControlled: !!clock.externalBleedingControlled,' '          externalBleedingControlled: !!clock.externalBleedingControlled || appliedEmsCare.bleeding === true,'
$anchor = '        var progressed = applyProgressiveDeterioration(next.report, all, totalElapsedS,'
$emsProgress = @'
        next.state.impact = impact;
        next.state.emsNeeds = emsInjuryNeeds(all);
        var respiratoryScale = appliedEmsCare.ventilation ? .29 : appliedEmsCare.breathing ? .45 : appliedEmsCare.oxygen ? .85 : 1;
        next.state.respiratoryTime = respiratoryTime + (breathingSeverity && !state.dead ? elapsedS * respiratoryScale : 0);
        next.state.breathingReserve = vitalsModel.respiratoryReserve(breathingSeverity, next.state.respiratoryTime);
'@
$js = Replace-Once $js $anchor ($emsProgress + "`n" + $anchor)
$js = Replace-Once $js '      var BREATHING_FAILURE_SECONDS = 420;' ''
$reserveBlock = [regex]::Match($js, '(?ms)^      function deteriorationReserves\(injuries, totalElapsedS\) \{.*?(?=^        var head = 1;)')
if (!$reserveBlock.Success) { throw 'Unsupported injury deterioration schema.' }
$js = Replace-Once $js $reserveBlock.Value @'
      function deteriorationReserves(injuries, totalElapsedS, breathingReserve) {
        var elapsed = Math.max(0, totalElapsedS || 0);
        var worstHead = injuries.reduce(function (worst, injury) {
          return injury && injury.region === 'head' ? Math.max(worst, injury.aisSeverity || 0) : worst;
        }, 0);
        var breathing = Number.isFinite(breathingReserve) ? breathingReserve : 1;

'@
$js = Replace-Once $js '        var reserves = deteriorationReserves(injuries, totalElapsedS);' '        var reserves = deteriorationReserves(injuries, totalElapsedS, patient && patient.breathingReserve);'
$js = Replace-Once $js 'return "Can''t breathe";' "return 'Laboured breathing';"
$js = Replace-Once $js '      scope.realisticMode = false;' @'
      var realisticModeKey = 'cipRealisticMode.v1';
      scope.realisticMode = injuryEffectsApi.readPreference(injuryEffectsStorage, realisticModeKey, true) !== false;
'@
$js = Replace-Once $js '        scope.realisticMode = !scope.realisticMode;' @'
        scope.realisticMode = !scope.realisticMode;
        injuryEffectsApi.savePreference(injuryEffectsStorage, realisticModeKey, scope.realisticMode);
'@
$js = Replace-Once $js "      loadPersistedSettings();`n`n      sendRealisticModeEnabledToGE();" @'
      loadPersistedSettings();
      if (scope.realisticMode) startRealisticEffectsTicker();
      sendRealisticModeEnabledToGE();
'@
$js = Replace-Once $js '          bleedMlMin: next.bleedingRateM3S * 60000000, exposure: exposure,' @'
          bleedMlMin: next.bleedingRateM3S * 60000000,
          bloodLossMlMin: next.state.dead ? 0 : next.bleedingRateM3S * bleedRateScale * 60000000,
          exposure: exposure,
'@
$anchor = '        scope.patientBleedMlMin = outcome.bleedMlMin;'
$js = Replace-Once $js $anchor ($anchor + "`n        scope.patientBloodLossMlMin = outcome.bloodLossMlMin;")
$js = Replace-Once $js '        scope.patientBloodLostMl = scope.patientBleedMlMin = 0;' '        scope.patientBloodLostMl = scope.patientBleedMlMin = scope.patientBloodLossMlMin = 0;'
$anchor = '              bloodLostMl: scope.patientBloodLostMl || 0,'
$js = Replace-Once $js $anchor ($anchor + "`n              bloodLossMlMin: scope.patientBloodLossMlMin || 0,`n              impact: patientState.impact,`n              fieldCare: emsCareFor(def.key),`n              patientElapsedS: patientTotalElapsedS,`n              breathingReserve: patientState.breathingReserve,")
$anchor = '            bloodLostMl: rec.patient ? (rec.patient.bloodLostM3 || 0) * 1000000 : 0,'
$js = Replace-Once $js $anchor ($anchor + "`n            bloodLossMlMin: rec.bloodLossMlMin || 0,`n            impact: rec.patient && rec.patient.impact,`n            fieldCare: emsCareFor(def.key),`n            patientElapsedS: rec.totalElapsedS || 0,`n            breathingReserve: rec.patient && rec.patient.breathingReserve,")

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
    (Get-Asset 'replay-integration.js') + (Get-Asset 'review-integration.js') + (Get-Asset 'ems-integration.js') + (Get-Asset 'scene-command.js') + (Get-Asset 'scene-controller.js') +
    ((Get-Asset 'ems-units.js').Replace('__INJURY_TRAFFIC_CATALOG__', (Get-Asset 'ems-traffic.json'))) + (Get-Asset 'ems-history.js'))
$js = Replace-Once $js '      function resetNow() {' @'
      function resetNow() {
        if (!staleInstance() && !(scope.ems && scope.ems.concluding)) {
          recordCrash('Recovered', '');
          if (scope.ems) {
            scope.ems.activeRecordKey = null;
          }
        }
'@
$anchor = '      var simPaused = false;'
$js = Replace-Once $js $anchor ($anchor + "`n      var physicsPaused = false;")
$js = Replace-Once $js "        setSimPaused(running === false || running === 0 || running === 'false');" @'
        physicsPaused = running === false || running === 0 || running === 'false';
        syncInjuryPause();
'@
$anchor = "        recordForReplay('x', payload);"
$js = Replace-Once $js $anchor @'
        if (skipInjuryReviewExposure(payload)) return;
        var explicitSceneTime = Number.isFinite(payload.sceneElapsedS);
        var sceneOwnsTime = sceneExposureClock && !cipReplaying;
        // Preserve hazard telemetry for playback without recording elapsed time twice.
        recordForReplay('x', sceneOwnsTime && !explicitSceneTime ? Object.assign({}, payload, {sceneElapsedS: 0}) : payload);
'@
$js = Replace-Once $js '          var elapsedS = 0;' '          var elapsedS = explicitSceneTime ? Math.max(0, payload.sceneElapsedS) : 0;'
$js = Replace-Once $js '            if (patientClockS !== null && payload.simulationTimeS >= patientClockS) elapsedS = payload.simulationTimeS - patientClockS;' @'
            if (!explicitSceneTime && !sceneOwnsTime && patientClockS !== null && payload.simulationTimeS >= patientClockS) {
              elapsedS = payload.simulationTimeS - patientClockS;
            }
'@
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
$js = Replace-Once $js '      var TINNITUS_HEAD_AIS_THRESHOLD = DIZZY_HEAD_AIS_THRESHOLD;' '      var TINNITUS_HEAD_AIS_THRESHOLD = 3;'
$js = Replace-Once $js '      var RINGING_TONE_PEAK_GAIN = 0.5;' '      var RINGING_TONE_PEAK_GAIN = 0.23;'
$js = Replace-Once $js '          if (scope.realisticMode) { ringingFraction = Math.max(ringingFraction, 1); startRingingTone(); }' ''
$ringingTriggerPattern = '(?m)^        if \(headAis >= TINNITUS_HEAD_AIS_THRESHOLD && !tinnitusTriggeredThisSession\) \{\r?\n(?:^          [^\r\n]*\r?\n)+^        \}'
$ringingTrigger = @'
        if (injuryEffectsApi.tinnitusInjury(headAis, effects.hearing && effects.hearing.level) &&
            !scope.deathFadeActive && !tinnitusTriggeredThisSession) {
          tinnitusTriggeredThisSession = true;
          if (!cipReplaying) {
            ringingFraction = 1;
            refreshGameMasterVolume();
            startRingingTone();
          }
        }
'@
$js = Replace-Once $js ([regex]::Match($js, $ringingTriggerPattern).Value) $ringingTrigger
$js = [regex]::Replace($js, '(?ms)^      function computeAudioBlurAndVolume\(\) \{.*?^      \}\r?\n', '')
$js = [regex]::Replace($js, '(?m)^      var (?:HEAD_AIS_AUDIO_BLUR|HEAD_AIS_MASTER_VOLUME_MULT|AUDIO_IMPAIRMENT_PEAK_BLUR|AUDIO_IMPAIRMENT_PEAK_VOLUME_MULT) = [^\r\n]+\r?\n', '')
$js = [regex]::Replace($js, '(?ms)^        var audio = state.dead \? \{ blur: 0, volumeMult: 0 \} : computeAudioBlurAndVolume\(\);\r?\n.*?^        \};', '        var payload = injuryEffectsApi.injuryAudio(state, scope, ringingFraction);')
$js = [regex]::Replace($js, 'JSON\.stringify\((?:!scope\.inDriverCamera \|\| )?scope\.settings\.shakeOn === false', 'JSON.stringify(!scope.injuryDriverView || scope.settings.shakeOn === false')
$js = [regex]::Replace($js, '\((?:scope\.inDriverCamera && )?scope\.settings\.dynamicCamera \?', '(scope.injuryDriverView && scope.settings.dynamicCamera ?')
$legacyAudio = '(?ms)^      scope\.scannerVolume=15;.*?^      scope\.\$on\(''\$destroy'',stopDeathMonitor\);\r?\n'
$js = [regex]::Replace($js, $legacyAudio, '')
$js = [regex]::Replace($js, '(?m)^      scope\.(?:responseSettingsOpen=false|toggleResponseSettings=function)[^\r\n]*\r?\n', '')
$js = [regex]::Replace($js, '(?m)^      scope\.setRacingMode=function[^\r\n]*', @'
      scope.setRacingMode = function (value) {
        scope.response.settings.racingMode = value === true;
        scope.saveResponseSettings();
        scope.responseNotices = [];
        stopEmsAudio();
      };
'@)
$js = $js.Replace('          var vol = Number(ret);', "          if (ret == null || ret === '') return;`n          var vol = Number(ret);")
$availableRecordings = @($recordedVoiceNames | Where-Object {
    $audio.ContainsKey($_) -or (Test-Path -LiteralPath $destinations[$_] -PathType Leaf)
})
$hasThunderLink = ($availableRecordings.Count -gt 0).ToString().ToLowerInvariant()
$installedEmsClips = @($extraVoiceFiles.Keys | Where-Object { $availableRecordings -contains $_ } | ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) })
$audioIntegration = (Get-Asset 'ems-audio.js').Replace('__HAS_THUNDERLINK__', $hasThunderLink).Replace('__HAS_SCENE_VOICE__', $hasSceneVoice.ToString().ToLowerInvariant()).Replace('__THUNDERLINK_EMS_CLIPS__', (ConvertTo-Json -InputObject $installedEmsClips -Compress))
$js = Replace-Once $js "        window.bngApi.engineLua('extensions.crashInjuryPro.setRealisticControlState(' + JSON.stringify(jsonStr) + ')');" '        updateDriverInjuryControl(payload);'
$js = Replace-Once $js "        var jsonStr = JSON.stringify(payload);`n        updateDriverInjuryControl(payload);" '        updateDriverInjuryControl(payload);'
$audioAnchor = '      function currentOccupant() {'
$js = Replace-Once $js $audioAnchor ($audioIntegration + $audioAnchor)
$js = [regex]::Replace($js, '(?ms)^      scope\.\$on\(''CrashEmergencyTreatmentComplete'',function\(event,state\)\{.*?^      scope\.\$on\(''\$destroy'',function\(\)\{\$interval\.cancel\(responseInterval\);\}\);\r?\n', '')
$js = [regex]::Replace($js, '(?m)^      scope\.response = \{active:false[^\r\n]+\r?\n', '')
$js = [regex]::Replace($js, '(?m)^        if\(!responseSettingsRestored\)[^\r\n]+\r?\n', '')
$js = $js.Replace(',responseSettingsRestored=false;', ';')

$html = $source['app.html']
$html = $html.Replace('.cip-app:not(.cip-fullscreen) > :not(.cip-response) {',
    '.cip-app:not(.cip-fullscreen) > :not(.cip-response):not(.injury-ems-mini):not(.injury-replay-mini):not(.injury-replay-toggle):not(.injury-command):not(.injury-dispatch-shade) {')
$legacyAudioPanel = '(?m)^  <div class="cip-response-settings-overlay"[^\r\n]*\r?\n'
$html = [regex]::Replace($html, $legacyAudioPanel, '')
$html = $html.Replace('Emergency response · simulated', 'Emergency response')
$html = $html.Replace('ng-repeat="key in [''engine'',''ladder'',''police'',''ems'']" ng-if="response.units[key].status !== ''on_scene''"', 'ng-repeat="key in responseCountdownUnits() track by key"')
$js = $js.Replace("Object.keys(scope.response.units||{}).some(function(key){return scope.response.units[key].status!=='on_scene';})",
    'scope.responseCountdownUnits().length > 0')
$js = $js.Replace('var noticeSerial=0,lastNoticeIncident=null,noticeStatuses={},countdownDismissed=null;',
    'var noticeSerial=0,lastNoticeIncident=null,noticeStatuses={},countdownDismissed=null,dispatchNotified=false;')
$js = $js.Replace("countdownDismissed=null;responseNotice('Emergency crews dispatched'+(state.location?' · '+state.location:''));}", @'
countdownDismissed=null;dispatchNotified=false;}
        if(state.dispatched && !dispatchNotified){dispatchNotified=true;responseNotice('Emergency crews dispatched'+(state.location?' · '+state.location:''));}
'@)
$js = $js.Replace("if(unit.status==='responding')return 'Responding · '+scope.responseTime(unit.eta)+' · simulated';",
    "if(unit.status==='responding')return scope.emsUnitText(unit);")
if ($html.Contains('<div class="cip-test-profiles">')) {
    $oldProfiles = '(?s)      <div class="cip-test-profiles">.*?(        <details><summary>Injury evidence and limits</summary>)'
    if ([regex]::Matches($html, $oldProfiles).Count -ne 1) {
        throw 'Unsupported Injury Mod preset layout.'
    }
    $html = [regex]::Replace($html, $oldProfiles,
        [System.Text.RegularExpressions.MatchEvaluator]{
            param($match)
            '      <div class="cip-occupant-evidence">' + "`n" + $match.Groups[1].Value
        })
}
$oldSeatGrid = '(?ms)^      <div class="cip-seat-car">.*?(?=^      <div class="cip-(?:occupant-evidence|seat-panel-note)")'
if ([regex]::Matches($html, $oldSeatGrid).Count -ne 1) { throw 'Unsupported Injury Mod seat layout.' }
$occupants = Get-Asset 'occupant-fields.html'
$html = [regex]::Replace($html, $oldSeatGrid, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $occupants })
$html = Replace-Once $html '<div class="cip-seat-panel" ng-click=' '<div class="cip-seat-panel" ng-class="{''injury-cabin-panel'': injuryCabinLayout}" ng-click='
$html = Replace-Once $html 'Who is in the car<span class="cip-vehicle-summary" ng-if="vehicleSummary()">' '{{ injuryCabinLayout ? "Bus occupants" : "Occupants" }}<span class="cip-vehicle-summary" ng-if="!injuryCabinLayout && vehicleSummary()">'
$html = Replace-Once $html '<div class="cip-seat-panel-note">' '<div class="cip-seat-panel-note" ng-if="!injuryCabinLayout">'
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
       ng-show="injuryFatalityVisible()">
'@
$html = [regex]::Replace($html, $deathOverlayPattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $deathOverlay })
$html = Replace-Once $html '    <div class="cip-death-text">{{ fatalInjuryText }}</div>' @'
    <div class="cip-death-text" role="alert"><img class="injury-brand-mark" alt="ThunderLink" src="/ui/modules/apps/CrashInjuryPro/brand/thunderlink-mark.png"><strong>Fatality</strong><span>{{ fatalInjuryText }}</span></div>
'@
$replayFatalButton = '      <button type="button" class="cip-death-report-btn" ng-if="fatalReplayAvailable()" ng-click="viewFatalReplay()">View replay</button>' + "`n" +
    '      <button type="button" class="cip-death-report-btn" ng-if="!response.settings.racingMode" ng-click="openDispatchDesk()">{{ response.dispatched ? "Open Dispatch Center" : "Dispatch" }}</button>'
$html = Replace-Once $html 'ng-click="openDeathReport()">View full report</button>' ("ng-click=`"openDeathReport()`">View full report</button>`n" + $replayFatalButton)
$html = [regex]::Replace($html, '(?m)^ +<button [^\r\n]*ng-click="dismissDeathScreen\(\)"[^\r\n]*</button>\r?\n', '')
$html = $html.Replace('ng-if="!viewingReportPostMortem && !deathScreenDismissed" ng-click="openDeathReport()"', 'ng-click="openDeathReport()"')
$html = [regex]::Replace($html, '(?m)^  <div ng-if="fullscreen" class="response-report-toolbar">.*</div>\r?\n', '')
$html = [regex]::Replace($html, '(?m)^ +<div ng-if="seat\.bleedMlMin>0 \|\| seat\.bloodLostMl>0">[^\r\n]*\r?\n', '')
$html = [regex]::Replace($html, '(?m)^ +<div class="cip-occupant-report-sub cip-report-vitals" ng-show="!rs\.dead && \(rs\.bleedMlMin >= 1 \|\| rs\.bloodLostMl >= 1\)">\r?\n[^\r\n]*\r?\n +</div>\r?\n', '')
$html = [regex]::Replace($html, '(?m)^ +<div class="cip-iss-row" ng-if="survival && \(fullscreen \|\| expanded\)">\r?\n +<span class="cip-iss-label">Bleeding estimate</span>\r?\n[^\r\n]*\r?\n +</div>\r?\n', '')
$replayPanel = Get-Asset 'replay-panel.html'
$miniReplay = $replayPanel.Replace('__REPLAY_CLASS__', 'injury-replay-mini').Replace('__REPLAY_SHOW__', '!fullscreen &amp;&amp; injuryReplay.mini')
$html = $html.Replace("expanded ? 'cip-expanded' : '', fullscreen", "expanded ? 'cip-expanded' : '', !damagePanelOpen ? 'cip-minimized' : '', fullscreen")
$miniReplayButton = '  <button class="cip-damage-toggle" ng-click="toggleDamagePanel()" ng-attr-aria-expanded="{{damagePanelOpen}}">{{damagePanelOpen ? "Minimize damage / injuries ▾" : "Damage / injuries ▴"}}</button>' + "`n" + '    <button type="button" class="injury-replay-toggle" ng-if="!fullscreen" ng-click="toggleInjuryReplayMini()" ng-attr-aria-expanded="{{!!injuryReplay.mini}}">{{ injuryReplay.mini ? "Hide replay controls" : "Replay" }}</button>' + "`n"
$html = [regex]::Replace($html, '(?ms)^  <section class="cip-response" ng-if="!fullscreen">.*?^  </section>\r?\n', '')
$html = $html.Replace('Medic 1 automatically starts 20-second external bleeding care for living bleeding occupants on arrival. Internal injuries and fractures remain in the report. DOA records a simulated death before EMS arrival.', 'Medic 1 opens the treatment panel on arrival. Assess each patient before choosing care.')
$anchor = '  <div class="cip-body-row">'
$monitorDisplay = Get-Asset 'report-monitor-display.html'
$otherVehiclesReport = (Get-Asset 'report-other-vehicles.html').Replace('__INJURY_MONITOR_DISPLAY__', $monitorDisplay)
$emsTreatment = Get-Asset 'ems-treatment.html'
$html = Replace-Once $html $anchor ($miniReplayButton + $miniReplay + (Get-Asset 'ems-mini.html') +
    (Get-Asset 'scene-command.html') + $emsTreatment + (Get-Asset 'ems-audio-settings.html') + (Get-Asset 'ems-history.html') +
    (Get-Asset 'report-toolbar.html') + $otherVehiclesReport + $anchor + "`n" + (Get-Asset 'report-saved-figures.html') + (Get-Asset 'report-cabin-figures.html'))
$html = [regex]::Replace($html, '(?m)^  <button class="cip-damage-toggle"[^\r\n]*</button>',
    [System.Text.RegularExpressions.MatchEvaluator]{
        param($match)
        $match.Value + "`n" + '  <button type="button" class="cip-audio-shortcut" ng-if="!fullscreen && damagePanelOpen === false" ng-click="toggleResponseSettings()">Audio settings</button>'
    })
$reportPanelPattern = '(?m)^    <div class="cip-report-panel" ng-if="([^"]+)">'
if ([regex]::Matches($html, $reportPanelPattern).Count -ne 1) {
    throw 'Unsupported Injury Mod report layout.'
}
$reportVitals = (Get-Asset 'report-vitals.html').Replace('__INJURY_MONITOR_DISPLAY__', $monitorDisplay)
$reportPages = (Get-Asset 'report-overview.html') + $reportVitals + (Get-Asset 'report-saved.html') +
    '    <div ng-if="!savedFullReport">' + "`n" + (Get-Asset 'report-finances.html') + (Get-Asset 'report-reconstruction.html') +
    $replayPanel.Replace('__REPLAY_CLASS__', 'injury-replay-full').Replace('__REPLAY_SHOW__', 'fullscreen &amp;&amp; injuryReport.tab === &quot;replay&quot;') + "`n    </div>`n"
$html = [regex]::Replace($html, $reportPanelPattern,
    [System.Text.RegularExpressions.MatchEvaluator]{
        param($match)
        $reportPages + '    <div class="cip-report-panel" ng-if="false">'
    })
foreach ($seatKey in @('driver', 'frontRight', 'rearLeft', 'rearRight')) {
    $label = "seatByKey.$seatKey.stateText"
    $vital = "injuryVitals.bySeat.$seatKey"
    $html = Replace-Once $html "{{ $label }}" "{{ ($vital.dead ? $label : $vital.summary) || $label }}"
}
$html = Replace-Once $html '<div class="cip-body-row">' '<div class="cip-body-row" ng-class="{''injury-saved-layout'': savedFullReport || (fullscreen && injuryCabinLayout), ''injury-saved-no-figures'': savedFullReport && !savedFullReport.monitor.seats.length}" ng-show="!fullscreen || ((injuryHasCurrentReport() || savedFullReport) && !showReportOtherVehicles())">'
$html = Replace-Once $html 'ng-if="hudState !== ''idle'' && !compactBodiesOnly()" ng-style="contentColStyle()"' 'ng-if="savedFullReport || (hudState !== ''idle'' && !compactBodiesOnly())" ng-style="savedFullReport || (fullscreen && injuryCabinLayout) ? {} : contentColStyle()"'
$html = Replace-Once $html '<div class="cip-figure-col" ng-class=' '<div class="cip-figure-col" ng-show="!savedFullReport && !(fullscreen && injuryCabinLayout)" ng-class='
$html = Replace-Once $html 'realisticMode && unconsciousFadeVisible && !viewingReportPostMortem' 'realisticMode && unconsciousFadeVisible && !fullscreen'
$html = Replace-Once $html '{{ occupantStateText }}' '{{ (injuryVitals.bySeat.driver.dead ? occupantStateText : injuryVitals.bySeat.driver.summary) || occupantStateText }}'
$html = "<!-- $marker -->`n<style>`n" + (Get-Asset 'panels.css') + "</style>`n" + $html
$modules = [ordered]@{
    'effects.js' = 'BeamNGInjuryEffects'
    'driver-hud.js' = 'BeamNGInjuryDriverHud'
    'report-costs.js' = 'BeamNGInjuryReportCosts'
    'report-reconstruction.js' = 'BeamNGInjuryReconstruction'
    'report-vitals.js' = 'BeamNGInjuryVitals'
    'history-snapshot.js' = 'BeamNGInjuryHistory'
    'history-viewer.js' = 'BeamNGHistoryViewer'
    'report-other-vehicles.js' = 'BeamNGOtherVehicles'
    'care-workspace.js' = 'BeamNGCareWorkspace'
    'clinical-visuals.js' = 'BeamNGClinicalVisuals'
    'case-reconstruction.js' = 'BeamNGCaseReconstruction'
    'incident-narrative.js' = 'BeamNGIncidentNarrative'
}
$moduleCode = foreach ($file in $modules.Keys) {
    $api = $modules[$file]
    $js = $js.Replace("window.$api", "injuryModules.$api")
    $browserModule = Replace-Once (Get-Asset $file) "if (typeof module !== 'undefined' && module.exports) module.exports = api;" ''
    Replace-Once $browserModule "else root.$api = api;" "injuryModules.$api = api;"
}
$js = $js.Replace('appRootPlaceholder.parentNode.insertBefore(appRootEl, appRootPlaceholder);', 'portalRoot.appendChild(appRootEl);')
$js = $js.Replace('      (function i18nAttach(tries) {', "      portalRoot.appendChild(appRootEl);`n      (function i18nAttach(tries) {")
$js = $js.Replace('    link: function (scope, element) {', @'
    link: function (scope, element) {
      if (!element[0].querySelector('.cip-app')) { scope.$destroy(); return; }
      var responderStyles = element[0].querySelectorAll('style');
      if (responderStyles.length) {
        var retainedStyle = document.getElementById('cip-responder-styles');
        if (!retainedStyle) { retainedStyle=document.createElement('style'); retainedStyle.id='cip-responder-styles'; document.head.appendChild(retainedStyle); }
        retainedStyle.textContent = Array.prototype.map.call(responderStyles,function(style){return style.textContent;}).join('\n');
      }
      var previousResponder = window.__cipResponderInstance;
      if (previousResponder && previousResponder.scope !== scope) {
        if (!previousResponder.scope.$$destroyed) previousResponder.scope.$destroy();
        var previousHud = previousResponder.root;
        if (previousHud && previousHud !== element[0].querySelector('.cip-app')) previousHud.remove();
      }
      var responderInstance = {scope:scope,element:element,root:element[0].querySelector('.cip-app')};
      window.__cipResponderInstance = responderInstance;
      scope.$on('$destroy',function(){if(window.__cipResponderInstance===responderInstance)delete window.__cipResponderInstance;});
'@)
$uiBuild = ConvertTo-Json -InputObject ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'VERSION')).Trim()) -Compress
$js = "// $marker`n;(function () {`n// RESPONDER_UI_SINGLETON`nvar responderRegistrationKey = $uiBuild + ':' + String(window.__bngUiAppsRefreshToken || 'initial');`nvar responderDirectiveRegistrar = angular.module('beamng.apps').directive;`nif (window.__cipResponderUiRegistered === responderRegistrationKey && window.__cipResponderUiRegistrar === responderDirectiveRegistrar) return;`nwindow.__cipResponderUiRegistered = responderRegistrationKey;`nwindow.__cipResponderUiRegistrar = responderDirectiveRegistrar;`n  var injuryModules = {};`n" + ($moduleCode -join "`n") + "`n" + $js + "`n})();`n"
$modified = @{ 'app.js' = $js; 'app.html' = $html }
foreach ($name in $luaNames) { $modified[$name] = Get-Asset $name }
if ($capture -and $capture.Contains('    preImpactVzMs = contactTelemetry.preImpactVz,') -and
    $capture.Contains('    trueDvMaxMs = contactTelemetry.preVel and contactTelemetry.trueDvMax or nil,')) {
    $anchor = '    preImpactVzMs = contactTelemetry.preImpactVz,'
    $modified[$captureName] = Replace-Once $capture $anchor ($anchor + @'

    preImpactGroundSpeedMs = contactTelemetry.firstChunk and contactTelemetry.preVel
      and math.sqrt(contactTelemetry.preVel[1]^2 + contactTelemetry.preVel[2]^2) or nil,
    captureEndGroundSpeedMs = (function()
      local ok, v = pcall(obj.getVelocity, obj)
      return ok and v and math.sqrt(v.x^2 + v.y^2) or nil
    end)(),
'@)
    $captureStart = '  rollCapturePeakRateDegS = rollPeakRateDegS'
    $modified[$captureName] = Replace-Once $modified[$captureName] $captureStart (@'
  if resultantG >= 7 or rollUnclaimedQuarterTurns() >= 1 or
      math.max(roofPeakDepthM or 0, doorPeakDepthM or 0, dashPeakDepthM or 0) >= 0.04 then
    obj:queueGameEngineLua(string.format(
      "local r=rawget(extensions,'crashEmergencyResponse'); if r then r.noticeImpact(%d) end", obj:getId()))
  end
'@ + "`n" + $captureStart)
    $source[$captureName] = $capture
    $manifest.files[$captureName] = @{ wasLoose = $captureLoose }
    $names += $captureName
}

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
        if ($assets.ContainsKey($name)) { Update-File $path $assets[$name] }
        else { Update-Text $path $modified[$name] }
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
'Injury Pro & First Responder Simulator installed. Restart BeamNG to load the vehicle recorder.'
