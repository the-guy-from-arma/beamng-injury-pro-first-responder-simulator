# Releases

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
