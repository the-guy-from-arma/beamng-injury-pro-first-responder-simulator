# BeamNG Injury Effects

BeamNG Injury Effects is a companion for [Pityxa's Injury Mod](https://www.beamng.com/resources/injury-mod.39155/). It adds editable occupant ages and weights, peripheral injury splatter, timed blackouts, adjustable tinnitus audio, and a driving HUD. It also fixes Escape navigation and clears the cached injury report when the vehicle resets.

## Install on Windows

1. Install Pityxa's **Injury Mod 1.05** through BeamNG's Repository and add **Crash Injury Pro** to your **UI Apps** layout. If you installed the ZIP manually, keep it in your active user folder's `mods` directory.
2. Download this repository as a ZIP and extract it. Open PowerShell 7 in the extracted directory.
3. Run:

   ```powershell
   .\Install.ps1
   ```

   If BeamNG uses a custom user folder, pass its location with `-UserFolder 'D:\BeamNG\current'`. If you have multiple Injury Mod ZIPs, pass the exact file with `-BaseArchive 'D:\Mods\Injury_Mod.zip'`.
4. Launch BeamNG. If it is already running in Freeroam, press **F5** to refresh the UI.
5. Open **Occupants** and enter an age in years and a weight in kilograms for any seat. Open **Injury settings** to control the corner splatter, pulse, ringing, and ringing volume. The installer accepts `-EnableGraphicEffects` to enable splatter on a fresh profile.

The installer uses the Injury Mod already on your computer. It applies two local UI overrides, installs a vehicle repair listener, and backs up existing loose overrides. It preserves your seat hardware controls and uses saved preset values as defaults where available.

## Occupant profiles

Each seat accepts an age of 1 to 100 years and a weight of 2 to 300 kg, including tenths of a kilogram. The values are independent. When the vehicle has no active incident, the next crash uses the new values. Edits during an incident take effect after a vehicle reset. Age and weight are game inputs. Child-seat geometry and age-specific injury calibration depend on the upstream simulator.

Repair and vehicle reset clear the active injury simulation, cached occupant report, injury effects, and emergency response where installed. The repair listener runs on the game side, including while a native menu is open. Saved settings and lifetime crash statistics are retained.

## Injury effects and telemetry

A qualifying simulated head or face injury can put small drops of dark blood in an upper corner. The spray can pulse with pain and blood loss, and it clears on repair or vehicle change. In Realistic Mode, unconsciousness blacks out the screen until the simulation regains consciousness. The high-pitched ringing uses the installed Injury Mod's tinnitus sound with a separate toggle and volume.

The driving HUD sits below the minimap and displays MPH, current gear, RPM, coolant, oil, and fuel from BeamNG's vehicle electrics. A dash indicates an unavailable channel. Very short layouts can place it alongside the minimap to preserve legibility.

## Uninstall

Run `.\Install.ps1 -Uninstall` from the same checkout, using the same `-UserFolder` if you supplied one. It restores the previous UI overrides from `injury-effects-backup`, or removes the overrides it created for a stock ZIP install. Restart BeamNG afterward to unload the repair listener. The script checks for later edits before restoring the backup.

## Development

Run `node --test tests/effects.test.js` with Node.js 18 or later. The test cases cover impact selection, independent age and weight edits, changes during an active incident, and reset of the report and dispatch state. The Windows installer has also been exercised against stock 1.05 and a customized installation.

See [credits and references](CREDITS.md) for the upstream dependency and the procedural rendering references.
