local M = {dependencies = {'crashLaneGeometry', 'crashTrafficDetour'}}
local ownershipField = 'injuryLaneControl'
local equipmentField = 'injurySceneTraffic'
local instances = {}
local scanInterval = .16
local refreshInterval = 1
local stopBuffer = 12
local comfortableDeceleration = 3.6
local maxApproach = 185
local mergeLimit, detourLimit = 9, 12

-- Holds and merges retain the car's existing traffic route. Detours use a
-- validated native road path until the car clears the closure.
local setSpeedLimit = [[
  local tag, requested = %q, %.2f
  local current = ai.getState()
  if (playerInfo and playerInfo.anyPlayerSeated)
      or (current.mode ~= 'traffic' and current.mode ~= 'random') then return end
  local saved = rawget(_G, 'injuryProLaneSpeed')
  if not saved or saved.tag ~= tag then
    saved = {tag = tag}
    rawset(_G, 'injuryProLaneSpeed', saved)
  end
  if saved.applied == nil or current.speedMode ~= 'limit' or current.routeSpeed ~= saved.applied then
    saved.mode, saved.speed = current.speedMode, current.routeSpeed
  end
  if (saved.mode == 'set' or saved.mode == 'limit') and type(saved.speed) == 'number' and saved.speed >= 0 then
    requested = math.min(requested, saved.speed)
  end
  ai.setSpeed(requested)
  ai.setSpeedMode('limit')
  saved.applied = requested
]]

local restoreSpeed = [[
  local saved = rawget(_G, 'injuryProLaneSpeed')
  if not saved or saved.tag ~= %q then return end
  local current = ai.getState()
  if current.speedMode == 'limit' and current.routeSpeed == saved.applied then
    ai.setSpeed(saved.speed)
    ai.setSpeedMode(saved.mode)
  end
  rawset(_G, 'injuryProLaneSpeed', nil)
]]

local mergeIntoLane = [[
  local distance, displacement = %.2f, %.2f
  local current = ai.getState()
  if (playerInfo and playerInfo.anyPlayerSeated) or not ai.laneChange
      or (current.mode ~= 'traffic' and current.mode ~= 'random') then return end
  ai.laneChange(nil, distance, displacement)
]]

local startDetour = [[
  local tag, speed, path = %q, %.2f, {%s}
  local current = ai.getState()
  if (playerInfo and playerInfo.anyPlayerSeated) or not ai.setPath
      or (current.mode ~= 'traffic' and current.mode ~= 'random') then return end
  local saved = rawget(_G, 'injuryProLaneSpeed')
  local speedMode, routeSpeed = current.speedMode, current.routeSpeed
  if saved and saved.tag == tag and speedMode == 'limit' and routeSpeed == saved.applied then
    speedMode, routeSpeed = saved.mode, saved.speed
  end
  if (speedMode == 'set' or speedMode == 'limit') and type(routeSpeed) == 'number' and routeSpeed > 0 then
    speed = math.min(speed, routeSpeed)
  end
  rawset(_G, 'injuryProDetour', {tag = tag, mode = current.mode, driveInLane = current.driveInLaneFlag,
    avoidCars = current.extAvoidCars, speedMode = speedMode, speed = routeSpeed, applied = speed})
  rawset(_G, 'injuryProLaneSpeed', nil)
  ai.setMode('manual')
  ai.setPath(path)
  ai.driveInLane('on')
  ai.setAvoidCars('on')
  ai.setSpeed(speed)
  ai.setSpeedMode('limit')
]]

local restoreDetour = [[
  local saved = rawget(_G, 'injuryProDetour')
  if not saved or saved.tag ~= %q then return end
  rawset(_G, 'injuryProDetour', nil)
  local current = ai.getState()
  if current.mode ~= 'manual' or (playerInfo and playerInfo.anyPlayerSeated) then return end
  local speedMode, speed = current.speedMode, current.routeSpeed
  if speedMode == 'limit' and speed == saved.applied then speedMode, speed = saved.speedMode, saved.speed end
  local avoidCars = current.extAvoidCars ~= 'on' and current.extAvoidCars or saved.avoidCars
  ai.setMode(saved.mode)
  ai.driveInLane(saved.driveInLane)
  ai.setAvoidCars(avoidCars)
  ai.setSpeed(speed)
  ai.setSpeedMode(speedMode)
]]

function M.new(tag)
  assert(type(tag) == 'string' and tag ~= '', 'A lane-control scene tag is required')
  return {tag = tag, vehicles = {}, failed = {}, time = 0, nextScan = 0}
end

local function release(state, id)
  local vehicle = getObjectByID(id)
  if vehicle and vehicle:getDynDataFieldbyName(ownershipField, 0) == state.tag then
    vehicle:setDynDataFieldbyName(ownershipField, 0, '')
    if state.vehicles[id].motion == 'detouring' then vehicle:queueLuaCommand(restoreDetour:format(state.tag)) end
    vehicle:queueLuaCommand(restoreSpeed:format(state.tag))
  end
  state.vehicles[id] = nil
end

function M.forget(state, id)
  if state and state.vehicles[id] then release(state, id) end
  if state then state.failed[id] = nil end
end

function M.clear(state)
  if not state then return end
  for id in pairs(state.vehicles) do release(state, id) end
  state.failed = {}
  state.nextScan = state.time
  instances[state] = nil
end

local function clearAll()
  for state in pairs(instances) do M.clear(state) end
end

local function isReplay()
  local replay = core_replay and core_replay.getState and core_replay.getState()
  return replay == 'playback'
end

local function isAmbient(vehicle, traffic)
  return vehicle and vehicle:getActive() and not vehicle:isPlayerControlled()
    and traffic.isAi and traffic.role and traffic.role.name == 'standard'
    and not traffic.reserved and not traffic.hasTrailer
end

local function matchingLane(lanes, pos, heading, speed, previous, flow)
  local brakingDistance = speed * speed / (2 * comfortableDeceleration) + speed
  local closest, closestDistance, closestRange, closestStop
  for _, lane in ipairs(lanes) do
    local stop = math.max(stopBuffer, lane.stopOffset or 0)
    local brakingRange = math.min(maxApproach, math.max(32, brakingDistance + stop))
    local alreadyControlled = previous and previous.lane == lane.id
    local range = flow and maxApproach or (alreadyControlled and math.max(brakingRange, previous.range) or brakingRange)
    local x, y = pos.x - lane.center.x, pos.y - lane.center.y
    if x*x + y*y <= (range + 8)^2 then
      local distance = extensions.crashLaneGeometry.matchApproach(lane, pos, heading, range)
      if distance and (distance >= 0 or alreadyControlled) and
          (not closestDistance or distance < closestDistance) then
        closest, closestDistance, closestRange, closestStop = lane, distance, range, stop
      end
    end
  end
  return closest, closestDistance, closestRange, closestStop
end

local function mergeSpace(id, center, forward, width, distance, speed, vehicles)
  local right = forward:cross(vec3(0, 0, 1)):normalized()
  local leadGap, rearGap = math.max(12, speed * 1.2), math.max(10, speed * .8)
  for otherId, other in pairs(vehicles) do
    if otherId ~= id and other:getActive() then
      local offset = other:getPosition() - center
      if math.abs(offset.z) < 3 and math.abs(offset:dot(right)) < width * .65 + 1 then
        local along = offset:dot(forward)
        local closingSpeed = other:getVelocity():dot(forward) - speed
        if along > -rearGap - math.max(0, closingSpeed) * 2 and along < distance + leadGap then return false end
      end
    end
  end
  return true
end

local function tryMerge(state, vehicle, id, lane, target, distance, stop, speed, vehicles)
  local geometry = extensions.crashLaneGeometry
  local travel = math.min(24, math.max(9, speed * 2), distance - stop + 8)
  if travel < 9 or distance < stop - 2 or distance > stop + 55 or speed > 19 then return end
  for _, moving in pairs(state.vehicles) do
    if moving.motion == 'merging' and moving.target.id == target.id then return end
  end
  local center, forward, width = geometry.mergeWaypoint(lane, target, distance, 0)
  local point, _, _, displacement = geometry.mergeWaypoint(lane, target, distance, travel)
  if not center or not point or not displacement or not mergeSpace(id, center, forward, width, travel, speed, vehicles) then return end
  vehicle:setDynDataFieldbyName(ownershipField, 0, state.tag)
  vehicle:queueLuaCommand(setSpeedLimit:format(state.tag, mergeLimit))
  vehicle:queueLuaCommand(mergeIntoLane:format(travel, displacement))
  return {motion = 'merging', lane = lane.id, target = target, deadline = state.time + 9,
    origin = lane, limit = mergeLimit, stop = stop, range = maxApproach, distance = distance}
end

local function tryDetour(state, vehicle, lane, position, heading, speed, flow)
  local route = extensions.crashTrafficDetour.find(lane, position, heading, speed, flow.closed, flow.detourCache)
  if not route or not route.position or not route.waypoints or #route.waypoints < 3 then return end
  local waypoints = {}
  -- The first waypoint validates the occupied approach edge but is already
  -- behind the car. Manual AI targets the first supplied node.
  for index = 2, #route.waypoints do
    local node = route.waypoints[index]
    waypoints[#waypoints + 1] = type(node) == 'number' and tostring(node) or string.format('%q', node)
  end
  vehicle:setDynDataFieldbyName(ownershipField, 0, state.tag)
  vehicle:queueLuaCommand(startDetour:format(state.tag, detourLimit, table.concat(waypoints, ',')))
  return {motion = 'detouring', lane = lane.id, destination = route.position, key = flow.key,
    deadline = state.time + math.max(60, (route.length or 300) / 4 + 35)}
end

local function updateVehicle(state, vehicle, id, lanes, releaseSceneTraffic, flow, vehicles)
  local previous = state.vehicles[id]
  local owner = vehicle:getDynDataFieldbyName(ownershipField, 0)
  if owner and owner ~= '' and owner ~= state.tag then return end
  local equipment = vehicle:getDynDataFieldbyName(equipmentField, 0)
  if equipment and equipment ~= '' and (equipment ~= state.tag or not releaseSceneTraffic) then return end

  local speed = vehicle:getVelocity():length()
  local position, heading = vehicle:getPosition(), vehicle:getDirectionVector()
  if previous and previous.motion == 'detouring' then
    if flow and previous.key == flow.key and state.time < previous.deadline and position:distance(previous.destination) > 14 then
      return true
    end
    if state.time >= previous.deadline then state.failed[id] = previous.lane end
    release(state, id)
    return
  end
  if previous and previous.motion == 'merging' then
    local target = flow and flow.merges[previous.lane]
    if target and target.id == previous.target.id then
      local geometry = extensions.crashLaneGeometry
      local mergedDistance = geometry.matchApproach(target, position, heading, maxApproach)
      if mergedDistance then
        local center, _, _, width = geometry.pointUpstream(target, math.max(0, mergedDistance))
        if center and (position.x - center.x)^2 + (position.y - center.y)^2 < (width * .35)^2 then
          release(state, id)
          return
        end
      end
      local remaining = geometry.matchApproach(previous.origin, position, heading, maxApproach)
      if state.time < previous.deadline and (not remaining or remaining > previous.stop) then
        local limit = remaining and math.min(mergeLimit, math.floor(math.sqrt(2 * comfortableDeceleration *
          (remaining - previous.stop)) * 2) / 2) or mergeLimit
        if limit ~= previous.limit then
          vehicle:queueLuaCommand(setSpeedLimit:format(state.tag, limit))
          previous.limit = limit
        end
        return true
      end
      state.failed[id] = previous.lane
    end
    -- Leave the speed limit in place until the next hold has been assessed.
    previous.motion = nil
  end
  local lane, distance, range, stop = matchingLane(lanes, position, heading, speed, previous, flow)
  if not lane then return end
  local target = flow and flow.merges[lane.id]
  local holdAt = target and stop + 9 or stop
  local limit = math.floor(math.sqrt(2 * comfortableDeceleration * math.max(0, distance - holdAt)) * 2) / 2
  -- Don't replace normal road-speed planning until the vehicle reaches the
  -- braking envelope. A limit already applied in this lane can only decrease.
  if previous and previous.lane == lane.id and previous.stop == holdAt and distance < previous.distance + 8 then
    limit = math.min(limit, previous.limit)
  end
  local shouldHold = previous or limit == 0 or limit < speed
  if not flow and not shouldHold then return end
  if equipment == state.tag then
    if not shouldHold then return end
    releaseSceneTraffic(id)
    local remaining = vehicle:getDynDataFieldbyName(equipmentField, 0)
    if remaining and remaining ~= '' then return end
  end

  if flow and state.failed[id] ~= lane.id then
    local movement
    if target then
      if speed >= 2 or previous and previous.held then
        movement = tryMerge(state, vehicle, id, lane, target, distance, stop, speed, vehicles)
      end
    elseif flow.diversions[lane.id] and distance > stop then movement = tryDetour(state, vehicle, lane, position, heading, speed, flow) end
    if movement then state.vehicles[id] = movement return true end
  end
  if not shouldHold then return end

  local nextRefresh = previous and previous.nextRefresh or 0
  if owner ~= state.tag or not previous or previous.limit ~= limit or nextRefresh <= state.time then
    vehicle:setDynDataFieldbyName(ownershipField, 0, state.tag)
    vehicle:queueLuaCommand(setSpeedLimit:format(state.tag, limit))
    nextRefresh = state.time + refreshInterval
  end
  state.vehicles[id] = {lane = lane.id, distance = distance, range = range, stop = holdAt,
    limit = limit, nextRefresh = nextRefresh, held = speed < .8}
  return true
end

function M.snapshot(state)
  local counts = {stopping = 0, held = 0, merging = 0, detouring = 0, byLane = {}}
  if state then
    for _, vehicle in pairs(state.vehicles) do
      local lane = counts.byLane[vehicle.lane]
      if not lane then
        lane = {stopping = 0, held = 0, merging = 0, detouring = 0}
        counts.byLane[vehicle.lane] = lane
      end
      local key = vehicle.motion or (vehicle.held and 'held' or 'stopping')
      counts[key] = counts[key] + 1
      lane[key] = lane[key] + 1
    end
  end
  return counts
end

-- lanes contains only the closures the incident currently wants to enforce.
function M.update(state, lanes, dt, excluded, releaseSceneTraffic, flow)
  if not lanes or #lanes == 0 or isReplay() or not gameplay_traffic then
    M.clear(state)
    return M.snapshot(state)
  end
  local closed = {}
  for _, lane in ipairs(lanes) do closed[lane.id] = true end
  if state.flowKey ~= (flow and flow.key) then state.failed = {} end
  state.flowKey = flow and flow.key
  for id, vehicle in pairs(state.vehicles) do
    if not closed[vehicle.lane] or excluded and excluded[id] then release(state, id) end
  end
  if not dt or dt <= 0 then return M.snapshot(state) end
  state.time = state.time + dt
  if state.time < state.nextScan then return M.snapshot(state) end
  state.nextScan = state.time + scanInterval

  local seen = {}
  local vehicles = {}
  if flow and next(flow.merges) and getAllVehicles then
    for _, vehicle in ipairs(getAllVehicles()) do vehicles[vehicle:getId()] = vehicle end
  end
  for id, traffic in pairs(gameplay_traffic.getTrafficData() or {}) do
    if not (excluded and excluded[id]) then
      local vehicle = getObjectByID(id)
      if isAmbient(vehicle, traffic) then
        seen[id] = updateVehicle(state, vehicle, id, lanes, releaseSceneTraffic, flow, vehicles)
      end
    end
  end
  for id in pairs(state.vehicles) do if not seen[id] then release(state, id) end end
  if next(state.vehicles) then instances[state] = true else instances[state] = nil end
  return M.snapshot(state)
end

function M.onReplayStateChanged(replay)
  if replay and replay.state == 'playback' then clearAll() end
end

function M.onVehicleResetted(id)
  for state in pairs(instances) do M.forget(state, id) end
end

function M.onVehicleDestroyed(id)
  for state in pairs(instances) do state.vehicles[id], state.failed[id] = nil, nil end
end

M.onClientEndMission = clearAll
M.onExtensionUnloaded = clearAll

return M
