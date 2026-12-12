local med=dofile('src/crashMedicalInterventions.lua')
extensions={crashMedicalInterventions=med,crashPatientCare=dofile('src/crashPatientCare.lua')}
local function patient() return {key='driver',label='Driver',age=30,massKg=75,external=true,bleedingLimb=true,bleedingTarget='Open right thigh wound',limb=true,limbTarget='Broken right femur',fieldCare={},completed={},chart={entries={},nextEntry=0},vitals={pulse=100,systolic=100}} end
local clock=0
local function use(p,kit,tool,site,control,dose,route)
 local t,e=med.fieldBegin(p,{tool=tool,site=site,dose=dose or 2,route=route or 'iv'},kit,clock,101)
 assert(t,e);t.incidentStartedAt=0
 for i=1,100 do
  clock=clock+.1;med.fieldContact(t,{held=true,site=site,control=control or .65},clock)
  if med.fieldAdvance(t,p,.1,clock) then return t end
 end
 error('Treatment did not finish')
end
local p,kit=patient(),med.newFieldKit()
assert(not use(p,kit,'exam','head').effective==false);assert(not p.assessed and p.exam.head)
use(p,kit,'exam','chest');assert(not p.assessed)
use(p,kit,'exam','rightArm');assert(p.assessed)
local stock=kit.tourniquets
local wrong=use(p,kit,'tourniquet','leftLeg');assert(wrong.effective==false and not p.fieldCare.bleeding and p.fieldCare.wrongTourniquet)
assert(kit.tourniquets==stock-1)
local good=use(p,kit,'tourniquet','rightLeg');assert(good.effective==true and p.fieldCare.bleeding and not p.fieldCare.wrongTourniquet)
local pressure=patient();pressure.assessed=true
assert(use(pressure,med.newFieldKit(),'dressing','rightLeg',.05).effective==false)
assert(use(pressure,med.newFieldKit(),'collar','neck',.99).effective==false and pressure.fieldCare.airwayPenalty==10)
local access=use(p,kit,'iv','rightArm');assert(access.effective and p.fieldCare.iv.site=='rightArm')
assert(use(p,kit,'fentanyl','leftArm').effective==false and not p.fieldCare.medications)
local dose=use(p,kit,'fentanyl','rightArm',.65,3);assert(dose.effective and #p.fieldCare.medications==1)
local notes={};local function note(_,_,title,text)notes[#notes+1]=title..text end
local at=clock;med.fieldTick(p,.1,note,at,at,false);assert(p.fieldCare.pharmacology.opioid==0)
med.fieldTick(p,5,note,at+5,at+5,false);local one=p.fieldCare.pharmacology.respiratoryDepression;assert(one>0)
use(p,kit,'fentanyl','rightArm',.65,3);med.fieldTick(p,8,note,clock+8,clock+8,false)
local stacked=p.fieldCare.pharmacology.sedation;assert(stacked>2)
use(p,kit,'naloxone','head',.65,3,'in');local reversalAt=clock
med.fieldTick(p,5,note,clock+5,clock+5,false);local reversed=p.fieldCare.pharmacology.sedation;assert(reversed<stacked)
med.fieldTick(p,80,note,clock+80,clock+80,false);assert(p.fieldCare.pharmacology.sedation>reversed,'Reversal should wear off before the opioid')
p.arrest=true;med.fieldTick(p,89,note,500,500,false);assert(not p.fieldCare.medicalDeath)
med.fieldTick(p,2,note,502,502,false);assert(p.fieldCare.medicalDeath)
assert(not med.fieldBegin(p,{tool='naloxone',site='head'},kit,503,104))
local paused=patient();paused.assessed=true;local t=assert(med.fieldBegin(paused,{tool='iv',site='rightArm'},med.newFieldKit(),0,10))
med.fieldContact(t,{held=true,site='rightArm',control=.65},0)
med.fieldAdvance(t,paused,0,0);assert(t.field.elapsed==0)
med.fieldAdvance(t,paused,.1,2);assert(t.field.elapsed==0,'Stale contact cannot advance care')
assert(not med.fieldContact(t,{held=true,site='rightArm',control=math.huge},3))
local child=patient();child.massKg=25;child.assessed=true;child.fieldCare.medications={{drug='fentanyl',amount=1,at=0,route='iv'}}
local adult=patient();adult.assessed=true;adult.fieldCare.medications={{drug='fentanyl',amount=1,at=0,route='iv'}}
med.fieldTick(child,10,note,10,10,false);med.fieldTick(adult,10,note,10,10,false)
assert(child.fieldCare.pharmacology.sedation>adult.fieldCare.pharmacology.sedation)
child.dead=true;local before=child.fieldCare.pharmacology.sedation;med.fieldTick(child,10,function()error('Dead patient changed')end,20,20,false);assert(child.fieldCare.pharmacology.sedation==before)
print('PASS hands-on sites, quality, finite stock, IV route, delayed/stacked drugs, reversal rebound, body mass, death and stale contact.')
local breathing=patient();breathing.assessed=true;breathing.distress=true
assert(use(breathing,med.newFieldKit(),'oxygen','head').effective and breathing.fieldCare.breathing)
local failing=patient();failing.assessed=true;failing.failingBreathing=true
assert(use(failing,med.newFieldKit(),'oxygen','head').effective and not failing.fieldCare.ventilation and not failing.fieldCare.breathing)
assert(use(failing,med.newFieldKit(),'ventilation','head').effective and failing.fieldCare.ventilation)
local misplaced=patient();misplaced.assessed=true;use(misplaced,med.newFieldKit(),'tourniquet','leftLeg');assert(misplaced.fieldCare.badTourniquetSite=='leftLeg')
assert(use(misplaced,med.newFieldKit(),'recheck','leftLeg').effective and not misplaced.fieldCare.wrongTourniquet and not misplaced.fieldCare.badTourniquetSite)
print('PASS oxygen versus ventilation, equipment completion flags and removal of wrong-site equipment.')
