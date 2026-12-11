-- Gameplay physiology and complications. Tuned for the simulator, not clinical protocols.
local M = {version = 1}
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
return M
