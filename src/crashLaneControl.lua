local M = {dependencies = {'crashLaneGeometry'}}
local ownershipField = 'injuryLaneControl'
local equipmentField = 'injurySceneTraffic'
local instances = {}
local scanInterval = .16
local refreshInterval = 1
local stopBuffer = 12
local comfortableDeceleration = 3.6
local maxApproach = 185

-- Only override speed in the vehicle VM. Traffic Reborn and stock traffic keep
-- their own mode, aggression, route, collision avoidance, and vehicle pool.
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

function M.new(tag)
  assert(type(tag) == 'string' and tag ~= '', 'A lane-control scene tag is required')
  return {tag = tag, vehicles = {}, time = 0, nextScan = 0}
end

local function release(state, id)
  local vehicle = getObjectByID(id)
  if vehicle and vehicle:getDynDataFieldbyName(ownershipField, 0) == state.tag then
    vehicle:setDynDataFieldbyName(ownershipField, 0, '')
    vehicle:queueLuaCommand(restoreSpeed:format(state.tag))
  end
  state.vehicles[id] = nil
end

function M.forget(state, id)
  if state and state.vehicles[id] then release(state, id) end
end

function M.clear(state)
  if not state then return end
  for id in pairs(state.vehicles) do release(state, id) end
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

local function matchingLane(lanes, pos, heading, speed, previous)
  local brakingDistance = speed * speed / (2 * comfortableDeceleration) + speed
  local closest, closestDistance, closestRange, closestStop
  for _, lane in ipairs(lanes) do
    local stop = math.max(stopBuffer, lane.stopOffset or 0)
    local brakingRange = math.min(maxApproach, math.max(32, brakingDistance + stop))
    local alreadyControlled = previous and previous.lane == lane.id
    local range = alreadyControlled and math.max(brakingRange, previous.range) or brakingRange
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

local function updateVehicle(state, vehicle, id, lanes, releaseSceneTraffic)
  local previous = state.vehicles[id]
  local owner = vehicle:getDynDataFieldbyName(ownershipField, 0)
  if owner and owner ~= '' and owner ~= state.tag then return end
  local equipment = vehicle:getDynDataFieldbyName(equipmentField, 0)
  if equipment and equipment ~= '' and (equipment ~= state.tag or not releaseSceneTraffic) then return end

  local speed = vehicle:getVelocity():length()
  local lane, distance, range, stop = matchingLane(lanes, vehicle:getPosition(), vehicle:getDirectionVector(), speed, previous)
  if not lane then return end
  local limit = math.floor(math.sqrt(2 * comfortableDeceleration * math.max(0, distance - stop)) * 2) / 2
  -- Don't replace normal road-speed planning until the vehicle reaches the
  -- braking envelope. A limit already applied in this lane can only decrease.
  if previous and previous.lane == lane.id and previous.stop == stop and distance < previous.distance + 8 then
    limit = math.min(limit, previous.limit)
  end
  if not previous and limit ~= 0 and limit >= speed then return end
  if equipment == state.tag then
    releaseSceneTraffic(id)
    local remaining = vehicle:getDynDataFieldbyName(equipmentField, 0)
    if remaining and remaining ~= '' then return end
  end

  local nextRefresh = previous and previous.nextRefresh or 0
  if owner ~= state.tag or not previous or previous.limit ~= limit or nextRefresh <= state.time then
    vehicle:setDynDataFieldbyName(ownershipField, 0, state.tag)
    vehicle:queueLuaCommand(setSpeedLimit:format(state.tag, limit))
    nextRefresh = state.time + refreshInterval
  end
  state.vehicles[id] = {lane = lane.id, distance = distance, range = range, stop = stop,
    limit = limit, nextRefresh = nextRefresh, held = speed < .8}
  return true
end

function M.snapshot(state)
  local counts = {stopping = 0, held = 0, byLane = {}}
  if state then
    for _, vehicle in pairs(state.vehicles) do
      local lane = counts.byLane[vehicle.lane]
      if not lane then
        lane = {stopping = 0, held = 0}
        counts.byLane[vehicle.lane] = lane
      end
      local key = vehicle.held and 'held' or 'stopping'
      counts[key] = counts[key] + 1
      lane[key] = lane[key] + 1
    end
  end
  return counts
end

-- lanes contains only the closures the incident currently wants to enforce.
function M.update(state, lanes, dt, excluded, releaseSceneTraffic)
  if not lanes or #lanes == 0 or isReplay() or not gameplay_traffic then
    M.clear(state)
    return M.snapshot(state)
  end
  local closed = {}
  for _, lane in ipairs(lanes) do closed[lane.id] = true end
  for id, vehicle in pairs(state.vehicles) do
    if not closed[vehicle.lane] or excluded and excluded[id] then release(state, id) end
  end
  if not dt or dt <= 0 then return M.snapshot(state) end
  state.time = state.time + dt
  if state.time < state.nextScan then return M.snapshot(state) end
  state.nextScan = state.time + scanInterval

  local seen = {}
  for id, traffic in pairs(gameplay_traffic.getTrafficData() or {}) do
    if not (excluded and excluded[id]) then
      local vehicle = getObjectByID(id)
      if isAmbient(vehicle, traffic) then
        seen[id] = updateVehicle(state, vehicle, id, lanes, releaseSceneTraffic)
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
  for state in pairs(instances) do state.vehicles[id] = nil end
end

M.onClientEndMission = clearAll
M.onExtensionUnloaded = clearAll

return M
