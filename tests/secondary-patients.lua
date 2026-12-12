local model=dofile('src/crashSecondaryPatients.lua')
local minor=model.create({deltaV=1,peakG=2})
assert(not minor.injured and #minor.findings==0)
local p=model.create({deltaV=16,peakG=30});p.fieldCare={};p.completed={};p.state='awaiting_ems'
assert(p.internal and p.external and p.limb and p.critical)
for i=1,600 do model.advance(p,1/60) end
assert(p.vitals.lostMl>40,'Small physics steps must accumulate blood loss')
local uncontrolled=p.vitals.bleed;p.fieldCare.bleeding=true;model.advance(p,1)
assert(p.vitals.bleed<uncontrolled and p.vitals.bleed>0,'External care cannot stop internal bleeding')
p.fieldCare.pharmacology={respiratoryDepression=4,hypotension=2,sedation=2}
for i=1,20 do model.advance(p,1) end
assert(p.arrest and p.unconscious and p.vitals.pulse==0)
p.fieldCare.ventilation=true
for i=1,20 do model.advance(p,1) end
assert(p.vitals.respiration==12 and p.vitals.oxygen>65 and p.arrest,'Ventilation supports oxygen without reviving arrest')
p.state='handed_off';local lost=p.vitals.lostMl;model.advance(p,30);assert(p.vitals.lostMl==lost)
print('PASS other-vehicle injury estimates, fractional blood loss, treatment, medication harm, ventilation and handoff.')
