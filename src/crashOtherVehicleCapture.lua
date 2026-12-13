-- Vehicle-VM contact evidence. No proximity-based patient creation.
local M={}
local previous, contacts, pending, history, time=nil,{}, {},{},0
local function reset() previous=nil;contacts={};pending={};history={};time=0 end
function M.updateGFX(dt)
  if not dt or dt<=0 then return end
  time=time+dt
  local velocity=obj:getVelocity()
  -- BeamNG samples native contacts into this table before it calls extension updateGFX.
  local ids=mapmgr and mapmgr.objectCollisionIds
  if not ids then
    ids={}
    obj:getObjectCollisionIds(ids)
  end
  local current={}
  for _,id in ipairs(ids) do
    current[id]=true
    if not contacts[id] and not pending[id] then pending[id]={started=time,velocity=history[1] and history[1].velocity or previous or velocity,deltaV=0,peakG=0} end
  end
  for id,s in pairs(pending) do
    s.deltaV=math.min(100,math.max(s.deltaV,(velocity-s.velocity):length()))
    local sensors=sensors or {}
    s.peakG=math.min(200,math.max(s.peakG,math.sqrt((sensors.gx2 or 0)^2+(sensors.gy2 or 0)^2+(sensors.gz2 or 0)^2)/9.81))
    if time-s.started>=.4 then
      local data={vehicleId=obj:getId(),otherId=id,deltaV=s.deltaV,peakG=s.peakG}
      obj:queueGameEngineLua('if extensions.crashEmergencyResponse and extensions.crashEmergencyResponse.recordVehicleContact then extensions.crashEmergencyResponse.recordVehicleContact('..serialize(data)..') end')
      pending[id]=nil
    end
  end
  contacts=current;previous=velocity
  history[#history+1]={time=time,velocity=velocity}
  while #history>1 and history[1].time<time-.2 do table.remove(history,1) end
end
M.onReset=reset
M.onInit=reset
return M
