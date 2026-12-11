# Releases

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
