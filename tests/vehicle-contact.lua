local speed,contact,queued,packets=30,false,{},{}
local mt={}
mt.__sub=function(a,b)return setmetatable({x=a.x-b.x,length=function(s)return math.abs(s.x)end},mt)end
obj={getVelocity=function()return setmetatable({x=speed,length=function(s)return math.abs(s.x)end},mt)end,
 getObjectCollisionIds=function(_,ids)if contact then ids[1]=48 end end,getId=function()return 71 end,
 queueGameEngineLua=function(_,code)queued[#queued+1]=code end}
sensors={gx2=98.1,gy2=0,gz2=0}
serialize=function(data)packets[#packets+1]=data;return '{}'end
local capture=dofile('src/crashOtherVehicleCapture.lua')
capture.updateGFX(.1);speed=8;contact=true;capture.updateGFX(.1);speed=2
for i=1,8 do capture.updateGFX(.1)end
assert(#packets==1 and packets[1].vehicleId==71 and packets[1].otherId==48 and packets[1].deltaV==28)
assert(math.abs(packets[1].peakG-10)<.01)
capture.updateGFX(0);assert(#packets==1,'Pause cannot generate contact')
capture.onReset();contact=false;capture.updateGFX(.1);contact=true
for i=1,8 do capture.updateGFX(.1)end
assert(#packets==2,'A reset releases old contact bookkeeping')

-- In a running vehicle, mapmgr.sendTracking has already sampled the collision IDs this frame.
-- The extension must consume that snapshot instead of requesting another native sample.
capture.onReset();speed=28
mapmgr={objectCollisionIds={}}
obj.getObjectCollisionIds=function()error('Stock vehicle already sampled the collision IDs')end
capture.updateGFX(.1)
mapmgr.objectCollisionIds[1]=62;speed=3;capture.updateGFX(.1)
mapmgr.objectCollisionIds[1]=nil;speed=2
for i=1,6 do capture.updateGFX(.1)end
assert(#packets==3 and packets[3].vehicleId==71 and packets[3].otherId==62 and packets[3].deltaV==26)
print('PASS vehicle-VM stock contact snapshot, brief contact, pre-impact delta velocity, pulse, deduplication and reset.')
