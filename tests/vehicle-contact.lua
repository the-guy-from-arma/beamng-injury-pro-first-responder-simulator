local speed,contact,queued,packets=30,false,{},{}
local mt={}
mt.__sub=function(a,b)return setmetatable({x=a.x-b.x,length=function(s)return math.abs(s.x)end},mt)end
obj={getVelocity=function()return setmetatable({x=speed,length=function(s)return math.abs(s.x)end},mt)end,
 getObjectCollisionIds=function(_,ids)if contact then ids[1]=48 end end,getId=function()return 71 end,
 getJBeamFilename=function()return 'testcar'end,queueGameEngineLua=function(_,code)queued[#queued+1]=code end}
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
print('PASS vehicle-VM contact identity, pre-impact delta velocity, pulse, contact deduplication and reset.')
