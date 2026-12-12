# Injury Pro play guide

[Project page](../README.md) · [Install and update](../README.md#install-on-windows)

## Occupant profiles

The EMS mini menu shows a short condition for each occupied seat, such as **Fine**, **Concussed**, or **Critical**. Open **Full report → Occupants** for individual injury findings and live vital signs.

Each seat accepts an age of 1 to 100 years and a weight of 2 to 300 kg, including tenths of a kilogram. The values are independent. When the vehicle has no active incident, the next crash uses the new values. Edits during an incident take effect after a vehicle reset. Age and weight are game inputs. Child-seat geometry and age-specific injury calibration depend on the upstream simulator.

Repair and vehicle reset clear the active injury simulation, cached occupant report, injury effects, and emergency response where installed. The repair listener runs on the game side, including while a native menu is open. Saved settings and lifetime crash statistics are retained.

Enable passenger seats in **Occupants** to show the bundled seated adults in the front passenger and rear positions. Use **Show realistic adult passengers** in the same panel to switch between the bundled graphics and BeamNG's standard appearance. The models are fitted to native occupant seats, the Spadie Civic Sport Touring, and the ACM Civic sedan. If the ACM Civic reports only two seats, select the rear positions in **Occupants** to add the visual passengers. Native occupants carry the configured passenger weight where BeamNG provides native seats. Younger profiles use the standard occupant appearance where available.

The installer includes two clothed passenger models and their textures. The models follow the seat as the vehicle moves. Native replay playback and unsupported vehicle seats use BeamNG's standard presentation. [Passenger model credits and license](../tools/passenger-assets-LICENSES.txt)

## Injury effects and telemetry

A qualifying simulated head or face injury can put small drops of dark blood in an upper corner. The spray can pulse with pain and blood loss, and it clears on repair or vehicle change. In the driver camera, Realistic Mode shows blackouts and a Fatality screen. A confirmed serious head injury or a moderate head injury with hearing loss can trigger a 4 kHz tone and temporary muffling. Injury Settings includes a preview, toggle, and volume control. Switching to an external camera clears the view effects and restores normal game audio while the injury simulation continues.

The driving HUD sits below the minimap and displays MPH, current gear, RPM, coolant, oil, and fuel from BeamNG's vehicle electrics. A dash indicates an unavailable channel. Very short layouts can place it alongside the minimap to preserve legibility.

In Realistic Mode, a cockpit blackout blocks the driver’s steering, pedals, and shift inputs. Controls return as consciousness returns and lock again if the driver blacks out. Orbit allows vehicle control during a nonfatal blackout.

After a fatality, open **Dispatch** from the black screen, send Medic 1, then finish the response and choose **Conclude scene** to recover the vehicle in Freeroam. Closing a report, Dispatch Center, or replay keeps the fatality active until recovery. **View replay** appears during recording or when a replay from that crash is available.

## Occupants and patient care

Choose a seat in **Occupants**. Drag its age and weight sliders, then set its restraint and airbag where available. Passenger seats have an add or remove button. Profile changes made during an incident take effect after vehicle reset.

Once Medic 1 is on scene, assess a patient and connect the monitor. Pulse, respiration, and oxygen update live. **Cycle cuff** measures blood pressure and compares it with the previous reading. **Record vitals** saves a timestamped reading in the patient chart.

In a simulated cardiac arrest, use **Start CPR**, assign ventilation, and tap **Compress** to the visual rhythm. The game evaluates the rhythm, ventilation, and remaining blood volume during the pulse recheck. A returning pulse can deteriorate again if the underlying injuries persist. The in-game workflow is modeled for gameplay. [American Heart Association adult basic life support](https://cpr.heart.org/en/resuscitation-science/cpr-and-ecc-guidelines/adult-basic-life-support)

## Additional units and vehicle disposition

Open **Dispatch Center** from the EMS panel in the driver view, the treatment header, or Game Master. Choose units from **City response** and **Mutual aid**. Selections carry across the two tabs, so you can send multiple units from several departments together. Use each department’s **Toggle all** button to select or clear its available units.

Use **Reset scene** in the mini EMS menu or Game Master, then confirm **Clear and reset** to remove the responders and scene equipment, repair your vehicle, and return to driving. Crash History marks the case as reset when a crash record is available.

City EMS, City Police, and City Fire and Rescue provide the local response. County EMS, County Sheriff, County Fire, and State Patrol provide mutual aid with travel times of 45–80 simulated seconds before staging. Each dispatch group gets one en-route call and one arrival call.

Dispatch automatically matches installed vehicle packs to the responding department. The MTL Fire Truck provides the Belasco city engine and a Firwood mutual-aid engine. Belasco LEOA supplies the city police, county sheriff, state highway patrol, and city and county ambulance liveries. City and county Type II ambulances use the H-Series roof and interior upfits. Stock vehicles and the supported Durango configurations cover profiles without those packs. [MTL Fire Truck](https://www.beamng.com/threads/mtl-fire-truck-v0-16-8-10-2026.111152/), [Belasco LEOA Project and dependencies](https://www.beamng.com/resources/belasco-leoa-project.34099/), [Type II H-Series Ambulance](https://www.beamng.com/resources/type-ii-h-series-ambulance.17061/), [H-Series ambulance interior](https://www.beamng.com/resources/ambulance-interior-for-the-h-series.21797/)

Medic 1 always handles player-directed care. Supporting crews stay autonomous when they arrive before Medic 1. Additional medics assess and treat different passengers while you work. The treatment window and Game Master show each AI medic’s current action. Completed care and hospital handoffs appear in the patient chart with the medic’s callsign.

Scene closure records **Impounded** for a driver fatality, **Towed for total loss** for an insurer write-off with a surviving driver, or **Reset on scene** otherwise. If a vehicle meets both recovery conditions, the archive records the impound and the insurance total loss. A flatbed stages for either impound or a write-off. Concluding any outcome resets the player vehicle in Freeroam.

## Crash report and estimates

Open **Full report** for the occupant dashboard, medical bills, collision assessment, repair estimate and crash reconstruction. The insurer examples use an unused $1,955 health deductible, 20% coinsurance and a $6,500 out-of-pocket cap for each occupant.

The dashboard displays **Total loss**, **Repairable under this policy**, or a status explaining which data is missing. In **Insurance**, the default example compares estimated insurance-market repairs with 75% of pre-loss value. **Repair + salvage** instead compares repairs plus an entered salvage value with 100% of pre-loss value. Enter a different pre-loss value under **Vehicle repair** when needed. Collision settlements use a $500 deductible and assume the insurer takes the salvage. All figures and policy decisions are game estimates in USD.

**Full report → Occupants** displays live monitoring for each occupied seat. Blood remaining uses the mass and accumulated blood loss for that seat. The pulse readout shows the effects of recent impact stress, pain, blood loss, and breathing distress. Stress subsides on the simulation clock and affects the rate of existing bleeding while circulation is strong. Weak circulation can slow blood loss even while the heart is beating quickly. The oxygen readout follows breathing impairment. The waveforms pause with the simulation.

## EMS response

### Dispatch and scene command

In Freeroam, a qualifying impact in a third-person vehicle camera opens **Game Master** at a fixed, north-up overhead view. First-person crashes stay in the cockpit. A fatal crash there shows the **Fatality** screen and plays the death tone when enabled. Open **Dispatch Center**, check the occupants and injury counts, then select units and choose **Dispatch**. **Assigned units** tracks turnout, staging, and arrival. Open **Dispatch log** for radio updates or return to **Game Master** to manage the scene. **Patient care** appears after Medic 1 parks.

Right-drag to orbit, middle-drag or Shift-right-drag to pan, scroll to zoom, and Ctrl+scroll to change camera height. **Center wreck** restores the starting view after you move away. Select a cone, roadblock, or flare and click the ground to place it. Choose **Grab** and drag existing scene equipment to move it. Use **Q/E** or **Shift + scroll** to rotate an item. The scene map also supports click placement and arrow-key navigation. Cones and flares slow approaching ambient traffic on mapped roads. Roadblocks hold approaching traffic until the way is clear. **Clear nearby traffic** is available during setup.

Open **Entities** to browse and search the available BeamNG cones, drums, barriers, and road signs. Each card shows whether the item holds or slows approaching traffic or serves as a visual marker. Select a placed item and choose **Duplicate** to place another copy at the same rotation. **Escape** or controller **B** cancels placement.

On an Xbox controller, use the left stick to pan, right stick to orbit, and LT/RT to zoom. Hold **View** and use LT/RT to lower or raise the camera. The D-pad moves button focus, A selects, B goes back, and Y switches between Game Master and Dispatch Center. Select an equipment tool and press X to place, grab, or drop it at the reticle. LB/RB rotate equipment. To open Dispatch Center from the driver's view, use **Dispatch Center** in BeamNG's Quick Actions radial menu.

Use **Game Master view** in the EMS mini menu to enter the overhead view and **Return to driver** to leave it. The incident and placed equipment stay active. Reopening Game Master in the same incident restores the overhead framing.

**On scene** unlocks when the first responder parks and the crashed car has stopped. **Return to driver** restores the previous camera and vehicle controls while the incident stays open.

After Engine 1 parks, enter **On scene**, select **Stabilize vehicle**, then choose an access door and **Use Jaws of Life**. Compatible vehicles such as the stock Vivace use native JBeam hinges and beams for physical door separation. Vehicles without compatible groups record simulated access. The panel shows the tool stage and time remaining. Use **Patient care & recovery** for treatment and scene conclusion, or **Reconstruction** to review vehicle damage and impact data. Closing the incident clears its equipment and restores traffic. In customized HUD layouts, response notifications stay above the mini menu as its height changes. Crash History retains the recorded scene layout and access results.

After Medic 1 arrives, select an occupant and use the patient workbench. Select Examine and hold contact at the head, chest and an arm to establish the primary findings. Medic 1 handles one task at a time. All occupants continue to progress while you read findings or choose care. Watch pulse, oxygen saturation, blood pressure, breathing and blood loss while choosing and applying equipment. Toggle **Open Game Master on third-person impact** in **Response settings** to control the automatic camera transition.

Choose care using the findings and recheck the response. For external bleeding, hold the on-screen control or focus it and hold Space until the medic secures the dressing. The intervention changes the simulated loss rate. Respiratory support choices affect oxygen and breathing. A measure can provide partial support and leave a patient needing further care. Limb stabilization can reduce pain. Suspected internal bleeding remains a hospital problem. Add field observations to the patient chart and choose a receiving facility during handoff. The chart records timed decisions, vital readings before and after treatment, and the handoff summary. These workflows are modeled for gameplay. [WHO–ICRC Basic Emergency Care](https://www.who.int/publications/i/item/9789241513081)

For a deceased occupant, complete the assessment and **Document death** with Medic 1. Request **Coroner 1** from the patient panel or Dispatch Center. After the coroner van stages, open its unit panel to review the medic's findings, record identity status and scene observations, and transfer the case into custody. The scene can close once documented deaths have been transferred and any other outstanding scene requirements are resolved. The case reference, timestamps, and observations stay in Crash History alongside the patient chart. [NIJ death investigation guide](https://www.ojp.gov/pdffiles1/nij/308955.pdf#page=15), [LA County Medical Examiner investigations](https://me.lacounty.gov/investigations/)

**Reconstruction** steps through qualifying impact pulses in capture order. Top and side views show the inferred force direction, while the top view plots the crash’s peak measured deformation by zone. Select **BeamNG structure** to inspect deformed and broken beams from the same native data used by Detailed Vehicle Damage. The wireframe draws beams in their original JBeam locations. The pulse readout shows estimated speed change, acceleration and duration. Capture offsets are relative to their own capture.

Use **Replay** in the mini menu or **Full report** to start a native recording before driving. **Record next crash** stops and saves the recording after the selected post-impact duration. **Watch in BeamNG** opens the saved recording in the native renderer. Play, pause, seek, change speed, step through frames, and switch between Orbit, Cockpit, and Free camera. **Open native menu** opens BeamNG’s replay library. [BeamNG replay guide](https://documentation.beamng.com/getting_started/replay/)

**Return to game** ends playback. Repairing or restarting the vehicle ends replay playback or saves an active recording and closes the replay controls. Replays are kept by default. **Delete a viewed replay when I return to the game** removes the selected file only after playback advances and you use **Return to game**. The fatality screen offers **View replay**. It opens the saved crash recording if available or the replay library in the report.

Select a responding unit to open its scene assessment. Pick observations and select **Log assessment**. In **Police 1**, select a scene occupant, choose a violation category, and add one or more items with their evidence. The catalog uses road and vehicle entries from the supplied citation and charge lists, including DUI/DWI, with game-credit fines and written warnings. Each occupied seat has a fictional name, birth date, and subject ID. Citations and archived crash records keep those identities.

In Freeroam, a police cruiser, ambulance, and two fire trucks stage directly around the scene after the dispatch delay. The mod checks nearby road and open-ground spots for clearance. Treatment unlocks when the ambulance is parked. **Clear nearby traffic** moves ordinary AI traffic to suitable roads outside the scene. **Clear traffic blocking staging spots** handles slow AI traffic occupying potential spots. For a total loss, **Tow 1** stages a flatbed. If the area is too tight, **Retry staging** searches again. **Conclude scene** saves the incident and active recording, recovers the player vehicle, and generates a new set of identities for the next drive.

**Crash history** saves crash captures locally, including the vehicle and gauge snapshot, impact pulses, measured deformation, modeled occupant vitals and injuries, response timeline, insurance and repair estimates, and available replay links. Older records open with their original data. Restart BeamNG after installing so that the vehicle recorder can capture approach and end speeds in new crashes.

The Civic 24 Spadie Street Patch can use the optional gauge page. Package the page at `vehicles/civic24_spadie/gauges_screen/gauges_screen.html` inside its own ZIP in the BeamNG mods folder when the Civic archive is missing that asset. [Compatible gauge page](../compat/civic24/gauges_screen.html)

- Hospital ward estimates use 2024 adjusted inpatient expenses of $3,297.26 nationally and $4,744.25 in California. Intensive care, imaging, procedure quantities, and rehabilitation use simulation assumptions. The bill uses a modeled 72% allowed share of gross charges. [KFF hospital expenses](https://www.kff.org/health-costs/state-indicator/expenses-per-inpatient-day/)
- California ambulance uses the published $1,461 allowed amount for 2022 emergency advanced life support ground transport. The U.S. ambulance figure is a rounded simulation allowance. The national emergency department spending analysis informs the combined emergency facility, clinician, and diagnostic estimates. [FAIR Health ambulance study](https://www.fairhealth.org/article/fair-health-presents-to-federal-advisory-committee-on-ground-ambulance-and-patient-billing), [Peterson-KFF emergency department costs](https://www.healthsystemtracker.org/access-affordability/how-do-facility-fees-contribute-to-rising-emergency-department-costs/)
- Health cost sharing uses KFF’s 2026 deductible benchmark and the 20% coinsurance example observed in 2025 employer coverage. The cap and collision policy are scenario settings built into the estimate. [2026 KFF employer survey](https://www.kff.org/private-insurance/workers-now-pay-7471-on-average-annually-for-family-health-coverage-up-9-or-621-from-2025-benchmark-employer-health-benefits-survey-finds/), [Peterson-KFF employer coinsurance](https://www.healthsystemtracker.org/access-affordability/how-employers-support-lower-waged-workers-access-to-health-insurance-options/)
- Insurance-market labor uses the 2026 survey rates of $68/hr body, $93/hr frame, and $127/hr mechanical. Its refinish rate follows the body rate and its paint materials allowance is $45/hr. The Bay Area option uses Chilton’s posted Industrial Street rates. [2026 collision labor survey](https://www.autobodynews.com/news/who-pays-for-what-survey-average-median-non-drp-labor-rates-reach-68-body-93-frame-and-127-mechanical), [Chilton Industrial Street rate card](https://chiltonautobody.com/locations/chilton-auto-body-industrial/)
- The installed Civic Type R model uses a $25,400 resale comparable from a 2018 Type R snapshot and published comparable bumper and hood prices. Other parts use allowances. Vehicles without a catalog match use the BeamNG configuration value if available. [Civic Type R resale](https://www.kbb.com/honda/civic-type-r/2018/), [bumper](https://www.hondapartsnow.com/genuine/honda~face~fr~bumper~04711-tgh-a01zz.html), [hood](https://www.hondapartsnow.com/genuine/honda~hood~comp~60100-tgh-a00zz.html)

## Crash History case workspace

Open **Crash history** to review the paged archive. Search by vehicle, driver name, location or case reference. **Fatal** and **Open** filter the incident list; the arrows beneath that list switch record pages.

Each case has eight sections. Use **Previous**, **Next**, or the page number to move through evidence without scrolling. Patient selection changes whose injuries, equipment, care chart, vitals trends and handoff records you are reading. The overview includes a vehicle-relative impact diagram and measured crush summary when recorded.

New captures save sample coverage and chunk counts. New patient records retain equipment state, IV details and response arrival offsets. **Data record** shows provenance and retained-data coverage. Older cases remain available with missing measurements marked **Not recorded**; the update does not invent historical values.

## Development

Run `node --test tests/*.test.js` with Node.js 18 or later. The tests cover injury effects, driving gauges, editable occupants, incident reset, estimates, impact reconstruction, vitals, and replay controls. The Windows installer has also been exercised against stock 1.05 and a customized installation.

Run `luajit tests/ems-flow.lua` from the checkout to exercise the timed EMS workflow with simulated BeamNG events.

See [credits and references](../CREDITS.md) for the upstream dependency and the procedural rendering references.

## v0.2.0 field care

Select Medic 1 or a patient to open care. Assess first, then choose **Tourniquet**, **Fit cervical collar**, **Establish IV**, or **Recheck wound / collar / IV** as indicated. Choose an approach and hold the treatment control when prompted. Recheck equipment when blood loss resumes, collar fit worsens breathing, or the IV site develops a complication. Failed interventions can be attempted again after reassessment.

IV fluid is limited and supports modeled pressure; it does not replace blood cells or stop internal bleeding. Patients can deteriorate, arrest or die while any treatment or decision is in progress. Death interrupts the active procedure. The coroner automatically examines documented deaths and transfers custody once on scene.

Select Ladder, Police, Engine or a supporting crew to read their automatically updated report. Police records connect driver identity and occupant profile with measured impacts and patient outcomes. Approach speed and change in velocity remain separate; unknown fault or witness evidence is not invented. Crew reports are saved in Crash History.

This release uses simplified gameplay physiology and tuned complication probabilities, not validated clinical protocols. See CHANGELOG.md for scope and limits.


## v0.3.0 clinical workspace

The medical board opens on **Patient assessment** with one **Begin assessment** action. After examination, the recommended next action and assessed findings appear. Use **Show injury map** to inspect findings by body region, or select equipment in the treatment kit. The roster identifies the treating medic and current stage. Assigned patients can be inspected; their treatment controls remain locked while another crew owns their care.

The monitor and your active procedure stay pinned on the right. Connect the monitor to obtain monitored readings; crew-assessment values are labelled separately. Follow the procedure phases, make equipment choices and hold the contact control when prompted. **Clinical record** provides a paged event timeline and retained before/after values. **Response team** contains crew reports. **Scene radio** has its own paged transcript.

Crash History opens on **Reconstruction**. Click a recorded crush zone or an impact pulse to inspect its measurements. The vehicle diagram is a schematic in vehicle coordinates, not an inferred world trajectory. **Patients** offers an archived injury map and retained vital trends; **Detailed evidence ledger** opens the full clinical fields. **Financials** visualizes recorded estimates with an itemized ledger available. Missing historical data is never filled with invented measurements.

Both clinical boards include a shared **Dark / Light** theme controls. Dark is the default; the selected theme is saved locally and applies to both boards.

The workstation is bounded rather than stretched across a large display. The assessment schematic is a visual pending-examination indicator; it does not reveal unassessed injuries. Procedure animation and the dial follow actual task state. System reduced-motion preferences disable decorative animation.

Use the separate **Dark** and **Light** buttons in either board’s header. The highlighted button is the current theme. Both boards update together and retain your choice after reloading.


## v0.3.2 simplified care

Start with an available patient in the left roster. **Care** shows one recommended action at the top, with a short reason. Complete that action or open **Other treatments** for alternative equipment and reassessment. During a procedure, the banner explains whether to wait, choose an option or hold the contact control on the right.

**Patient record**, **Crew reports** and **Scene radio** keep detailed information separate from care. Scene administration lives in **Scene tools**. Available patients and crew-owned patients are labelled separately; another crew’s patient stays read only. Dark mode uses neutral surfaces and clearer text contrast. Both theme controls remain available.

## v0.4.0 hands-on patient workbench

Select equipment, choose a body site, then hold the application button or the body contact point. Release to interrupt contact. The application control changes technique: pressure, fit, tension or needle control. Successful care depends on the selected site and sustained control. The kit contains finite consumables; preparing and abandoning an item still uses it. Examine the patient first. Connect monitoring at the chest and recheck interventions as the condition changes.

Switch to Medications to select fentanyl or naloxone, a Small/Standard/Large game level, and a route. IV administration requires a patent IV at the selected arm. Effects develop over time and repeat administrations accumulate. Pain relief can come with reduced consciousness, breathing and pressure. Reversal can wear off before the original drug. The monitor and chart show the evolving response; an arrest still requires resuscitation. These are normalized game units and accelerated effects, not clinical doses or protocols.

Mouse: select a site or contact the patient directly; use the wheel over the body to adjust application control. Keyboard: focus the application button and hold Space. Controller: use the focused application button with A, and LB/RB to cycle body sites. CPR uses repeated compressions rather than a held application. Another crew’s patients remain viewable with their current provider and status, but cannot receive player treatment.

Choose a transport destination directly. The patient continues to change until handoff; the nearer facility may have a different transfer duration for a critical patient. The complete chart and medication ledger remain in Crash History. This is a 2D treatment workbench with simplified physiology, not a physical 3D procedure simulation.

## v0.5.0 involved vehicles and radio

A second vehicle contacting the player car is recorded by a vehicle-VM contact sampler. Its simulated driver appears under the vehicle selector in Patient care and under Other involved vehicles on the mini HUD. Each driver has a distinct chart, treatment ownership, supplies, medication response and transport outcome. The second driver uses an estimated game injury model based on that vehicle’s recorded change in velocity and acceleration. Age, body mass, restraint use and extra passengers are not known; these are not copied from your driver. Current-scene profile assumptions remain marked unknown.

After installing, finish or reset the active incident to activate upgraded contact tracking without losing its care records. Only contacts recorded after tracking is active can add another vehicle. Avoid resetting an involved vehicle while treating its driver. Involved vehicles remain at the scene instead of being moved by automatic traffic clearing.

Handed-off patients and patients assigned to another crew are read only. Use Treat an available patient to return to your work. An examination needs head, chest and arm checks; the board marks completed checks and selects the next unchecked site. Other treatments become usable after the primary survey.

ThunderLink recordings are detected from the installed files on update. If the browser blocks autoplay, BeamNG plays the same local WAV through native audio. Scanner mute, voice selection and volume settings remain in effect; no generated voice is substituted while ThunderLink is selected.
