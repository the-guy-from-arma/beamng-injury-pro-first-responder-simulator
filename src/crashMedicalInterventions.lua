-- Gameplay physiology and complications. Tuned for the simulator, not clinical protocols.
local M = {version = 2}
local function roll(p)
  p.careSeed = ((p.careSeed or 173 + #p.key * 701) * 48271) % 2147483647
  return p.careSeed / 2147483647
end
function M.prompt(id, p)
  local choices = {
    tourniquet = {{id='injured_limb',label='Apply to the bleeding limb'}, {id='other_limb',label='Apply to another limb'}},
    collar = {{id='fit',label='Size and fit cervical collar'}, {id='quick',label='Fit without sizing check'}},
    iv = {{id='secure',label='Establish and secure IV access'}, {id='rapid',label='Rush IV placement'}},
    recheck = {{id='review',label='Inspect wound, collar and IV site'}}
  }
  if not choices[id] then return end
  return {title='Medic 1 · '..id,question='Choose an intervention for '..p.label..'.',step=2,choices=choices[id]}
end
function M.apply(id, choice, p)
  local c=p.fieldCare
  if id=='tourniquet' then
    if not p.external or not p.bleedingLimb then return false,'The active wound is not a limb wound. Bleeding remains uncontrolled.' end
    if choice~='injured_limb' or roll(p)<.12 then
      c.tourniquet=false; c.bleeding=false
      return false,'Tourniquet placement did not control the bleeding. Reassess the wound and try again.'
    end
    c.tourniquet=true; c.bleeding=true; c.woundElapsed=0; c.woundChecked=false
    return true,'Tourniquet secured. External bleeding controlled; internal bleeding can continue. Recheck after movement.'
  elseif id=='collar' then
    c.collar=true; c.collarFit=choice=='fit' and roll(p)>=.06
    c.airwayPenalty=c.collarFit and 0 or 6
    return true,c.collarFit and 'Cervical collar fitted. Movement protection is active; existing spinal injury remains.' or
      'Collar fitted, but breathing has become more difficult. Inspect the fit.'
  elseif id=='iv' then
    if c.iv and c.iv.patent then return false,'An IV is already running. Inspect it before replacing it.' end
    if (c.fluidMl or 0)>=1000 then return false,'The field fluid limit is reached. Arrange hospital care.' end
    if roll(p)<(choice=='rapid' and .38 or .16) then
      c.iv={patent=false,elapsed=0,failed=true}
      return false,'IV access failed. No fluid delivered. Reassess and retry.'
    end
    c.iv={patent=true,elapsed=0,deliveredMl=0,checked=false}
    return true,'IV secured and infusion started. Monitor the site and perfusion; fluids do not replace lost red blood cells.'
  elseif id=='recheck' then
    local issues={}
    if c.wrongTourniquet then c.wrongTourniquet=nil;c.badTourniquetSite=nil;c.placementPain=0;issues[#issues+1]='Incorrect tourniquet removed. Reassess the active wound.' end
    if c.tourniquet and not c.bleeding then c.tourniquet=false;p.completed.tourniquet=nil;issues[#issues+1]='Bleeding control has slipped; replace the tourniquet.' end
    if c.airwayPenalty and c.airwayPenalty>0 then c.airwayPenalty=0;c.collar=false;c.collarFit=false;p.completed.collar=nil;issues[#issues+1]='Poor collar fit corrected. Refit the collar.' end
    if c.iv and (not c.iv.patent or c.iv.deliveredMl>=250) then c.iv=nil;p.completed.iv=nil;issues[#issues+1]='Failed IV removed. New access is available.' end
    if #issues==0 then return true,'Wound, collar and IV site rechecked. No new complication found. Continue monitoring.' end
    return true,table.concat(issues,' ')
  end
end
function M.tick(p, dt, append, elapsed)
  if p.dead or p.state=='handed_off' then return end
  local c=p.fieldCare
  if c.tourniquet and c.bleeding then
    c.woundElapsed=(c.woundElapsed or 0)+dt
    if c.woundElapsed>=45 and not c.woundChecked then
      c.woundChecked=true
      if roll(p)<.12 then
        c.bleeding=false;p.completed.bleeding=nil
        append(p,elapsed,'Bleeding resumed','The dressing/tourniquet loosened. Blood loss is continuing. Recheck and replace bleeding control.')
      end
    end
  end
  local iv=c.iv
  if iv and iv.patent then
    iv.elapsed=iv.elapsed+dt
    if iv.elapsed>=30 and not iv.checked then
      iv.checked=true
      if roll(p)<.10 then
        iv.patent=false
        append(p,elapsed,'IV complication','Swelling at the IV site. Infusion stopped; reassess and replace access.')
      end
    end
    if iv.patent then
      local amount=math.max(0,math.min(dt*4,250-iv.deliveredMl,1000-(c.fluidMl or 0)))
      iv.deliveredMl=iv.deliveredMl+amount;c.fluidMl=(c.fluidMl or 0)+amount
    end
  end
end
-- Hands-on simulation. Dose levels and time constants are game scales, not clinical dosing.
local fieldTools={
 exam={label='Examination',seconds=2.5},monitor={label='Monitor leads',seconds=3},
 dressing={label='Pressure dressing',seconds=5,stock='dressings'},tourniquet={label='Tourniquet',seconds=6,stock='tourniquets'},
 collar={label='Cervical collar',seconds=5,stock='collars'},iv={label='IV access',seconds=6,stock='iv'},
 oxygen={label='Oxygen mask',seconds=3},ventilation={label='Assisted ventilation',seconds=5},
 splint={label='Limb splint',seconds=5,stock='splints'},recheck={label='Equipment inspection',seconds=3},
 fentanyl={label='Fentanyl',seconds=4,stock='fentanyl'},naloxone={label='Naloxone',seconds=3,stock='naloxone'}
}
local sites={head=true,neck=true,chest=true,abdomen=true,pelvis=true,leftArm=true,rightArm=true,leftLeg=true,rightLeg=true}
local function family(site)
 return (site=='leftArm' or site=='rightArm') and 'arms' or (site=='leftLeg' or site=='rightLeg') and 'legs' or site
end
local function woundSite(p,text,site,limbOnly)
 local s=(text or ''):lower();local f=family(site)
 local target=s:find('thigh') or s:find('femur') or s:find('leg') or s:find('knee') or s:find('foot')
 target=target and 'legs' or (s:find('arm') or s:find('hand') or s:find('wrist')) and 'arms' or
  (s:find('head') or s:find('scalp') or s:find('face')) and 'head' or
  (s:find('chest') or s:find('rib')) and 'chest' or s:find('abdomen') and 'abdomen' or nil
 if limbOnly and f~='arms' and f~='legs' then return false end
 if target and f~=target then return false end
 if not target and not limbOnly and not p.external then return false end
 if s:find('left') and (site=='rightArm' or site=='rightLeg') then return false end
 if s:find('right') and (site=='leftArm' or site=='leftLeg') then return false end
 return true
end
function M.newFieldKit() return {dressings=8,tourniquets=4,collars=4,iv=6,splints=4,fentanyl=6,naloxone=4} end
function M.fieldBegin(p,data,kit,clock,token)
 local spec=fieldTools[data.tool]
 if not spec or not sites[data.site] then return nil,'Select equipment and a patient body site.' end
 if p.dead or p.fieldCare.medicalDeath or p.state=='handed_off' then return nil,'This patient is no longer available for treatment.' end
 if data.tool~='exam' and not p.assessed then return nil,'Examine response, chest and circulation before treatment.' end
 local dose=tonumber(data.dose) or 2
 if dose~=1 and dose~=2 and dose~=3 then return nil,'Choose one of the game dose levels.' end
 local route=data.route or 'iv'
 if data.tool=='fentanyl' and route~='iv' and route~='im' then return nil,'This medication route is not supported.' end
 if data.tool=='naloxone' and route~='iv' and route~='in' then return nil,'This medication route is not supported.' end
 if spec.stock and (kit[spec.stock] or 0)<=0 then return nil,'No '..spec.label..' remains in this kit.' end
 if spec.stock then kit[spec.stock]=kit[spec.stock]-1 end
 return {id='field',label=spec.label,key=p.key,provider='ems',medicName='Medic 1',token=token,startedAt=clock,
  field={tool=data.tool,site=data.site,duration=spec.seconds,elapsed=0,score=0,control=.65,dose=dose,route=route,heldUntil=0},
  before=p.vitals,step=1,steps={{at=0,label='Hands-on care'}},endsAt=clock+spec.seconds}
end
function M.fieldContact(task,data,clock)
 local f=task.field
 if not f or not sites[data.site] then return false end
 local level=tonumber(data.control)
 if not level or level~=level or level<0 or level>1 then return false end
 f.site=data.site;f.control=level;f.heldUntil=data.held==true and clock+.65 or 0
 return true
end
local function correctSite(f,p)
 local k,s=f.tool,f.site;local fam=family(s)
 if k=='exam' then return s=='head' or s=='chest' or fam=='arms' end
 if k=='monitor' then return s=='chest' end
 if k=='collar' then return s=='neck' end
 if k=='oxygen' or k=='ventilation' then return s=='head' end
 if k=='iv' then return fam=='arms' end
 if k=='dressing' then return p.external and woundSite(p,p.bleedingTarget,s,false) end
 if k=='tourniquet' then return p.external and p.bleedingLimb and woundSite(p,p.bleedingTarget,s,true) end
 if k=='splint' then return p.limb and woundSite(p,p.limbTarget,s,true) end
 if k=='recheck' then return true end
 if (k=='fentanyl' or k=='naloxone') and f.route=='iv' and p.fieldCare.iv and p.fieldCare.iv.site and p.fieldCare.iv.site~=s then return false end
 if k=='fentanyl' or k=='naloxone' then return f.route=='in' and s=='head' or f.route~='in' and (fam=='arms' or f.route=='im' and fam=='legs') end
 return false
end
local function fieldApply(task,p,clock)
 local f,c=task.field,p.fieldCare;local k=f.tool;local q=task.quality
 if not correctSite(f,p) then
  if k=='tourniquet' then c.wrongTourniquet=true;c.badTourniquetSite=f.site;c.placementPain=(c.placementPain or 0)+3 end
  return false,'Wrong treatment site. The intended problem is still active.'
 end
 if k=='exam' then
  p.exam=p.exam or {};p.exam[family(f.site)]=true
  p.assessed=p.exam.head and p.exam.chest and p.exam.arms or false
  return true,p.assessed and 'Primary examination complete. Recorded injuries are available on the patient.' or
   f.site=='head' and (p.unconscious and 'No response to voice.' or 'The patient responds to voice.') or
   f.site=='chest' and (p.failingBreathing and 'Breathing is failing.' or p.distress and 'Breathing is laboured.' or 'No breathing distress recorded.') or
   p.arrest and 'No pulse detected.' or 'Circulation checked. Inspect the remaining assessment sites.'
 end
 if k=='monitor' then local elapsed=clock-(task.incidentStartedAt or 0);p.monitor=p.monitor or {attachedAt=elapsed,cuffAt=elapsed+4};return true,'Monitor connected; pressure cuff cycling.' end
 if k=='fentanyl' or k=='naloxone' then
  if f.route=='iv' and (not c.iv or not c.iv.patent) then return false,'Medication was not delivered: no patent IV access.' end
  if q<.55 then return false,'Administration was unsuccessful. The prepared medication was consumed.' end
  c.medications=c.medications or {};c.medications[#c.medications+1]={drug=k,level=f.dose,route=f.route,at=clock,time=clock-(task.incidentStartedAt or 0),amount=({.5,1,2})[f.dose]}
  if #c.medications>24 then table.remove(c.medications,1) end
  return true,fieldTools[k].label..' · '..({'small','standard','large'})[f.dose]..' game dose · '..f.route:upper()..'. Onset is delayed; reassess before repeating.'
 end
 if k=='collar' then c.collar=true;c.collarFit=q>=.65 and f.control<.9;c.airwayPenalty=c.collarFit and 0 or 10;p.completed.collar=c.collarFit or nil;return c.collarFit,c.collarFit and 'Collar fitted; movement protection active.' or 'Poor collar fit is compromising breathing. Recheck the collar.' end
 if q<.6 then return false,'Application was not secure. The patient still needs this treatment.' end
 if k=='dressing' or k=='tourniquet' then c.bleeding=true;c.wrongTourniquet=nil;c.badTourniquetSite=nil;c.placementPain=0;if k=='tourniquet' then c.tourniquetSite=f.site else c.dressingSite=f.site end;c.woundElapsed=0;c.woundChecked=false;c.tourniquet=k=='tourniquet' or c.tourniquet;p.completed.bleeding=true;if k=='tourniquet' then p.completed.tourniquet=true end
 elseif k=='iv' then c.iv={patent=true,elapsed=0,deliveredMl=0,checked=false,quality=q,site=f.site};p.completed.iv=true
 elseif k=='oxygen' then c.oxygen=true;if not p.failingBreathing and not p.arrest then c.breathing=true;p.completed.breathing=true end
 elseif k=='ventilation' then c.oxygen=true;c.breathing=true;c.ventilation=true;p.completed.breathing=true
 elseif k=='splint' then c.limb=true;c.splintSite=f.site;p.completed.limb=true
 elseif k=='recheck' then return M.apply('recheck','review',p) end
 return true,'Equipment secured at '..f.site:gsub('(%l)(%u)','%1 %2'):lower()..'. Reassess the patient as their condition changes.'
end
function M.fieldAdvance(task,p,dt,clock)
 local f=task.field
 if clock<=f.heldUntil then
  local quality=math.max(0,1-math.abs(f.control-.65)/.4)
  if not correctSite(f,p) then quality=0 end
  f.elapsed=f.elapsed+dt;f.score=f.score+quality*dt
 else
  local loss=math.min(f.elapsed,dt*.35);local ratio=f.elapsed>0 and f.score/f.elapsed or 0
  f.elapsed=f.elapsed-loss;f.score=math.max(0,f.score-loss*ratio)
 end
 task.endsAt=clock+math.max(0,f.duration-f.elapsed)
 task.quality=f.elapsed>0 and f.score/f.elapsed or 0
 if f.elapsed<f.duration then return false end
 task.effective,task.result=fieldApply(task,p,clock)
 return true
end
function M.fieldTick(p,dt,append,elapsed,clock,doingCpr)
 if p.dead or p.state=='handed_off' or p.fieldCare.medicalDeath then return end
 local c=p.fieldCare;local opioid,reversal=0,0
 for _,med in ipairs(c.medications or {}) do
  local age=math.max(0,clock-med.at)
  local exposure=med.amount*(1-math.exp(-age/(med.route=='im' and 12 or med.drug=='fentanyl' and 4 or 2)))*math.exp(-age/(med.drug=='fentanyl' and 160 or 48))
  if med.drug=='fentanyl' then opioid=opioid+exposure else reversal=reversal+exposure end
 end
 local susceptibility=75/math.max(25,p.massKg or 75)*(p.age and p.age>=65 and 1.2 or 1)
 local effective=math.max(0,opioid-reversal*1.8)*susceptibility
 local was=c.pharmacology or {}
 if c.medications then c.pharmacology={analgesia=effective,sedation=effective,respiratoryDepression=math.max(0,effective-.6),hypotension=math.max(0,effective-.6),opioid=opioid,reversal=reversal} end
 if effective>.3 and (was.analgesia or 0)<=.3 then append(p,elapsed,'Medication response','Analgesic effect is rising; continue monitoring breathing and pressure.',nil,p.vitals,'Medic 1') end
 if effective>.9 and (was.sedation or 0)<=.9 then append(p,elapsed,'Medication response','Sedation is increasing. Check ventilation and perfusion.',nil,p.vitals,'Medic 1') end
 if effective<.45 and (was.sedation or 0)>=.45 then append(p,elapsed,'Medication response','Opioid effect reduced. Continue watching for renewed respiratory depression.',nil,p.vitals,'Medic 1') end
 if c.wrongTourniquet then c.placementPain=math.min(12,(c.placementPain or 0)+dt*.03) end
 if p.arrest then
  c.arrestExposure=(c.arrestExposure or 0)+dt*(doingCpr and .35 or 1)
  if c.arrestExposure>=90 then
   c.medicalDeath=true;c.medicalCause='Prolonged cardiac arrest during scene care'
   append(p,elapsed,'Clinical deterioration',c.medicalCause,nil,p.vitals,'Medic 1')
  end
 else c.arrestExposure=0 end
end

return M
