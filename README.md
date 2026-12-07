# BeamNG Injury Effects

BeamNG Injury Effects is a companion for [Pityxa's Injury Mod](https://www.beamng.com/resources/injury-mod.39155/). It adds editable occupant ages and weights, peripheral injury splatter, timed blackouts, adjustable tinnitus audio, and a driving HUD. It also fixes Escape navigation and clears the cached injury report when the vehicle resets.

## Install on Windows

Tested with BeamNG.drive 0.40.6 and Pityxa's Injury Mod 1.05. Install both before running the companion installer.

1. Install Pityxa's **Injury Mod 1.05** through BeamNG's Repository and add **Crash Injury Pro** to your **UI Apps** layout. If you installed the ZIP manually, keep it in your active user folder's `mods` directory.
2. Download this repository as a ZIP and extract it. Open PowerShell 7 in the extracted directory.
3. Run:

   ```powershell
   .\Install.ps1
   ```

   If BeamNG uses a custom user folder, pass its location with `-UserFolder 'D:\BeamNG\current'`. If you have multiple Injury Mod ZIPs, pass the exact file with `-BaseArchive 'D:\Mods\Injury_Mod.zip'`.
4. Launch BeamNG. If it is already running in Freeroam, press **F5** to refresh the UI.
5. Open **Occupants** and enter an age in years and a weight in kilograms for any seat. Open **Injury settings** to control the corner splatter, pulse, ringing, and ringing volume. The installer accepts `-EnableGraphicEffects` to enable splatter on a fresh profile.

The installer uses the Injury Mod already on your computer. It applies two local UI overrides, installs the repair and replay extensions, and backs up existing loose overrides. It preserves the seat controls and uses saved preset values as defaults where available.

## Update

1. Close BeamNG.drive. From the previous companion download, run `.\Install.ps1 -Uninstall` using the same user folder as before.
2. Extract the new download and follow the install steps again. Pass `-EnableGraphicEffects` if you want to enable splatter on a fresh profile.
3. Start BeamNG. Use **Freeroam → UI Apps** to add **Crash Injury Pro** if your current layout does not show it.

## Occupant profiles

Each seat accepts an age of 1 to 100 years and a weight of 2 to 300 kg, including tenths of a kilogram. The values are independent. When the vehicle has no active incident, the next crash uses the new values. Edits during an incident take effect after a vehicle reset. Age and weight are game inputs. Child-seat geometry and age-specific injury calibration depend on the upstream simulator.

Repair and vehicle reset clear the active injury simulation, cached occupant report, injury effects, and emergency response where installed. The repair listener runs on the game side, including while a native menu is open. Saved settings and lifetime crash statistics are retained.

## Injury effects and telemetry

A qualifying simulated head or face injury can put small drops of dark blood in an upper corner. The spray can pulse with pain and blood loss, and it clears on repair or vehicle change. In the driver camera, Realistic Mode shows blackouts and a Fatality screen. A significant injury can trigger a 4 kHz ringing tone. Injury Settings includes a preview, toggle, and volume control. Switching to an external camera clears the view effects and restores normal game audio while the injury simulation continues.

The driving HUD sits below the minimap and displays MPH, current gear, RPM, coolant, oil, and fuel from BeamNG's vehicle electrics. A dash indicates an unavailable channel. Very short layouts can place it alongside the minimap to preserve legibility.

## Crash report and estimates

Open **Full report** for the occupant dashboard, medical bills, collision assessment, repair estimate and crash reconstruction. The insurer examples use an unused $1,955 health deductible, 20% coinsurance and a $6,500 out-of-pocket cap for each occupant.

The dashboard displays **Total loss**, **Repairable under this policy**, or a status explaining which data is missing. In **Insurance**, the default example compares estimated insurance-market repairs with 75% of pre-loss value. **Repair + salvage** instead compares repairs plus an entered salvage value with 100% of pre-loss value. Enter a different pre-loss value under **Vehicle repair** when needed. Collision settlements use a $500 deductible and assume the insurer takes the salvage. All figures and policy decisions are game estimates in USD.

**Occupants** displays live monitoring for each occupied seat. The blood display uses occupant mass and the injury mod’s accumulated blood loss and bleeding rate. Pulse, SpO₂ and respiratory rate are modeled from the occupant’s condition. The waveforms pause with the simulation. The compact driver monitor appears in the injury panel while seated in the cockpit after an injury. Use the toggle in the occupant report to hide it.

**Reconstruction** steps through qualifying impact pulses in capture order. Top and side views show the inferred force direction, while the top view plots the crash’s peak measured deformation by zone. Select **BeamNG structure** to inspect deformed and broken beams from the same native data used by Detailed Vehicle Damage. The wireframe draws beams in their original JBeam locations. The pulse readout shows estimated speed change, acceleration and duration. Capture offsets are relative to their own capture.

Use **Replay** in the mini menu or **Full report** to start a native recording before driving. **Record next crash** stops and saves the recording after the selected post-impact duration. **Watch in BeamNG** opens the saved recording in the native renderer. Play, pause, seek, change speed, step through frames, and switch between Orbit, Cockpit, and Free camera. **Open native menu** opens BeamNG’s replay library. [BeamNG replay guide](https://documentation.beamng.com/getting_started/replay/)

**Return to game** ends playback and gives you control of the vehicle at the current replay frame. Occupant vitals and the EMS clock pause while a replay is loaded or the Reconstruction tab is open. They resume after you leave review.

The Civic 24 Spadie Street Patch can use the optional original gauge page in `compat/civic24/gauges_screen.html`. Package the page at `vehicles/civic24_spadie/gauges_screen/gauges_screen.html` inside its own ZIP in the BeamNG mods folder when the Civic archive is missing that asset.

- Hospital ward estimates use 2024 adjusted inpatient expenses of $3,297.26 nationally and $4,744.25 in California. Intensive care, imaging, procedure quantities, and rehabilitation use simulation assumptions. The bill uses a modeled 72% allowed share of gross charges. [KFF hospital expenses](https://www.kff.org/health-costs/state-indicator/expenses-per-inpatient-day/)
- California ambulance uses the published $1,461 allowed amount for 2022 emergency advanced life support ground transport. The U.S. ambulance figure is a rounded simulation allowance. The national emergency department spending analysis informs the combined emergency facility, clinician, and diagnostic estimates. [FAIR Health ambulance study](https://www.fairhealth.org/article/fair-health-presents-to-federal-advisory-committee-on-ground-ambulance-and-patient-billing), [Peterson-KFF emergency department costs](https://www.healthsystemtracker.org/access-affordability/how-do-facility-fees-contribute-to-rising-emergency-department-costs/)
- Health cost sharing uses KFF’s 2026 deductible benchmark and the 20% coinsurance example observed in 2025 employer coverage. The cap and collision policy are scenario settings built into the estimate. [2026 KFF employer survey](https://www.kff.org/private-insurance/workers-now-pay-7471-on-average-annually-for-family-health-coverage-up-9-or-621-from-2025-benchmark-employer-health-benefits-survey-finds/), [Peterson-KFF employer coinsurance](https://www.healthsystemtracker.org/access-affordability/how-employers-support-lower-waged-workers-access-to-health-insurance-options/)
- Insurance-market labor uses the 2026 survey rates of $68/hr body, $93/hr frame, and $127/hr mechanical. Its refinish rate follows the body rate and its paint materials allowance is $45/hr. The Bay Area option uses Chilton’s posted Industrial Street rates. [2026 collision labor survey](https://www.autobodynews.com/news/who-pays-for-what-survey-average-median-non-drp-labor-rates-reach-68-body-93-frame-and-127-mechanical), [Chilton Industrial Street rate card](https://chiltonautobody.com/locations/chilton-auto-body-industrial/)
- The installed Civic Type R model uses a $25,400 resale comparable from a 2018 Type R snapshot and published comparable bumper and hood prices. Other parts use allowances. Vehicles without a catalog match use the BeamNG configuration value if available. [Civic Type R resale](https://www.kbb.com/honda/civic-type-r/2018/), [bumper](https://www.hondapartsnow.com/genuine/honda~face~fr~bumper~04711-tgh-a01zz.html), [hood](https://www.hondapartsnow.com/genuine/honda~hood~comp~60100-tgh-a00zz.html)

## Uninstall

Run `.\Install.ps1 -Uninstall` from the same checkout, using the same `-UserFolder` if you supplied one. It restores the previous UI overrides from `injury-effects-backup`, or removes the overrides it created for a stock ZIP install. Restart BeamNG afterward to unload the repair listener. The script checks for later edits before restoring the backup.

## Development

Run `node --test tests/*.test.js` with Node.js 18 or later. The tests cover injury effects, driving gauges, editable occupants, incident reset, estimates, impact reconstruction, vitals, and replay controls. The Windows installer has also been exercised against stock 1.05 and a customized installation.

See [credits and references](CREDITS.md) for the upstream dependency and the procedural rendering references.
