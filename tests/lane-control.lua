local vehicles, traffic = {}, {}
local replay = {state = 'inactive'}
core_replay = {getState = function() return replay.state end}
gameplay_traffic = {getTrafficData = function() return traffic end}
getObjectByID = function(id) return vehicles[id] end

-- Geometry has its own tests. Give this test a deterministic lane match to
-- exercise traffic eligibility, speed changes, and VE command restoration.
local lane = {id = 'travel-right', center = {x = 100, y = 0, z = 0}}
extensions = {crashLaneGeometry = {matchApproach = function(selected, pos, direction, range)
  local distance = selected.center.x - pos.x
  if math.abs(pos.y - selected.center.y) < 1.5 and math.abs(pos.z - selected.center.z) < 2
      and direction.x > .8 and distance >= -6 and distance <= range then
    return distance
  end
end}}

local function addVehicle(id, x, y, speed, options)
  options = options or {}
  local vehicle = {
    pos = {x = x, y = y, z = options.z or 0}, direction = {x = options.direction or 1},
    speed = speed, fields = {}, commands = 0,
    state = {mode = options.mode or 'traffic', speedMode = options.speedMode or 'legal',
      routeSpeed = options.routeSpeed, aggression = .6, avoidCars = 'on'},
  }
  local env = setmetatable({
    playerInfo = {anyPlayerSeated = options.player == true},
    ai = {
      getState = function() return vehicle.state end,
      setSpeed = function(value) vehicle.state.routeSpeed = value end,
      setSpeedMode = function(value) vehicle.state.speedMode = value end,
      setMode = function(value)
        assert(options.allowDetour, 'Only an explicit detour may switch AI mode')
        vehicle.state.mode = value
      end,
      setPath = function(path) vehicle.path = path end,
      setAvoidCars = function(value) vehicle.state.extAvoidCars = value end,
      driveInLane = function(value) vehicle.state.driveInLaneFlag = value end,
      laneChange = function(_, distance, lateral) vehicle.merge = {distance, lateral} end,
    },
  }, {__index = _G})
  env._G = env
  function vehicle:getActive() return self.active ~= false end
  function vehicle:isPlayerControlled() return env.playerInfo.anyPlayerSeated end
  function vehicle:getPosition() return self.pos end
  function vehicle:getDirectionVector() return self.direction end
  function vehicle:getVelocity() return {length = function() return self.speed end} end
  function vehicle:getDynDataFieldbyName(field) return self.fields[field] or '' end
  function vehicle:setDynDataFieldbyName(field, _, value) self.fields[field] = value end
  function vehicle:queueLuaCommand(command)
    self.commands = self.commands + 1
    local apply
    if setfenv then apply = setfenv(assert(loadstring(command)), env)
    else apply = assert(load(command, nil, 't', env)) end
    apply()
  end
  vehicles[id] = vehicle
  traffic[id] = {isAi = options.isAi ~= false, reserved = options.reserved, hasTrailer = options.trailer,
    role = {name = options.role or 'standard'}}
  return vehicle
end

local controller = dofile('src/crashLaneControl.lua')
local state = controller.new('test-incident')
local approaching = addVehicle(1, 73, 0, 16, {routeSpeed = 17})
local stopped = addVehicle(2, 91, 0, .1, {mode = 'random', speedMode = 'off'})
local parallel = addVehicle(3, 90, 3.5, 20)
local opposing = addVehicle(4, 96, 0, 18, {direction = -1})
local player = addVehicle(5, 91, 0, .1, {player = true})
local responder = addVehicle(6, 92, 0, 22)
local reserved = addVehicle(7, 92, 0, 22, {reserved = 'police'})
local beyond = addVehicle(8, 103, 0, 22)
local bridge = addVehicle(9, 91, 0, 22, {z = 8})
local manual = addVehicle(10, 91, 0, 10)
local differentScene = addVehicle(11, 91, 0, 10)
local buffered = addVehicle(12, 40, 0, 9)
local trailer = addVehicle(13, 91, 0, 14, {trailer = true})
local parked = addVehicle(14, 91, 0, 14, {isAi = false})
local police = addVehicle(15, 91, 0, 14, {role = 'police'})
manual.fields.injurySceneTraffic = state.tag
differentScene.fields.injurySceneTraffic = 'a-different-incident'
local equipmentReleases = 0
local function releaseEquipment(id)
  assert(id == 10)
  equipmentReleases = equipmentReleases + 1
  manual.fields.injurySceneTraffic = ''
end

local counts = controller.update(state, {lane}, .2, {[6] = true}, releaseEquipment)
assert(counts.stopping == 2 and counts.held == 1)
assert(counts.byLane[lane.id].stopping == 2 and counts.byLane[lane.id].held == 1)
assert(approaching.state.speedMode == 'limit' and approaching.state.routeSpeed < 16)
assert(stopped.state.speedMode == 'limit' and stopped.state.routeSpeed == 0)
assert(approaching.fields.injuryLaneControl == state.tag)
assert(manual.fields.injuryLaneControl == state.tag and equipmentReleases == 1)
for _, untouched in ipairs({parallel, opposing, player, responder, reserved, beyond, bridge, differentScene,
    buffered, trailer, parked, police}) do
  assert(untouched.commands == 0, 'Only approaching traffic in the covered lane should be controlled')
end

approaching.pos.x, approaching.speed = 90, .2
counts = controller.update(state, {lane}, .2, {[6] = true}, releaseEquipment)
assert(counts.held == 2 and approaching.state.routeSpeed == 0)
approaching.pos.x = 104
controller.update(state, {lane}, .2, {[6] = true}, releaseEquipment)
assert(approaching.state.routeSpeed == 0, 'A short overshoot must not release a vehicle into the crash')
approaching.pos.y = 3.5
controller.update(state, {lane}, .2, {[6] = true}, releaseEquipment)
assert(approaching.state.speedMode == 'legal' and approaching.state.routeSpeed == 17)
assert(approaching.fields.injuryLaneControl == '')
assert(approaching.state.mode == 'traffic' and approaching.state.aggression == .6 and approaching.state.avoidCars == 'on')

manual.state.speedMode, manual.state.routeSpeed = 'set', 7
controller.update(state, {lane}, 1.2, {[6] = true}, releaseEquipment)
assert(manual.state.speedMode == 'limit' and manual.state.routeSpeed == 0, 'Closure should survive a separate speed update')
stopped.state.speedMode, stopped.state.routeSpeed = 'set', 5
counts = controller.update(state, {}, 0)
assert(counts.held == 0 and counts.stopping == 0)
assert(manual.state.speedMode == 'set' and manual.state.routeSpeed == 7, 'Resume the latest pre-limit speed setting')
assert(stopped.state.mode == 'random' and stopped.state.speedMode == 'set' and stopped.state.routeSpeed == 5,
  'Do not overwrite an external setting changed after the last closure update')

counts = controller.update(state, {lane}, .2, {[6] = true})
assert(counts.held > 0)
controller.onReplayStateChanged({state = 'playback'})
assert(not next(state.vehicles) and stopped.fields.injuryLaneControl == '')
replay.state = 'playback'
counts = controller.update(state, {lane}, 1)
assert(counts.held == 0 and counts.stopping == 0)
replay.state = 'inactive'
controller.update(state, {lane}, .2, {[6] = true})
controller.onVehicleResetted(2)
assert(stopped.fields.injuryLaneControl == '' and state.vehicles[2] == nil)
controller.onClientEndMission()
assert(not next(state.vehicles) and manual.fields.injuryLaneControl == '')

local parkedAtMarker = addVehicle(16, 68, 0, .2)
lane.stopOffset = 32
controller.update(state, {lane}, .2, {[6] = true})
assert(parkedAtMarker.state.routeSpeed == 0, 'Stop upstream of physical equipment placed ahead of a wreck')
lane.stopOffset = nil
controller.update(state, {lane}, .2, {[6] = true})
assert(parkedAtMarker.state.routeSpeed > 0, 'A removed physical marker must release its earlier stopping point')
controller.clear(state)

local vector = {}
vector.__index = vector
function vec3(x, y, z) return setmetatable({x = x, y = y, z = z or 0}, vector) end
function vector.__sub(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
function vector:dot(other) return self.x * other.x + self.y * other.y + self.z * other.z end
function vector:distance(other) local delta = self - other return math.sqrt(delta:dot(delta)) end
function vector:cross() return vec3(0, 1, 0) end
function vector:normalized() return self end
local function movingVehicle(id, x, y, speed, allowDetour)
  local vehicle = addVehicle(id, x, y, speed, {allowDetour = allowDetour, routeSpeed = 14, speedMode = 'set'})
  vehicle.pos = vec3(x, y, 0)
  function vehicle:getId() return id end
  function vehicle:getVelocity()
    return {length = function() return self.speed end, dot = function(_, axis) return self.speed * axis.x end}
  end
  return vehicle
end
vehicles, traffic = {}, {}
local openLane = {id = 'open', center = {x = 100, y = 3.5, z = 0}}
local sourceCar = movingVehicle(21, 61, 0, 10)
local beside = movingVehicle(22, 58, 3.5, 13)
function getAllVehicles() return {sourceCar, beside} end
extensions.crashLaneGeometry.mergeWaypoint = function(_, _, remaining, advance)
  return vec3(100 - remaining + advance, 3.5, 0), vec3(1, 0, 0), 3.5, 3.5
end
extensions.crashLaneGeometry.pointUpstream = function(_, remaining)
  return vec3(100 - remaining, 3.5, 0), nil, nil, 3.5
end
local flow = {key = 'partial', merges = {[lane.id] = openLane}, diversions = {}}
sourceCar.speed, beside.pos.x = .1, 130
counts = controller.update(state, {lane}, .2, nil, nil, flow)
assert(counts.merging == 0 and not sourceCar.merge, 'A newly moving car needs time to initialize its native route')
sourceCar.speed, beside.pos.x = 10, 58
counts = controller.update(state, {lane}, .2, nil, nil, flow)
assert(counts.merging == 0 and not sourceCar.merge, 'Yield to a car in the adjacent lane')
beside.pos.x = 130
counts = controller.update(state, {lane}, .2, nil, nil, flow)
assert(counts.merging == 1 and sourceCar.merge[2] == 3.5 and sourceCar.state.mode == 'traffic')
sourceCar.pos.x, sourceCar.pos.y = 76, 3.5
counts = controller.update(state, {lane}, .2, nil, nil, flow)
assert(counts.merging == 0 and sourceCar.state.routeSpeed == 14 and sourceCar.fields.injuryLaneControl == '')

vehicles, traffic = {}, {}
local routed = movingVehicle(23, 58, 0, 10, true)
routed.state.driveInLaneFlag = 'on'
flow = {key = 'full', merges = {}, diversions = {[lane.id] = true}, closed = {lane}}
extensions.crashTrafficDetour = {find = function(_, position)
  if position.x < 80 then return {waypoints = {'A', 'B', 'open side street'}, position = vec3(180, 12), length = 130} end
end}
counts = controller.update(state, {lane}, .2, nil, nil, flow)
assert(counts.detouring == 1 and routed.path[1] == 'B' and routed.path[2] == 'open side street' and routed.state.mode == 'manual')
assert(routed.state.extAvoidCars == 'on' and routed.state.routeSpeed == 12)
counts = controller.update(state, {}, 0, nil, nil)
assert(counts.detouring == 0 and routed.state.mode == 'traffic' and routed.state.speedMode == 'set' and routed.state.routeSpeed == 14)
routed.pos.x, routed.speed = 89, .2
counts = controller.update(state, {lane}, .2, nil, nil, flow)
assert(counts.held == 1 and counts.detouring == 0 and routed.state.routeSpeed == 0,
  'Traffic waits if a safe detour cannot be found')
controller.clear(state)

print('PASS traffic holds, merge gaps, native lane changes, detour ownership, speed restoration and cleanup.')
