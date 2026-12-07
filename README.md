# BeamNG Injury Effects

BeamNG Injury Effects is a companion for [Pityxa's Injury Mod](https://www.beamng.com/resources/injury-mod.39155/). It adds editable occupant ages, a cockpit windshield effect, and an injury pulse. It also fixes Escape navigation after using the injury HUD.

## Install on Windows

1. Install Pityxa's **Injury Mod 1.05** through BeamNG's Repository and add **Crash Injury Pro** to your **UI Apps** layout. If you installed the ZIP manually, keep it in your active user folder's `mods` directory.
2. Download this repository as a ZIP and extract it. Open PowerShell 7 in the extracted directory.
3. Run:

   ```powershell
   .\Install.ps1
   ```

   If BeamNG uses a custom user folder, pass its location with `-UserFolder 'D:\BeamNG\current'`. If you have multiple Injury Mod ZIPs, pass the exact file with `-BaseArchive 'D:\Mods\Injury_Mod.zip'`.
4. Launch BeamNG. If it is already running in Freeroam, press **F5** to refresh the UI.
5. Open **Occupants** and enter an age in years. To enable the graphic cockpit effects, open **Injury settings** and check **Cockpit blood and tissue effects**. The installer also accepts `-EnableGraphicEffects` to start with the effects enabled for a fresh profile. The pulse has its own toggle.

The installer uses the Injury Mod already on your computer. It applies two local UI overrides, backs up existing loose overrides, and leaves the original mod ZIP in place. Existing custom profiles and seat hardware controls remain available.

## Occupant ages

Each seat accepts a whole number from 1 to 100. When a vehicle has no active incident, the next crash uses the new age. Changes during an incident show a reset prompt so that the current report keeps the original occupant age. Presets are available on builds that already shipped with them. The controls change simulation inputs. Injury outcomes are game estimates.

## Cockpit visuals

A validated frontal impact with a simulated head or face injury can leave dark blood on the windshield. Stronger impacts add spray, wet highlights, and runoff, with tissue fragments reserved for severe adult head injuries. The effect accumulates over successive qualifying crashes, follows the driver's cockpit view, and clears when the vehicle is reset or changed.

The windshield effect is a screen-space layer approximating the glass in the driver camera. Placement varies with impact direction and steering position. It does not track individual windshield mesh geometry or appear on the exterior camera. The pulse follows simulated pain and blood loss and pauses with the game.

## Uninstall

Run `.\Install.ps1 -Uninstall` from the same checkout, using the same `-UserFolder` if you supplied one. It restores the previous UI overrides from `injury-effects-backup`, or removes the overrides it created for a stock ZIP install. Then reload the UI with **F5**. The script checks for later edits before restoring the backup.

## Development

Run `node --test tests/effects.test.js` with Node.js 18 or later. The test cases cover impact selection, age validation, and age changes during an active incident. The Windows installer has also been exercised against stock 1.05 and a customized installation.

See [credits and references](CREDITS.md) for the upstream dependency and the procedural rendering references.
