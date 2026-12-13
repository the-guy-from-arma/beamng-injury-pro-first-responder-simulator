-- Estimated game patients for contacted vehicles without a local Injury Mod occupant model.
local M = {}
local function clamp(n,a,b) return math.max(a,math.min(b,n)) end
function M.create(evidence, seat)
  seat = seat or {}
  local dv=clamp(tonumber(evidence.deltaV) or 0,0,100)
  local g=clamp(tonumber(evidence.peakG) or 0,0,200)
  local level=dv>=14 and 4 or dv>=8 and 3 or dv>=3 and 2 or g>=8 and 2 or 1
  local findings={}
  if level>=2 then findings[#findings+1]={title='Simulated chest contusion',region='chest',severity=level>=3 and 'Serious' or 'Moderate'} end
  if level>=3 then findings[#findings+1]={title='Simulated right lower-leg fracture with open wound',region='lowerLeg',severity='Serious'} end
  if level>=4 then findings[#findings+1]={title='Suspected simulated internal injury',region='abdomen',severity='Severe'} end
  return {key=seat.key or 'driver',seatLabel=seat.label or 'Driver',age=seat.age,massKg=seat.massKg,
    restraint=seat.restraint,identity=seat.identity,injured=level>=2,maxSeverity=level,critical=level>=4,unconscious=level>=4,
    distress=level>=3,failingBreathing=false,internal=level>=4,external=level>=3,limb=level>=3,
    bleedingLimb=level>=3,bleedingTarget='Right lower-leg open wound',limbTarget='Right lower-leg fracture',
    bleeding=level>=3 and 180 or 0,neckRisk=level>=2,findings=findings,
    summary=level>=2 and 'Estimated crash injuries from this vehicle’s measured impact. Examine and reassess.' or 'No major injury generated from the recorded contact; assessment is still required.',
    vitals={pulse=level>=3 and 112 or 82,oxygen=level>=3 and 92 or 98,respiration=level>=3 and 25 or 16,
      systolic=level>=4 and 98 or 120,diastolic=level>=4 and 64 or 78,lostMl=0,remainingMl=5250,bleed=level>=3 and 180 or 0}}
end
function M.advance(p,dt)
  if p.dead or p.state=='handed_off' then return end
  local c=p.fieldCare or {};local v=p.vitals
  local bleed=(p.external and (c.bleeding and .08 or 1)*(p.bleeding or 0) or 0)+(p.internal and 120 or 0)
  local lost=clamp((p.secondaryLost or v.lostMl or 0)+bleed*dt/60,0,5250)
  p.secondaryLost=lost
  local loss=lost/5250;local drug=c.pharmacology or {};local depression=drug.respiratoryDepression or 0
  local pressure=clamp(120-loss*155-(p.critical and 18 or 0)-(drug.hypotension or 0)*24+math.min(8,(c.fluidMl or 0)*.012),0,180)
  local respiration=c.ventilation and 12 or math.max(0,(p.distress and 25 or 16)-depression*10)
  local target=clamp((c.ventilation and 94 or c.breathing and 96 or p.distress and 91 or 98)-(c.airwayPenalty or 0)-(c.ventilation and 0 or depression*18)-loss*20,0,100)
  local oxygen=(p.secondaryOxygen or v.oxygen or 98)+(target-(p.secondaryOxygen or v.oxygen or 98))*math.min(1,dt*.15)
  p.secondaryOxygen=oxygen
  local collapse=respiration<4 or oxygen<65 or pressure<50
  p.secondaryCollapse=collapse and (p.secondaryCollapse or 0)+dt or 0
  if p.secondaryCollapse>6 then p.arrest=true end
  v.pulse=p.arrest and 0 or math.floor(clamp(82+(p.injured and 18 or 0)+loss*100-(drug.analgesia or 0)*5,35,190))
  v.oxygen=math.floor(oxygen);v.respiration=math.floor(respiration);v.systolic=math.floor(pressure);v.diastolic=math.floor(pressure*.65)
  v.lostMl=lost;v.remainingMl=5250-lost;v.bleed=bleed;p.bloodShare=1-loss
  p.unconscious=p.critical or p.arrest or (drug.sedation or 0)>1.3
  p.failingBreathing=respiration<6;p.distress=p.injured and (p.critical or respiration>22) or respiration<10
  return p
end
return M
