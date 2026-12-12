![Injury Pro & First Responder Simulator for BeamNG.drive, by Thunder Buddies](docs/media/injury-pro-cover.jpg)

# Injury Pro & First Responder Simulator

Current release: **v0.5.10**. A professional EMS workspace with an interactive injury map, instrument-style monitor, illustrated treatment kit and visual Crash History reconstruction. [Changes](CHANGELOG.md)

A **Thunder Buddies** companion for BeamNG.drive that turns a Freeroam crash into a dispatch, rescue, and investigation. Switch from the driver’s seat to an aerial command view, manage responders and traffic, treat individual occupants, then review the crash and its aftermath.

[Download](https://github.com/the-guy-from-arma/beamng-injury-pro-first-responder-simulator/releases/latest) · [Install](#install-on-windows) · [Play guide](docs/PLAY_GUIDE.md) · [Report an issue](https://github.com/the-guy-from-arma/beamng-injury-pro-first-responder-simulator/issues/new)

## Features

| In game | What you can do |
| --- | --- |
| **Occupants and cockpit effects** | Select a seat, add or remove passengers, and drag independent age and weight sliders. Set restraints and see seated adult passengers on supported vehicles. Check occupant conditions from the mini menu. Control cockpit blackout, corner splatter, tinnitus, and fatality effects. |
| **Dispatch Center and Game Master** | Page police, medic, and fire crews. Work overhead with keyboard and mouse or an Xbox controller. Place, move, rotate, and duplicate traffic cones, flares, barriers, and signs. Clear nearby traffic and stabilize a vehicle for simulated or physical door extrication, depending on vehicle support. |
| **Hands-on patient care** | Examine body sites and apply equipment directly to the supine patient. Placement, contact, supplies, medication route and repeat doses affect the outcome. Fentanyl and naloxone have delayed, interacting effects; breathing, pressure and deterioration continue during care. Connect the monitor, control external bleeding, support ventilation and stabilize injuries. Run timed CPR and assign assisted ventilation when a patient arrests. Track whether circulation returns, record field notes, and hand off to a receiving hospital. |
| **Police, coroner, and recovery** | Read automated scene reports and recorder-based police narratives tied to generated driver identities. Document deaths as Medic 1 and dispatch a coroner team for automated examination and custody transfer. Request a flatbed for a total loss and conclude the scene to recover the player vehicle. |
| **Crash reconstruction and replay** | Step through impact pulses, direction, speed change, and measured deformation. Inspect the vehicle’s JBeam structure and review supported captures in BeamNG’s native replay player with camera, seek, speed, and frame controls. |
| **Crash History and costs** | Reopen local incident records with vehicle and occupant details, treatment charts, coroner cases, and replay links. Compare simulated medical, collision, labor, insurance, and total-loss estimates. |
| **ThunderLink Radio** | Play matching dispatch, turnout, arrival, and fatality recordings from your local callout audio folder. Read scene radio captions and adjust injury sounds and visual effects in game. [ThunderLink Radio guide](radio/README.md) |

Other involved vehicles now have a separate vehicle selector and driver care record. Contact is recorded in each vehicle VM; generated injuries are estimates for a simulated driver, with unknown age, mass and restraints left unknown. Existing accidents cannot be reconstructed retrospectively. Finish or reset an active scene to activate upgraded tracking.

## In-game screenshots

**Live patient monitor.** The treatment panel shows the latest vitals, active interventions, and scene radio. Screenshots use scripted occupants in a BeamNG test scene.

![Scene treatment with live pulse, oxygen, and respiration waveforms](docs/media/patient-care.jpg)

**Dispatch HUD.** Response notices stay above the mini menu. The countdown lists the units you sent.

![Police and medic dispatch countdowns above the EMS mini menu in South Belasco](docs/media/dispatch-hud.jpg)

**Coroner case.** The separate unit panel logs medic documentation, identity status, and transfer of custody.

![Coroner 1 records scene examination and custody transfer](docs/media/coroner-case.jpg)

## Install on Windows

Tested with BeamNG.drive 0.40.6 and Pityxa's Injury Mod 1.05. Install both before running the companion installer.

1. Install Pityxa's **Injury Mod 1.05** through BeamNG's Repository and add **Crash Injury Pro** to your **UI Apps** layout. If you installed the ZIP manually, keep it in your active user folder's `mods` directory.
2. Open the latest GitHub release, download **Source code (zip)**, and extract it. Open PowerShell 7 in the extracted directory.
3. Run:

   ```powershell
   .\Install.ps1
   ```

   If BeamNG uses a custom user folder, pass its location with `-UserFolder 'D:\BeamNG\current'`. If you have multiple Injury Mod ZIPs, pass the exact file with `-BaseArchive 'D:\Mods\Injury_Mod.zip'`.
4. Restart BeamNG to load the vehicle recorder and responder extensions. In Freeroam, enter a crash scenario or use **Dispatch Center** in Quick Actions to open a scene.
5. Open **Occupants** and enter an age in years and a weight in kilograms for any seat. Open **Injury settings** to control the corner splatter, pulse, ringing, and ringing volume. The installer accepts `-EnableGraphicEffects` to enable splatter on a fresh profile.

The installer uses the Injury Mod already on your computer. It applies local UI and recorder overrides, installs the repair, replay, and emergency response extensions, and backs up existing loose overrides.

### ThunderLink Radio

If you have the recordings listed in the [ThunderLink Radio guide](radio/README.md), add `-RadioAudioFolder 'D:\path\to\callout-audio'` when running the installer. For an existing companion install, follow the update steps below and pass the option during reinstall.

Open **Audio settings** from the EMS panel or **Injury settings**. Select **ThunderLink recordings** to play matching calls from your local pack. Preview dispatch, en route, arrival, or the death tone from this panel. **Generated voice fallback** is available when ThunderLink recordings are disabled and starts off by default. [Clip list and local ZIP exporter](radio/README.md)

## Update

1. Close BeamNG.drive. From the previous companion download, run `.\Install.ps1 -Uninstall` using the same user folder as before.
2. Extract the new download and follow the install steps again. Pass `-EnableGraphicEffects` if you want to enable splatter on a fresh profile.
3. Start BeamNG. Use **Freeroam → UI Apps** to add **Crash Injury Pro** if your current layout does not show it.

## Uninstall

Run `.\Install.ps1 -Uninstall` from the same checkout, using the same `-UserFolder` if you supplied one. It restores the previous UI overrides from `injury-effects-backup`, or removes the overrides it created for a stock ZIP install. Restart BeamNG afterward to unload the repair listener. The script checks for later edits before restoring the backup.

Mod credits, asset terms, and gameplay references are listed in [Credits](CREDITS.md).

Both clinical boards include a shared **Light / Dark** theme switch. Dark is the default; the selected theme is saved locally and applies to both boards.
