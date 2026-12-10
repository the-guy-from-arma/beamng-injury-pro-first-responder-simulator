# Thunder Buddies Radio Comms

Injury Pro’s scanner plays dispatch, medical requests, unit turnout, arrival, and fatality calls from a local **BlueLine 2.5 callout audio** installation. The [clip manifest](blueline-2.5.json) lists the ten WAV files used by the game and their source paths.

## Use your BlueLine folder

From the extracted Injury Pro release, run the installer in PowerShell 7 with the path to your own BlueLine folder. Follow the update steps first if Injury Pro is already installed. [Update instructions](https://github.com/the-guy-from-arma/beamng-injury-pro-first-responder-simulator#update)

```powershell
.\Install.ps1 -BlueLineAudioFolder 'D:\Games\Grand Theft Auto V\lspdfr\audio\scanner\BlueLine - 2.5 CALLOUT AUDIO'
```

Restart BeamNG. Open **Audio settings** in the EMS mini menu to access **Thunder Buddies Radio Comms**. With **BlueLine Vibes recordings** selected, try the dispatch, en-route, and arrival previews. Scene radio shows captions for events without a matching recording.

## Make a local ZIP

Run this from the extracted release to keep just the required clips in one local archive. The exporter preserves the source paths. Extract the ZIP and pass that folder to `-BlueLineAudioFolder` when reinstalling.

```powershell
.\radio\Export-LocalBundle.ps1 -BlueLineAudioFolder 'D:\path\to\BlueLine - 2.5 CALLOUT AUDIO' -OutputZip '.\Thunder-Buddies-Radio-Comms-Local.zip'
```

## Audio credits

Thunder Buddies supplies the BeamNG integration and clip map. The audio comes from BlueLine Vibes’ local 2.5 setup, including its BLK Highway, CoastalCallouts, UrbanCallouts, and YobbinCallouts folders. The GitHub release contains the importer and manifest. The voices are read from each player’s local files. [BlueLine Vibes’ distribution information](https://www.patreon.com/bluelinevibes/posts/important-update-139873251)
