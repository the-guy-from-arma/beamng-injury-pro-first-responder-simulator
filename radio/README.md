# ThunderLink Radio

Injury Pro’s scanner plays one dispatch, one en-route call, and one arrival call for each group of assigned units. Individual unit statuses still update in Dispatch Center. The [clip manifest](thunderlink-radio.json) lists the ten WAVs to import from your local callout audio folder. Two [optional EMS clips](thunderlink-ems.json) add recorded injured-civilian and medical-emergency calls when Medic 1 is sent alone.

## Import your recordings

From the extracted Injury Pro release, run the installer in PowerShell 7 with the path to your local callout audio folder. Follow the update steps first if Injury Pro is already installed. [Update instructions](https://github.com/the-guy-from-arma/beamng-injury-pro-first-responder-simulator#update)

```powershell
.\Install.ps1 -RadioAudioFolder 'D:\path\to\callout-audio'
```

Restart BeamNG. Open **Audio settings** in the EMS mini menu to access **ThunderLink Radio**. With **ThunderLink recordings** selected, try the dispatch, en-route, and arrival previews. Scene radio shows captions for events without a matching recording.

## Make a local ZIP

Run this from the extracted release to keep the required clips and any available optional EMS clips in one local archive. The exporter preserves the source paths. Extract the ZIP and pass that folder to `-RadioAudioFolder` when reinstalling.

```powershell
.\radio\Export-LocalBundle.ps1 -RadioAudioFolder 'D:\path\to\callout-audio' -OutputZip '.\ThunderLink-Radio-Local.zip'
```

## Audio credits

Thunder Buddies supplies the BeamNG integration and clip map. The audio comes from BlueLine Vibes’ local 2.5 setup, including its BLK Highway, CoastalCallouts, UrbanCallouts, and YobbinCallouts folders. The GitHub release contains the importer and manifest. The voices are read from each player’s local files. [BlueLine Vibes’ distribution information](https://www.patreon.com/bluelinevibes/posts/important-update-139873251)
