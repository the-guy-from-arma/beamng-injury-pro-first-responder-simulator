# Releases

## 0.5.22 — 2026-12-13

- Keep the manual Game Master button next to Dispatch Center in the minimized HUD.
- Keep the Game Master auto-open setting in sync with the player's selection when scene updates arrive.

## 0.5.21 — 2026-12-13

- Make the Other involved vehicles shortcuts open the selected driver's crash report or treatment when Medic 1 can provide care.
- Put the Game Master auto-open switch directly in Settings. Turning it off keeps the third-person view after a crash that starts in that camera, and the preference is applied when the HUD loads.

## 0.5.20 — 2026-12-13

- Detect original ThunderLink recordings in BeamNG at startup when the UI was built without them. Restore recorded dispatch and unit calls while keeping existing audio preferences.

## 0.5.19 — 2026-12-13

- Direct traffic into an unobstructed adjacent lane when there is a safe gap to merge.
- Send traffic along alternate mapped roads or away from a full closure at a suitable junction. Traffic waits upstream when there is no safe route.
- Show merging, detouring, slowing, and waiting traffic in Dispatch Center.

## 0.5.18 — 2026-12-13

- Add Traffic Control to Dispatch Center. View the crash road by travel direction, see lanes obstructed by wrecks, and close or reopen individual lanes or the entire road.
- Slow approaching AI and hold it upstream of closed lanes. Police can secure obstructed lanes automatically and put out cones and flares when they stage.
- Release managed traffic on reopening, scene reset or conclusion, and replay playback.

## 0.5.17 — 2026-12-13

- Save multi-vehicle reports even when BeamNG sends an empty injury list as a Lua table.
- Show the configured model name for simplified traffic vehicles when it is available.
- Explain when the running collision recorder still needs the installed upgrade.
- Use the animated Occupant Monitor for the selected other-vehicle patient. Saved reports display the observations and trends recorded during the crash.

## 0.5.16 — 2026-12-13

- Use BeamNG’s shared vehicle-contact tracking to add involved cars when their vehicle recorder misses a collision. Speed changes can come from game-engine samples when the vehicle recorder is unavailable.
- Use the native contact sample already collected by BeamNG in the vehicle recorder and keep independently recorded telemetry for each involved car.

## 0.5.15 — 2026-12-13

- Add **Other vehicles** after **Replay** in live and saved Crash Reports. Select an involved vehicle and a seat to see the recorded profile, estimated injuries, latest vitals, and documented care.
- Carry occupied player-configured seats and BeamNG-reported occupied seats into the other vehicle’s EMS roster when contact is recorded. If passenger occupancy is unknown, show the modeled driver and identify the missing roster.
- Preserve other-vehicle records in Crash History. Older reports display the other-vehicle details they retained.

## 0.5.14 — 2026-12-12

- Add the Cycjos Capsule to the bus seating chart. Read the positions defined for its installed cabin configuration and show deck tabs on double-deck versions.

## 0.5.13 — 2026-12-12

- List the installed passenger seats of the Wentward bus by row. Add or remove a passenger in each seat and set individual profiles. Occupied seats have separate injury reports and EMS patient records.

## 0.5.12 — 2026-12-12

- Show **Reset vehicle** in the mini HUD outside an EMS incident and **Reset scene** during an active incident. Both actions confirm the reset of the current vehicle.

## 0.5.11 — 2026-12-12

- Refresh the body diagrams and occupant monitor together when Full report changes to a different saved incident.

## 0.5.10 — 2026-12-12

- Keep Full report and Crash History on separate screens. Full report clears any open history overlay and always keeps the body diagrams and monitor visible when occupant records are available.
- Open any selected Crash History case in Full report using the action on the case header.
- Allow a new UI build to register when BeamNG reuses its app refresh token.

## 0.5.9 — 2026-12-12

- Restore the full-screen body diagrams, occupant monitor, condition panel, and injury findings when Full report opens a saved crash. Select a body or a monitor card to switch occupants.
- Show saved measurements and plot retained samples when two or more readings are available. Older records still open with the information they contain.

## 0.5.8 — 2026-12-12

- Keep Full report in the report panel after a reset. It can display the latest saved incident with its occupant findings, recorded vitals, medical bills, insurance, repairs, reconstruction and replay. Crash History stays a separate entry point.


## 0.5.7 — 2026-12-12

- Open the current Full report during injury intake, blackout, or fatality. When the current crash has been reset, open the most recent saved incident. An empty report explains what is available when there are no records.


## 0.5.6 — 2026-12-12

- Enable Realistic Mode by default and remember the player's explicit choice.
- Show injured occupants' respiratory decline as changes in oxygen, respiratory rate, and waveform depth. Distinguish laboured breathing, absent breathing, and assisted ventilation across the report and care board.
- Advance patient deterioration on the incident clock even when the crashed vehicle stops sending updates.
- Display recent changes in the live occupant report and Medic 1 monitor.


## 0.5.5 — 2026-12-11

- Clear held driving inputs before returning control from Game Master and other responder overlays, so a swallowed pedal release cannot carry into driving.


## 0.5.4 — 2026-12-11

- Permit native directive-cache recapture when BeamNG retries within the same refresh token by tracking the active directive registrar as well as the refresh token.


## 0.5.3 — 2026-12-11

- Key duplicate UI registration protection to BeamNG’s app-refresh token, allowing directive-cache refreshes after mod-manager updates without losing the HUD.


## 0.5.2 — 2026-12-11

- Apply native minimap occlusion while the full crash report is open, releasing it on close.
- Allow long occupant condition/findings content to scroll within the existing report column instead of being clipped. Reserve enough width for the complete blood-pressure reading.


## 0.5.1 — 2026-12-11

- Remove a GE-only method from the vehicle-VM contact recorder, preventing contact errors on stock vehicles and destruction-mod proxy objects. Exclude destruction proxy models from driver creation.


## 0.5.0 — 2026-12-11

- Detect existing ThunderLink/BlueLine recordings when rebuilding the UI. Keep the original voice files and preferences. Allow turnout recordings to finish after the unit arrives.
- Fall back to BeamNG native audio when CEF rejects autoplay, using the same WAV and its measured duration with token-safe cancellation.
- Add per-vehicle collision contact recording and a separate driver patient for another vehicle contacting the player. Distinct patient keys preserve independent treatments, medication effects, deterioration, transport and chart history. Involved vehicles are excluded from automatic traffic relocation.
- Add a vehicle selector and mini-HUD links. Secondary injuries use an explicit estimated game model derived from measured contact delta velocity and acceleration; unknown occupant profile is not invented. This does not detect additional passengers or reconstruct past contacts.
- Replace disabled tool banks on crew-owned or handed-off patients with an explicit read-only explanation and a shortcut to an available patient. Prefer an available patient when opening care; show response/breathing/circulation examination completion and select the next unchecked site.
- Preserve an active scene during upgrade. New backend tracking activates after that scene ends or is reset.
- Validation: 87 JavaScript tests, seven Lua suites, clean installer and duplicate-load checks, 320 Dark/Light layout cases, live primary examination and native playback of an installed human recording.


## 0.4.3 — 2026-12-11

- Keep the mini HUD in the stable overlay container instead of returning it to the app slot BeamNG replaces during UI remounts. Verify the HUD remains connected through repeated clean reloads.


## 0.4.2 — 2026-12-11

- Guard redundant UI mount callbacks before they can destroy the active HUD; remove only a replaced HUD root instead of emptying the app container.
- Keep the restored compact HUD and its upstream styling through UI reloads.


## 0.4.1 — 2026-12-11

- Restore the compact responder HUD, damage/injury toggle and its independent bottom-right anchor. The patient workbench remains separate.
- Retain every stylesheet when BeamNG remounts the app, including the upstream HUD styles rather than only companion panel styles.
- Preserve installed voice recordings, preferences and saved crash records.


## 0.4.0 — 2026-12-11

- Replace the default guided treatment screen with a direct patient workbench: supine body map, selectable contact sites, illustrated equipment, placement feedback, application control and continuous monitor access. Retain shared Dark/Light themes, separate scene radio, patient records and crew ownership.
- Examine head, chest and arms, then apply dressings, tourniquets, collars, IVs, oxygen, ventilation and splints at the chosen site. Finite supplies, incorrect placement, fit and loss of contact affect success. Recheck equipment and remove wrong-site tourniquets.
- Add fentanyl and naloxone with game dose levels, selectable routes, delayed onset, cumulative exposure, body-mass/age sensitivity, analgesia, respiratory depression, hypotension, reversal and rebound. No real-world dosing instructions are provided.
- Continue deterioration during interaction and transport. Medication-related arrest can progress to persistent death; assisted ventilation supports breathing without repairing underlying injury. Destination and patient condition affect transport duration.
- Save medication administrations in Crash History and keep previous records readable. Preserve ThunderLink/BlueLine voice assets and autonomous supporting medics.
- Fix compact HUD overflow and stale app instances during BeamNG UI remounts; retain the responder stylesheet independently of the removed instance.
- Validation: 85 JavaScript tests and four Lua regression suites, including incorrect sites, supplies, stale interaction, replay guards, AI ownership, medication effects, transport and persistent death. Game physiology, kinetics and application controls are simplified, accelerated gameplay models; this is not a validated medical-training simulator.


## 0.3.2 — 2026-12-11

- Simplify the medic board around one contextual next action, a plain-language care view and explicit active-treatment instructions. Alternative treatments open on demand and reset when changing patients.
- Replace muddy blue-green dark surfaces with neutral charcoal panels, brighter text and consistent blue actions, amber prompts, red urgency and green minor-priority labels.
- Move dispatch, audio, traffic and scene closure into a Scene tools menu. Remove repeated scene shortcuts and the duplicate assessment checklist.
- Clarify available versus crew-owned patients, rename clinical tabs to Care, Patient record and Crew reports, and reveal the monitor after connection.
- Validation: 81 JavaScript tests, stock installer and duplicate-load checks, 216 care layout cases and 8 additional dense-injury layouts. Key dark text/action color pairs exceed 4.5:1 contrast.


## 0.3.1 — 2026-12-11

- Prevent duplicate Angular app registration when BeamNG requests the companion script more than once. This avoids competing controller instances during UI loading.
- Replace the theme toggle with explicit Dark and Light buttons on both the medical board and Crash History. Active theme is highlighted, saved locally and shared between boards.
- Strengthen assessment scan motion, equipment feedback, active procedure cues and serious-injury emphasis. Add animated impact-zone focus, bearing transitions, evidence bars, retained trend drawing and cost allocation. Reduced-motion preferences remain supported.
- Verify the visible board controller build, actual mouse-button switching in both directions, persistence after a clean UI reload, and duplicate execution of the installer-built script.


## 0.3.0 — 2026-12-11

- Added a bounded workstation with animated assessment schematic, state-driven procedure dial, decision cues, panel transitions and equipment hover feedback. Assessment starts with one clear action; the body map is available on demand.
- Added persistent Light/Dark themes shared by both boards; Dark is the default.
- Rebuilt the medical board around a clinical work surface: selectable body regions, assessment-driven injury markers, illustrated treatment kit, pinned vital-sign monitor and a dedicated procedure station with phase, decision and contact controls.
- Added patient ownership in the roster, including assigned medic and active treatment status. Patients receiving another crew’s care remain inspectable while Medic 1 treatment controls are locked.
- Added a paged clinical timeline with before/after measurements, a response-team view and a dedicated Scene Radio view. Long observations and radio messages retain their complete text across pages.
- Rebuilt Crash History around vehicle-relative reconstruction: measured crush zones, selectable saved impact pulses, a narrative incident file, occupant dispositions, archived injury maps, retained vital trends and visual cost allocation. Detailed evidence remains available through paged ledgers.
- Police reports use officer-style prose tied to recorded evidence and generated driver identity. Legacy machine-style notes receive a readable reconstruction summary without altering the saved original. Unknown measurements, bearing and vitals remain unavailable.
- Preserved local archives and existing ThunderLink/BlueLine voice recordings and preferences.
- Validation: 80 JavaScript tests, medical intervention/workflow and EMS Lua regressions, stock Windows installer and compiled JavaScript syntax checks.


## 0.2.1 — 2026-12-11

- Rebuilt Crash History as a fixed-screen case workspace. Incident lists, long reports, findings, vitals logs, itemized costs and care notes use pages instead of scrolling panes.
- Seven sections: case brief, vehicle, impact evidence, patients, response, financials and archive provenance. Added a vehicle-relative impact diagram, measured crush summary, searchable driver identities, fatal/open filters and direct page navigation.
- Added schema v4 snapshots with capture chunk count and sample coverage, total capture count, independent treatment/equipment state, IV delivery/status and response arrival offsets. Patient pages derive retained vitals ranges and show equipment complications, care responses, hospital handoffs and coroner records.
- Existing records use the same storage key and remain readable. Historical measurements are not invented or backfilled. Storage failures now report an error while preserving the saved archive.
- Adaptive page density keeps short windows readable. Minimap occlusion now covers the history workspace too.
- Validation: 67 JavaScript tests, clean Windows installer and JavaScript syntax checks, and 112 dense-page layout checks across 1920×1080, 1440×900, 1280×720 and 1024×600 in the game UI.

## 0.2.0 — 2026-12-11

- Medic 1 is the player's care provider. Other medic crews treat passengers independently, even if they arrive first.
- Added interactive tourniquet placement, cervical collar fitting, IV access and infusion, and equipment reassessment. Treatment uses the existing timed steps and hold-to-apply interaction.
- Added failed access/placement, poor collar fit, renewed external bleeding, and IV site complications. Reassessment identifies problems and unlocks corrective care. Vitals and underlying injuries continue progressing while care is in progress.
- IV support modestly affects modeled pressure without erasing blood loss, restoring red cells, curing internal bleeding, or repairing structural injuries. Fluids stop when the patient dies or is handed off.
- Ladder, Engine, Police, supporting medics and recovery units generate scene reports automatically. Police narratives include simulated driver identity, restraint profile, recorded impact data and patient outcomes. Missing evidence remains unknown.
- Coroner examination and custody transfer run automatically after medic documentation and coroner arrival.
- Fatality radio aliases share one announcement per incident. Existing ThunderLink/BlueLine voice recordings and preferences are preserved.
- Included the current free-camera controls, native mouse bridge, repeat click placement and object dragging in the release installer.

These are game models with gameplay-tuned probabilities, not validated clinical protocols or a clinical training product. Collar fit and IV complications are simplified; hospital surgery, medication pharmacology and blood transfusion are not modeled in this release.
