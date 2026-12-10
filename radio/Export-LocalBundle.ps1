[CmdletBinding()]
param(
    [Parameter(Mandatory)] [Alias('BlueLineAudioFolder')] [string] $RadioAudioFolder,
    [Parameter(Mandatory)] [string] $OutputZip
)

$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $RadioAudioFolder).Path
$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputZip)
if ([IO.Path]::GetExtension($destination) -ine '.zip') {
    throw 'Use a .zip extension for the local bundle.'
}
if (Test-Path -LiteralPath $destination) {
    throw "A file already exists at $destination."
}

$manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'thunderlink-radio.json') | ConvertFrom-Json -AsHashtable
$optional = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'thunderlink-ems.json') | ConvertFrom-Json -AsHashtable
$paths = @($manifest.Values)
foreach ($relative in $paths) {
    if (!(Test-Path -LiteralPath (Join-Path $source $relative) -PathType Leaf)) {
        throw "Missing required ThunderLink radio recording $relative."
    }
}
$paths += @($optional.Values | Where-Object { Test-Path -LiteralPath (Join-Path $source $_) -PathType Leaf })

$temporary = Join-Path ([IO.Path]::GetDirectoryName($destination)) ([IO.Path]::GetRandomFileName())
try {
    $archive = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($relative in $paths) {
            [void] [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive, (Join-Path $source $relative), $relative, [IO.Compression.CompressionLevel]::Optimal)
        }
        [void] [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive, (Join-Path $PSScriptRoot 'README.md'), 'README.md')
        [void] [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive, (Join-Path $PSScriptRoot 'thunderlink-radio.json'), 'thunderlink-radio.json')
        [void] [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive, (Join-Path $PSScriptRoot 'thunderlink-ems.json'), 'thunderlink-ems.json')
    } finally {
        $archive.Dispose()
    }
    [IO.File]::Move($temporary, $destination)
} finally {
    [IO.File]::Delete($temporary)
}
Write-Output "Created local bundle with $($paths.Count) ThunderLink recordings at $destination."
