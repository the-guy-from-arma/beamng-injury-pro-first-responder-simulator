local M = {version = 9}

local legacyOrder = {police = 1, ems = 2, engine = 3, ladder = 4, tow = 5, coroner = 6}
local patrolLights = '/vehicles/crownvic/info.json'
local ambulanceParts = {
  '/vehicles/van/type2ambu_van_roof_kemro.jbeam',
  '/vehicles/van/ambuinterior_hseries_kemro.jbeam'
}
local configurations = {
  police = {model = 'bastion', config = 'police_v8_awd_A', length = 3.2, width = 1.3, height = 1.8},
  citySuv = {model = 'roamer', config = 'police', length = 3.5, width = 1.4, height = 2.25},
  countySuv = {model = 'roamer', config = 'sheriff', length = 3.5, width = 1.4, height = 2.25},
  durangoCity = {model = 'flanje_durango', config = 'Durango Pursuit', length = 3.5, width = 1.4, height = 2.25},
  durangoCounty = {model = 'flanje_durango', config = 'Flanje County Sheriff', length = 3.5, width = 1.4, height = 2.25},
  belascoPatrol = {model = 'bastion', config = 'bcpolice', length = 3.2, width = 1.35, height = 2.1, requires = {patrolLights}},
  belascoPatrolSuv = {model = 'roamer', config = 'bcpolice', length = 3.5, width = 1.4, height = 2.35, requires = {patrolLights}},
  belascoSheriff = {model = 'roamer', config = 'bcsheriff', length = 3.5, width = 1.4, height = 2.35, requires = {patrolLights}},
  highwayPatrol = {model = 'bastion', config = 'calhighway', length = 3.2, width = 1.35, height = 2.1, requires = {patrolLights}},
  highwayPatrolSuv = {model = 'roamer', config = 'calhighway', length = 3.5, width = 1.4, height = 2.35, requires = {patrolLights}},
  ems = {model = 'van', config = 'ambulance', length = 3.8, width = 1.5, height = 3.0},
  ambulanceTruck = {model = 'pickup', config = 'd45_diesel_4wd_ambulance_A', length = 4.1, width = 1.55, height = 3.25},
  belascoMedic = {model = 'van', config = 'bcgenmedtype2', length = 3.8, width = 1.55, height = 3.2, requires = ambulanceParts},
  countyMedic = {model = 'van', config = 'bcemstype2', length = 3.8, width = 1.55, height = 3.2, requires = ambulanceParts},
  countyBoxMedic = {model = 'van', config = 'bcems', length = 4.2, width = 1.65, height = 3.5},
  engine = {model = 'midtruck', config = '6x6_firetruck_diesel', length = 4.5, width = 1.6, height = 3.6},
  belascoEngine = {model = 'mtlfiretruck', config = 'Belasco Fire Dept', length = 5.5, width = 1.65, height = 3.8},
  firwoodEngine = {model = 'mtlfiretruck', config = 'Firwood Fire Dept', length = 5.5, width = 1.65, height = 3.8},
  belascoRescue = {model = 'mtlfiretruck', config = 'bcfirerescue', length = 5.5, width = 1.65, height = 3.8,
    requires = {'/vehicles/mtlfiretruck/info.json'}},
  ladder = {model = 'midtruck', config = '6x6_firetruck_petrol', length = 4.5, width = 1.6, height = 3.6},
  tow = {model = 'pickup', config = 'd45_diesel_rollback_M', length = 4.5, width = 1.55, height = 3.25},
  coroner = {model = 'van', config = 'h25_vanster', length = 3.6, width = 1.3, height = 2.65, plate = 'CORONER'}
}
local departmentFleet = {
  ['County EMS'] = {ems = {'countyMedic', 'countyBoxMedic'}},
  ['County Sheriff'] = {police = {'belascoSheriff', 'durangoCounty', 'countySuv'}},
  ['County Fire'] = {engine = {'firwoodEngine'}},
  ['State Patrol'] = {police = {'highwayPatrol', 'police'}}
}
local localFleet = {
  police = {'belascoPatrol'},
  ems = {'belascoMedic'},
  engine = {'belascoEngine'}
}
local unitFleet = {
  police3 = {'belascoPatrolSuv', 'durangoCity'},
  rescue = {'belascoRescue', 'belascoEngine'},
  countyEms2 = {'countyBoxMedic', 'countyMedic'},
  statePolice2 = {'highwayPatrolSuv', 'highwayPatrol', 'police'}
}
local up = vec3(0, 0, 1)
local minDistance, maxDistance, sceneRadius = 11, 72, 85
local tagField = 'injuryResponseFleet'
local parkCommand = 'ai.setMode("disabled"); input.event("parkingbrake",1,"FILTER_AI",nil,nil,nil,"ai"); electrics.set_lightbar_signal(1)'

local function flat(direction)
  return vec3(direction.x, direction.y, 0):normalized()
end

local function addSpot(spots, scene, point, direction, penalty)
  local distance = point:distance(scene)
  if distance >= minDistance and distance <= maxDistance and math.abs(point.z - scene.z) < 7 then
    spots[#spots + 1] = {pos = point, direction = direction, score = distance + penalty, checked = {}}
  end
end

local function roadSpots(spots, scene)
  local nodes = map and map.getMap and map.getMap().nodes
  if not nodes or not next(nodes) then return end
  local graph = map.getGraphpath and map.getGraphpath()
  local nearby = map.getNodesNearPositions and map.getNodesNearPositions({{pos = scene, radius = maxDistance + 8}}) or {}
  local nearestA, nearestB = map.findClosestRoad(scene, maxDistance)
  if nearestA then nearby[#nearby + 1] = nearestA end
  if nearestB then nearby[#nearby + 1] = nearestB end
  local seen = {}
  local leftSide = map.getRoadRules().rightHandDrive == true
  for _, from in ipairs(nearby) do
    local a = nodes[from]
    local links = graph and graph.graph[from] or a and a.links
    for to, link in pairs(links or {}) do
      if a and nodes[to] and not seen[link] and (link.drivability or 0) >= .35 then
        seen[link] = true
        local b = nodes[to]
        local segment = b.pos - a.pos
        local length = segment:length()
        local direction = flat(segment)
        if length > .5 and direction:length() > .5 then
          if link.oneWay and link.inNode ~= from then direction = direction * -1 end
          local offset = math.max(0, math.min(2.6, math.min(a.radius or 0, b.radius or 0) - 1.9))
          local side = direction:cross(up) * (leftSide and -1 or 1)
          local projection = math.max(0, math.min(1, scene:xnormOnLine(a.pos, b.pos))) * length
          local start = math.max(0, projection - maxDistance)
          local last = math.min(length, projection + maxDistance)
          local count = math.max(1, math.ceil((last - start) / 8))
          for i = 0, count do
            local point = a.pos + segment * ((start + (last - start) * i / count) / length)
            addSpot(spots, scene, point + side * offset, direction, 0)
            if offset > .6 then addSpot(spots, scene, point - side * offset, direction * -1, 3) end
          end
        end
      end
    end
  end
end

local function stagingSpots(fleet)
  local spots = {}
  roadSpots(spots, fleet.scene)
  local direction = fleet.heading
  local side = direction:cross(up)
  -- An enclosed lot may have no navigation graph. Probe open ground around the scene as well.
  for _, radius in ipairs({16, 25, 36, 50, 65}) do
    for i = 0, 11 do
      local angle = i * math.pi / 6
      local radial = direction * math.cos(angle) + side * math.sin(angle)
      local point = fleet.scene + radial * radius
      local tangent = radial:cross(up)
      addSpot(spots, fleet.scene, point, tangent, 28)
      addSpot(spots, fleet.scene, point, radial, 33)
    end
  end
  table.sort(spots, function(a, b) return a.score < b.score end)
  return spots
end

local function freeSpace(pos, radius)
  for _, vehicle in ipairs(getAllVehicles()) do
    if vehicle:getActive() and vehicle:getPosition():squaredDistance(pos) < radius * radius then return false end
  end
  return true
end

local function checkedGround(spot, config)
  local point, direction = spot.pos, spot.direction
  local side = direction:cross(up)
  local depth = castRayStatic(point + up * 2.4, up * -1, 5.4)
  if depth >= 5.38 or depth < .75 then return false end
  local ground = point + up * (2.4 - depth)
  if castRayStatic(ground + up * .15, up, config.height) < config.height - .04 then return false end
  for _, lateral in ipairs({-config.width, 0, config.width}) do
    local rear = ground - direction * config.length + side * lateral
    local front = rear + direction * (2 * config.length)
    for _, endPoint in ipairs({rear, front}) do
      local corner = castRayStatic(endPoint + up * 1.6, up * -1, 3.0)
      if corner < .65 or corner > 2.65 then return false end
    end
    for _, height in ipairs({.65, config.height - .28}) do
      if castRayStatic(rear + up * height, direction, 2 * config.length) < 2 * config.length - .04 then
        return false
      end
    end
  end
  return ground
end

local function blockerAt(ground, direction, config, ignore)
  local side = direction:cross(up)
  local center = ground + up * (config.height * .5)
  local x, y, z = side * config.width, direction * config.length, up * (config.height * .5)
  local worldX, worldY = vec3(1, 0, 0), vec3(0, 1, 0)
  for _, vehicle in ipairs(getAllVehicles()) do
    if vehicle:getId() ~= ignore and vehicle:getActive() and vehicle:getPosition():squaredDistance(ground) < 400 then
      local bounds = vehicle:getWorldBox()
      local extents = bounds:getExtents() * .5
      if overlapsOBB_OBB(center, x, y, z, bounds:getCenter(),
          worldX * math.max(1, extents.x), worldY * math.max(1, extents.y), up * math.max(.6, extents.z)) then
        return vehicle:getId()
      end
    end
  end
end

local function vehicleFor(fleet, unit)
  local vehicle = unit and unit.id and getObjectByID(unit.id)
  if vehicle and vehicle:getDynDataFieldbyName(tagField, 0) == fleet.tag then return vehicle end
end

local function removeUnit(fleet, unit)
  local vehicle = vehicleFor(fleet, unit)
  if vehicle then vehicle:delete() end
  if unit then unit.id = nil end
end

local function updateVehicle(fleet, responder, state, now)
  local vehicle = vehicleFor(fleet, responder)
  if now - responder.spawnTime < .65 then return end
  local position = vehicle and vehicle:getWorldBox():getCenter()
  local drift = position and position - responder.pos
  if not drift or not vehicle:getActive() or drift.x * drift.x + drift.y * drift.y > 3.3 ^ 2 or
      math.abs(drift.z) > 5 or now - responder.spawnTime > 4 then
    responder.spot.checked[responder.config] = false
    removeUnit(fleet, responder)
    state.message = 'Trying another staging spot'
    return
  end
  if vehicle:getVelocity():length() <= .8 then
    vehicle:queueLuaCommand(parkCommand)
    responder.phase = 'parked'
    state.distance = math.floor(position:distance(fleet.scene) + .5)
    state.status, state.message, state.eta = 'on_scene', 'On scene', 0
    return true
  end
end

local function isAmbient(data, vehicle, subject)
  return data.isAi and data.role and data.role.name == 'standard' and not data.reserved and
    not data.hasTrailer and not data.ignoreForceTeleport and (data.damage or 0) < 250 and
    vehicle and vehicle:getId() ~= subject and vehicle:getActive() and not vehicle:isPlayerControlled() and
    (vehicle:getDynDataFieldbyName('injurySceneTraffic', 0) or '') == ''
    and (vehicle:getDynDataFieldbyName('injuryLaneControl', 0) or '') == ''
end

local function moveTraffic(fleet, now, sweep)
  if not gameplay_traffic or not gameplay_traffic_trafficUtils or not gameplay_traffic.respawnVehicle then return end
  local utils = gameplay_traffic_trafficUtils
  local candidate, nearest
  for id, data in pairs(gameplay_traffic.getTrafficData()) do
    local vehicle = getObjectByID(id)
    if not (fleet.protectedVehicles and fleet.protectedVehicles[id]) and isAmbient(data, vehicle, fleet.subject) and (fleet.relocated[id] or 0) <= now then
      local pos = vehicle:getPosition()
      local distance = pos:distance(fleet.scene)
      if distance <= sceneRadius and math.abs(pos.z - fleet.scene.z) < 12 and
          (sweep or (fleet.blockers[id] and vehicle:getVelocity():length() < 5)) and
          (not nearest or distance < nearest) then
        candidate, nearest = vehicle, distance
      end
    end
  end
  if not candidate then return end
  local id = candidate:getId()
  fleet.relocated[id] = now + 12
  local direction = candidate:getDirectionVector()
  local options = {minDrivability = .45, minRadius = 2.4, pathRandomization = .1}
  local data, valid = utils.findSpawnPointOnRoute(fleet.scene, direction, 220, 510, 0, options)
  if not valid then data, valid = utils.findSpawnPointRadial(fleet.scene, direction, 220, 510, 0, options) end
  if not valid or not data or not data.n1 or not data.n2 then return end
  local pos, heading = utils.finalizeSpawnPoint(data.pos, data.dir, data.n1, data.n2, {legalDirection = true})
  if pos:distance(fleet.scene) < 190 or not freeSpace(pos, 12) then return end
  gameplay_traffic.respawnVehicle(id, pos, quatFromDir(heading, map.surfaceNormal(pos, 1)))
  fleet.trafficCleared = fleet.trafficCleared + 1
end

function M.begin(vehicle, tag)
  local direction = flat(vehicle:getDirectionVector())
  return {subject = vehicle:getId(), scene = vec3(vehicle:getPosition()), tag = tostring(tag),
    heading = direction:length() > .5 and direction or vec3(0, 1, 0),
    vehicles = {}, blockers = {}, relocated = {}, trafficCleared = 0, nextTick = 0, nextTraffic = 0, nextSpawn = 0}
end

function M.clearTraffic(fleet, now)
  fleet.sweepUntil = now + 12
end

function M.retry(fleet, units, vehicle)
  for key, unit in pairs(units) do
    if unit.status == 'unavailable' then
      removeUnit(fleet, fleet.vehicles[key])
      fleet.vehicles[key] = nil
      unit.status, unit.message, unit.retryAt, unit.waitStarted = 'responding', 'Finding staging space', nil, nil
    end
  end
  if not next(fleet.vehicles) then
    fleet.scene = vec3(vehicle:getPosition())
  end
  fleet.spots = nil
end

local function isInstalled(config)
  if not FS or not FS:fileExists(('/vehicles/%s/%s.pc'):format(config.model, config.config)) then return false end
  for _, path in ipairs(config.requires or {}) do
    if not FS:fileExists(path) then return false end
  end
  return true
end

local function configurationFor(state, key)
  local role = state.role or key
  local department = departmentFleet[state.department] or localFleet
  for _, name in ipairs(unitFleet[key] or department[role] or {}) do
    local candidate = configurations[name]
    if isInstalled(candidate) then return candidate end
  end
  return configurations[state.vehicle] or configurations[role]
end

local function spawnUnit(fleet, state, key, now)
  local config = configurationFor(state, key)
  local checked = 0
  fleet.blockers = {}
  for _, spot in ipairs(fleet.spots) do
    local ground = spot.checked[config]
    if ground == nil and checked < 36 then
      ground = checkedGround(spot, config)
      spot.checked[config] = ground
      checked = checked + 1
    end
    if ground then
      local blocked = blockerAt(ground, spot.direction, config)
      if blocked then
        fleet.blockers[blocked] = true
      else
        local options = {config = config.config, pos = ground, rot = quatFromDir(spot.direction, map.surfaceNormal(ground, 1)),
          autoEnterVehicle = false, centeredPosition = true, safeSpawn = true, removeWhenNoPositionFound = true,
          licenseText = state.plate or config.plate or ('RESP ' .. (state.order or legacyOrder[key] or 0))}
        local ok, vehicle = pcall(core_vehicles.spawnNewVehicle, config.model, options)
        if ok and vehicle then
          vehicle:setDynDataFieldbyName(tagField, 0, fleet.tag)
          vehicle.playerUsable = false
          vehicle:queueLuaCommand(parkCommand)
          fleet.blockers = {}
          return {id = vehicle:getId(), pos = ground, spot = spot, config = config, spawnTime = now}
        end
        spot.checked[config] = false
        return
      end
    end
  end
end

local function dispatchNext(fleet, state, key, now)
  if now < fleet.nextSpawn or now < (state.retryAt or 0) then return end
  fleet.nextSpawn = now + .75
  state.waitStarted = state.waitStarted or now
  if not fleet.spots then
    local subject = getObjectByID(fleet.subject)
    if not next(fleet.vehicles) and subject and subject:getVelocity():length() < 3 and
        subject:getPosition():distance(fleet.scene) < 120 then
      fleet.scene = vec3(subject:getPosition())
    end
    fleet.spots = stagingSpots(fleet)
  end
  local newUnit = spawnUnit(fleet, state, key, now)
  if newUnit then
    fleet.vehicles[key] = newUnit
    state.message = 'Parking on scene'
  elseif now - state.waitStarted > 16 then
    state.status, state.message = 'unavailable', 'No clear staging spot'
    state.waitStarted = nil
  else
    state.retryAt, state.message = now + 2.2, 'Finding staging space'
  end
end

function M.step(fleet, units, now, autoClear)
  if now < fleet.nextTick then return end
  fleet.nextTick = now + .35
  local sweep = fleet.sweepUntil and now < fleet.sweepUntil
  if (sweep or (autoClear and next(fleet.blockers))) and now >= fleet.nextTraffic then
    fleet.nextTraffic = now + 1
    moveTraffic(fleet, now, sweep)
  end
  local arrivals = {}
  local active = {}
  for key, state in pairs(units) do
    if state.status == 'responding' or state.status == 'on_scene' then active[#active + 1] = key end
  end
  table.sort(active, function(a, b)
    return (units[a].order or legacyOrder[a] or 0) < (units[b].order or legacyOrder[b] or 0)
  end)
  for _, key in ipairs(active) do
    local state = units[key]
    if state.status == 'responding' and now >= (state.arrivalDue or 0) then
      local responder = fleet.vehicles[key]
      if responder then
        if updateVehicle(fleet, responder, state, now) then arrivals[#arrivals + 1] = key end
        if not responder.id then fleet.vehicles[key] = nil end
      else
        dispatchNext(fleet, state, key, now)
      end
    elseif state.status == 'on_scene' then
      local vehicle = vehicleFor(fleet, fleet.vehicles[key])
      if not vehicle or not vehicle:getActive() or vehicle:getPosition():squaredDistance(fleet.scene) > sceneRadius ^ 2 then
        state.status, state.message = 'unavailable', 'Responder left the scene'
      end
    end
  end
  return arrivals
end

function M.finish(fleet)
  if not fleet then return end
  for _, responder in pairs(fleet.vehicles) do removeUnit(fleet, responder) end
end

return M
