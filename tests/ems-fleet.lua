local Vector = {}
Vector.__index = Vector
function vec3(x, y, z)
  if type(x) == 'table' then return vec3(x.x, x.y, x.z) end
  return setmetatable({x=x, y=y, z=z or 0}, Vector)
end
function Vector.__add(a,b) return vec3(a.x+b.x,a.y+b.y,a.z+b.z) end
function Vector.__sub(a,b) return vec3(a.x-b.x,a.y-b.y,a.z-b.z) end
function Vector.__mul(a,b) return vec3(a.x*b,a.y*b,a.z*b) end
function Vector:dot(b) return self.x*b.x+self.y*b.y+self.z*b.z end
function Vector:squaredDistance(b) local diff = self-b; return diff:dot(diff) end
function Vector:distance(b) return math.sqrt(self:squaredDistance(b)) end
function Vector:length() return math.sqrt(self:dot(self)) end
function Vector:normalized() local n=self:length(); return n>0 and self*(1/n) or vec3(0,0,0) end
function Vector:cross(b) return vec3(self.y*b.z-self.z*b.y,self.z*b.x-self.x*b.z,self.x*b.y-self.y*b.x) end
function Vector:xnormOnLine(a,b) local edge=b-a; return (self-a):dot(edge)/edge:dot(edge) end

local nodes, graph, cars, traffic = {}, {}, {}, {}
for i=-11,11 do
  nodes[i], graph[i] = {pos = vec3(20*i, 0, 0), radius = 4, links = {}}, {}
end
for i=-11,10 do
  local edge = {drivability = 1, oneWay = true, inNode = i, gated = 0}
  nodes[i].links[i+1] = edge
  graph[i][i+1], graph[i+1][i] = edge, edge
end
map = {findClosestRoad=function() return 0,1,0 end, getMap=function() return {nodes=nodes} end,
  getGraphpath=function() return {graph=graph} end, getRoadRules=function() return {} end,
  surfaceNormal=function() return vec3(0,0,1) end}
function quatFromDir(direction) return direction end
local sealed = false
function castRayStatic(pos, direction, distance)
  if direction.z < -.5 then return math.min(pos.z, distance) end
  return sealed and 0 or distance
end
function overlapsOBB_OBB(a, ax, ay, az, b, bx, by, bz)
  local diff = a-b
  return math.abs(diff.x) <= math.abs(ax.x) + math.abs(ay.x) + bx.x and
    math.abs(diff.y) <= math.abs(ax.y) + math.abs(ay.y) + by.y and math.abs(diff.z) <= az.z + bz.z
end
function getObjectByID(id) return cars[id] end
function getAllVehicles() local out={}; for _, car in pairs(cars) do out[#out+1]=car end; return out end
local function makeVehicle(id, pos, dir)
  local car = {pos=pos, dir=dir, commands={}, fields={}, speed=vec3(0,0,0)}
  car.getId=function() return id end
  car.getPosition=function() return car.pos end
  car.getVelocity=function() return car.speed end
  car.getDirectionVector=function() return car.dir end
  car.getActive=function() return true end
  car.getWorldBox=function()
    return {getCenter=function() return car.pos + vec3(0,0,1.2) end, getExtents=function() return vec3(5,2,2.4) end}
  end
  car.isPlayerControlled=function() return id==1 end
  car.setDynDataFieldbyName=function(_,field,_,value) car.fields[field]=value end
  car.getDynDataFieldbyName=function(_,field) return car.fields[field] end
  car.queueLuaCommand=function(_,command) car.commands[#car.commands+1]=command end
  car.delete=function() cars[id]=nil end
  cars[id]=car
  return car
end

local dir=vec3(1,0,0)
local subject=makeVehicle(1,vec3(5,0,0),dir)
local movable=makeVehicle(2,vec3(25,-2,0),dir)
local damaged=makeVehicle(3,vec3(31,-2,0),dir)
traffic[1]={isAi=true,role={name='standard'}}
traffic[2]={isAi=true,role={name='standard'}}
traffic[3]={isAi=true,role={name='standard'},damage=450}
gameplay_traffic={getTrafficData=function() return traffic end,respawnVehicle=function(id,pos)
  assert(id==2); cars[id].pos=pos
end}
gameplay_traffic_trafficUtils={
  checkSpawnPoint=function(pos) return math.abs(pos.y)<=4 end,
  findSpawnPointOnRoute=function() return {pos=vec3(280,0,0),dir=dir,n1=1,n2=2}, true end,
  finalizeSpawnPoint=function(pos,heading) return pos,heading end
}
local count=10
local models, plates, configs={}, {}, {}
core_vehicles = {spawnNewVehicle=function(model,opt)
  count=count+1
  models[count]=model
  plates[count]=opt.licenseText
  configs[count]=opt.config
  assert(opt.autoEnterVehicle==false and opt.safeSpawn and opt.centeredPosition)
  local distance = opt.pos:distance(subject.pos)
  assert(distance >= 11 and distance <= 72)
  return makeVehicle(count,opt.pos,opt.rot)
end}
local module=dofile('src/crashEmergencyFleet.lua')
local fleet=module.begin(subject, 'scene-1')
local units={police={status='responding'},ems={status='responding'},engine={status='responding'},ladder={status='responding'}}
module.step(fleet,units,0,true)
assert(fleet.vehicles.police and not fleet.vehicles.ems)
assert(units.police.status=='responding')
module.step(fleet,units,1,true)
assert(units.police.status=='on_scene')
assert(fleet.vehicles.ems and models[fleet.vehicles.ems.id]=='van' and units.ems.status=='responding')
local medic=fleet.vehicles.ems
cars[medic.id].speed=dir*4
module.step(fleet,units,2,true)
assert(units.ems.status=='responding')
cars[medic.id].speed=vec3(0,0,0)
local arrived=module.step(fleet,units,3,true)
assert(arrived[1]=='ems' and units.ems.status=='on_scene')
module.step(fleet,units,4,true)
assert(units.engine.status=='on_scene' and units.ladder.status=='on_scene')
for id=11,14 do
  for _, command in ipairs(cars[id].commands) do
    assert(command:find('parkingbrake',1,true))
    assert(not command:find('driveUsingPath',1,true))
  end
end
assert(movable.pos.x==25 and damaged.pos.x==31 and subject.pos.x==5)
module.clearTraffic(fleet, 5)
module.step(fleet,units,5,true)
assert(fleet.trafficCleared==1 and movable.pos.x==280 and damaged.pos.x==31 and subject.pos.x==5)
units.coroner = {status='responding'}
for time = 6, 12 do module.step(fleet,units,time,true) end
assert(units.coroner.status=='on_scene' and models[fleet.vehicles.coroner.id]=='van')
local coronerId = fleet.vehicles.coroner.id
module.finish(fleet)
assert(not cars[11] and not cars[12] and not cars[13] and not cars[14] and not cars[coronerId] and cars[1] and cars[2] and cars[3])

map.getMap=function() return {nodes={}} end
map.findClosestRoad=function() return nil end
fleet=module.begin(subject, 'scene-2')
for key in pairs(units) do units[key]={status='responding'} end
module.step(fleet,units,0,true)
assert(fleet.vehicles.police, 'A clear lot can be staged even without a navigation graph')
module.finish(fleet)

sealed = true
fleet=module.begin(subject, 'scene-3')
for key in pairs(units) do units[key]={status='responding'} end
for time=0,24 do module.step(fleet,units,time,false) end
assert(next(fleet.vehicles)==nil and units.ems.status=='unavailable')
print('Fleet passed direct staging, parking validation, selective traffic clearing, cleanup, and open- and blocked-ground checks.')

sealed = false
fleet = module.begin(subject, 'mutual-aid')
units = {
  police2 = {status='responding', order=2, plate='POLICE 2', role='police', arrivalDue=6},
  countyEms = {status='responding', order=7, plate='CNTY M3', role='ems', arrivalDue=45}
}
module.step(fleet, units, 5, false)
assert(not next(fleet.vehicles))
module.step(fleet, units, 6, false)
assert(fleet.vehicles.police2 and not fleet.vehicles.countyEms)
assert(plates[fleet.vehicles.police2.id]=='POLICE 2')
module.step(fleet, units, 7, false)
assert(units.police2.status=='on_scene')
module.step(fleet, units, 44, false)
assert(not fleet.vehicles.countyEms)
module.step(fleet, units, 45, false)
assert(models[fleet.vehicles.countyEms.id]=='van' and plates[fleet.vehicles.countyEms.id]=='CNTY M3')
assert(units.countyEms.status=='responding')
module.step(fleet, units, 46, false)
assert(units.countyEms.status=='on_scene')
module.finish(fleet)

local installed = {
  ['/vehicles/bastion/bcpolice.pc'] = true,
  ['/vehicles/roamer/bcsheriff.pc'] = true,
  ['/vehicles/bastion/calhighway.pc'] = true,
  ['/vehicles/van/bcgenmedtype2.pc'] = true,
  ['/vehicles/van/bcemstype2.pc'] = true,
  ['/vehicles/van/bcems.pc'] = true,
  ['/vehicles/mtlfiretruck/Belasco Fire Dept.pc'] = true,
  ['/vehicles/mtlfiretruck/Firwood Fire Dept.pc'] = true
}
FS = {fileExists = function(_, path) return installed[path] end}
fleet = module.begin(subject, 'pack-dependencies-missing')
units = {police = {status='responding'}, ems = {status='responding'}}
for time = 0, 3 do module.step(fleet, units, time, false) end
assert(configs[fleet.vehicles.police.id] == 'police_v8_awd_A')
assert(configs[fleet.vehicles.ems.id] == 'ambulance')
module.finish(fleet)

installed['/vehicles/crownvic/info.json'] = true
installed['/vehicles/van/type2ambu_van_roof_kemro.jbeam'] = true
installed['/vehicles/van/ambuinterior_hseries_kemro.jbeam'] = true
fleet = module.begin(subject, 'department-fleet')
units = {
  police = {status='responding', role='police', order=1},
  ems = {status='responding', role='ems', order=2},
  engine = {status='responding', role='engine', order=3},
  countyEngine = {status='responding', role='engine', department='County Fire', order=4},
  countyPolice = {status='responding', role='police', department='County Sheriff', order=5},
  statePolice = {status='responding', role='police', department='State Patrol', order=6},
  countyEms = {status='responding', role='ems', department='County EMS', order=7},
  countyEms2 = {status='responding', role='ems', department='County EMS', order=8}
}
for time = 0, 14 do module.step(fleet, units, time, false) end
for key, config in pairs({
  police='bcpolice', ems='bcgenmedtype2', engine='Belasco Fire Dept', countyEngine='Firwood Fire Dept',
  countyPolice='bcsheriff', statePolice='calhighway', countyEms='bcemstype2', countyEms2='bcems'
}) do
  assert(units[key].status == 'on_scene' and configs[fleet.vehicles[key].id] == config, key)
end
module.finish(fleet)
