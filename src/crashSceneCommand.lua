local M = {version = 13, dependencies = {'crashSceneMouse'}}
local up = vec3(0, 0, 1)
local mapRange = 84
local minZoom, maxZoom, maxElevation, maxTilt = .65, 1600, 1600, 180
local cameraFov = 57
local catalog = {
  {key = 'cone', label = 'Traffic cone', group = 'markers', model = 'cones', config = 'small_orange_white_single', radius = .45, speed = 8},
  {key = 'tall_cone', label = 'Tall cone', group = 'markers', model = 'cones', config = 'large_orange_double', radius = .65, speed = 8},
  {key = 'drum', label = 'Traffic drum', group = 'markers', model = 'trafficbarrel', config = 'standard', radius = .65, speed = 8},
  {key = 'flare', label = 'Road flare', group = 'markers', radius = .35, speed = 8},
  {key = 'barrier', label = 'Striped roadblock', group = 'barriers', model = 'barrier', config = 'stripes_anchor', radius = 1.9, blocking = true},
  {key = 'arrow_barrier', label = 'Arrow barricade', group = 'barriers', model = 'barrier', config = 'arrow_anchor', radius = 1.9, blocking = true},
  {key = 'plastic', label = 'Plastic barrier', group = 'barriers', model = 'barrier_plastic', config = 'red', radius = 1.5, blocking = true},
  {key = 'fence', label = 'Pedestrian barrier', group = 'barriers', model = 'crowdbarrier', config = 'x1', radius = 1.5, blocking = true},
  {key = 'stop_sign', label = 'Temporary stop sign', group = 'signs', model = 'roadsigns', config = 'stop', radius = .6, blocking = true},
  {key = 'slow_sign', label = 'Slow warning sign', group = 'signs', model = 'roadsigns', config = 'slow', radius = .6, speed = 8},
  {key = 'yield_sign', label = 'Yield sign', group = 'signs', model = 'roadsigns', config = 'yield', radius = .6, speed = 5},
  {key = 'speed_25', label = '25 MPH sign', group = 'signs', model = 'roadsigns', config = '25mph', radius = .6, speed = 25 * .44704},
  {key = 'speed_35', label = '35 MPH sign', group = 'signs', model = 'roadsigns', config = '35mph', radius = .6, speed = 35 * .44704},
  {key = 'turn_left', label = 'Left turn sign', group = 'signs', model = 'roadsigns', config = 'turn_L', radius = .6},
  {key = 'turn_right', label = 'Right turn sign', group = 'signs', model = 'roadsigns', config = 'turn_R', radius = .6},
  {key = 'medical', label = 'Medical point sign', group = 'signs', model = 'rallysigns', config = 'medical_point', radius = .65}
}
local equipment = {}
for _, spec in ipairs(catalog) do equipment[spec.key] = spec end
local doors = {FL = 'Front left door', FR = 'Front right door', RL = 'Rear left door', RR = 'Rear right door'}
local field = 'injurySceneEquipment'
local trafficField = 'injurySceneTraffic'
local cameraMode = 'injurySceneCamera'
local resumeTraffic = 'ai.setMode("traffic"); ai.setSpeed(nil); ai.setSpeedMode("legal")'
local colorFlare = ColorF(1, .045, .018, 1)
local colorTool = ColorF(1, .62, .15, 1)
local colorValid = ColorF(.28, .94, .83, .95)
local colorBlocked = ColorF(1, .33, .23, .95)
local function groundAt(point)
  local distance = castRayStatic(point + up * 8, -up, 24)
  if distance and distance < 24 then return point + up * (8 - distance) end
end

local function validCoordinate(value)
  return type(value) == 'number' and value == value and math.abs(value) < math.huge
end

local function groundOffset(scene, x, y, z)
  if not validCoordinate(x) or not validCoordinate(y) or (z ~= nil and not validCoordinate(z)) then return end
  if z ~= nil then return scene.origin + vec3(x, y, z) end
  local start = scene.origin + vec3(x, y, 10000)
  local distance = castRayStatic(start, -up, 50000)
  if distance and distance < 50000 then return start - up * distance end
  return scene.origin + vec3(x, y, 0)
end

local function stopCamera(scene, restore)
  if not scene.camera then return end
  if restore and core_camera.getActiveGlobalCameraName() == cameraMode then
    core_camera.setContextCameraState(nil, scene.camera)
  end
  scene.camera, scene.view, scene.pose, scene.preview = nil, 'driver', nil, nil
end

local function finite(value, fallback)
  local number = tonumber(value)
  return number and math.abs(number) < math.huge and number or fallback
end

local function terrainHeight(point)
  return core_terrain and core_terrain.getTerrainHeight and core_terrain.getTerrainHeight(point)
end

local function setCamera(scene, vehicle, data)
  if data.view == 'driver' then stopCamera(scene, true); return true end
  if data.view ~= 'overhead' and data.view ~= 'ground' then return 'Choose a scene view.' end
  local groundView = data.view == 'ground'
  if groundView and scene.view ~= 'ground' and vehicle:getVelocity():length() > 2 then
    return 'Wait until the crash vehicle stops.'
  end
  local camera = core_camera.getGlobalCameras()[cameraMode]
  if not camera then return 'Reload BeamNG to load the Game Master camera.' end
  if not scene.firstView then
    scene.origin = vec3(vehicle:getPosition())
    scene.firstView = true
  end
  if not scene.camera then scene.camera = core_camera.getContextCameraState() end
  if not scene.camera then return 'The scene camera is unavailable.' end
  local distance = math.max(minZoom, math.min(maxZoom, finite(data.zoom, groundView and 8 or 72)))
  local centerX, centerY = finite(data.x, 0), finite(data.y, 0)
  local elevation = math.max(0, math.min(maxElevation, finite(data.elevation, 0)))
  local target = scene.origin + vec3(centerX, centerY, 0)
  local surface = groundAt(target)
  target.z = (surface and surface.z or terrainHeight(target) or target.z) + .9 + elevation
  local yaw = finite(data.heading, 0) % 360
  local pitch = math.max(-maxTilt, math.min(maxTilt, finite(data.tilt, groundView and 78 or 0)))
  local heading, tilt = math.rad(yaw), math.rad(pitch)
  local direction = vec3(math.sin(heading), -math.cos(heading), 0)
  local sine, cosine = math.sin(tilt), math.cos(tilt)
  -- This basis remains defined through top-down, level, and upward angles.
  local forward = -direction * sine - up * cosine
  local cameraUp = -direction * cosine + up * sine
  local pos = target - forward * distance
  -- Free flight uses an independent camera position: looking never orbits the wreck.
  local free = data.free == true and not groundView
  if free then
    local previous = scene.pose and scene.pose.free and scene.pose
    pos = scene.origin + vec3(finite(data.cx, previous and previous.cx or pos.x - scene.origin.x),
      finite(data.cy, previous and previous.cy or pos.y - scene.origin.y),
      finite(data.cz, previous and previous.cz or pos.z - scene.origin.z))
  end
  local ground = terrainHeight(pos)
  if ground then pos.z = math.max(pos.z, ground + .3) end
  local clearance = castRayStatic(pos + up * .32, -up, .62)
  if clearance and clearance < .62 then pos.z = pos.z + .62 - clearance end
  local right = forward:cross(cameraUp):normalized()
  local rotation = quatFromDir(forward, cameraUp)
  if core_camera.getActiveGlobalCameraName() ~= cameraMode then
    core_camera.setContextCameraState(nil, {cam = cameraMode, pos = pos, rot = rotation, fov = cameraFov})
  else
    camera:setPosition(pos)
    camera:setRotation(rotation)
  end
  scene.view = data.view
  scene.pose = {pos = pos, forward = forward, right = right, up = right:cross(forward),
    x = centerX, y = centerY, heading = yaw, tilt = pitch, zoom = distance, elevation = elevation,
    free = free, cx = pos.x - scene.origin.x, cy = pos.y - scene.origin.y, cz = pos.z - scene.origin.z,
    minCz = ground and ground + .3 - scene.origin.z or nil}
  return true
end

function M.openOverhead(scene, vehicle)
  return setCamera(scene, vehicle, {view = 'overhead', free = true, tilt = 60, zoom = 50})
end

local function roadAt(point)
  local a, b, distance = map.findClosestRoad(point, 18)
  local nodes = map.getMap() and map.getMap().nodes
  if not a or not b or not nodes or not nodes[a] or not nodes[b] or (distance and distance > 9) then return end
  local direction = nodes[b].pos - nodes[a].pos
  direction.z = 0
  if direction:length() < .5 then return end
  return direction:normalized()
end

local function propObject(scene, prop)
  local object = prop.kind == 'flare' and scenetree.findObjectById(prop.objectId) or getObjectByID(prop.objectId)
  if object and object:getDynDataFieldbyName(field, 0) == scene.tag then return object end
end

local function removeProp(scene, id)
  local prop = scene.props[id]
  if not prop then return 'That item is no longer on scene.' end
  local object = propObject(scene, prop)
  if object then object:delete() end
  scene.props[id] = nil
  return true
end

local function flareAt(position)
  local flare = createObject('PointLight')
  if not flare then return end
  flare:setField('color', 0, '1 0.045 0.014 1')
  flare:setField('brightness', 0, '3')
  flare:setField('radius', 0, '4.5')
  flare:setField('castShadows', 0, '0')
  flare:setPosition(position + up * .18)
  if not flare:registerObject('') then return end
  return flare
end

local function viewRay(scene, data)
  local camera, sx, sy = scene.pose, data.sx, data.sy
  if not camera or not validCoordinate(sx) or not validCoordinate(sy) or sx < 0 or sx > 1 or sy < 0 or sy > 1 then return end
  local aspect = math.max(.5, math.min(5, tonumber(data.aspect) or 1.78))
  local spread = math.tan(math.rad(cameraFov) / 2)
  local ray = (camera.forward + camera.right * ((sx * 2 - 1) * spread * aspect) +
    camera.up * ((1 - sy * 2) * spread)):normalized()
  return ray
end

local function worldPoint(scene, data)
  local camera, ray = scene.pose, viewRay(scene, data)
  if not ray then return end
  local reach = 50000
  local distance = castRayStatic(camera.pos, ray, reach)
  if distance and distance < reach then return camera.pos + ray * distance end
  -- Sky and open space remain valid placement targets at the current working depth.
  return camera.pos + ray * math.max(1, camera.zoom or 50)
end

local function placementHeading(kind, pos, angle)
  local along = roadAt(pos)
  local base = along or vec3(0, 1, 0)
  if equipment[kind].blocking and equipment[kind].group == 'barriers' then base = vec3(-base.y, base.x, 0) end
  return vec3(base.x * math.cos(angle) - base.y * math.sin(angle),
    base.y * math.cos(angle) + base.x * math.sin(angle), 0), along
end

local function exactObjectPose(object, pos, heading, surface)
  local tangent = heading - surface * heading:dot(surface)
  if tangent:length() < .001 then tangent = surface:cross(vec3(1, 0, 0)) end
  if tangent:length() < .001 then tangent = surface:cross(vec3(0, 1, 0)) end
  local rotation = quat(0, 0, 1, 0) * quatFromDir(tangent:normalized(), surface)
  local reference = vec3(pos)
  local bounds = object.initialNodePosBB
  if bounds then
    local bottom = bounds:getCenter()
    bottom.z = bounds.minExtents.z
    reference = pos + rotation * (object:getInitialNodePosition(object:getRefNodeId()) - bottom)
  end
  object:setPosRot(reference.x, reference.y, reference.z, rotation.x, rotation.y, rotation.z, rotation.w)
end

local function place(scene, data, pos)
  local old = data.item and scene.props[data.item]
  if data.item and not old then return 'That item is no longer on scene.' end
  local kind = old and old.kind or data.kind
  local spec = equipment[kind]
  if not spec then return 'Choose an item from the equipment catalog.' end
  pos = pos or groundOffset(scene, data.x, data.y, data.z)
  if not pos then return 'Choose a placement position.' end
  local surface = map.surfaceNormal(pos, 1)
  local angle = (tonumber(data.angle) or 0) % 360
  local heading, along = placementHeading(kind, pos, math.rad(angle))
  local object = old and propObject(scene, old)
  if object and kind == 'flare' then
    object:setPosition(pos + up * .18)
  elseif object then
    exactObjectPose(object, pos, heading, surface)
  elseif kind == 'flare' then
    object = flareAt(pos)
  else
    object = core_vehicles.spawnNewVehicle(spec.model, {config = spec.config, pos = pos, rot = quatFromDir(heading, surface),
      centeredPosition = false, autoEnterVehicle = false, safeSpawn = false, removeWhenNoPositionFound = false})
    if object then
      object.playerUsable = false
      exactObjectPose(object, pos, heading, surface)
    end
  end
  if not object then return 'BeamNG could not place the equipment here.' end
  object:setDynDataFieldbyName(field, 0, scene.tag)
  local id = old and old.id or scene.nextId
  if not old then scene.nextId = id + 1 end
  scene.props[id] = {id = id, kind = kind, pos = pos, angle = angle, heading = heading,
    road = along, objectId = object:getId(), laneMarker = old and old.laneMarker}
  return true
end

local function objectRayHit(object, origin, ray)
  local box = object:getWorldBox()
  local near, far = 0, 50000
  local wall = castRayStatic(origin, ray, far)
  if wall and wall < far then far = wall + .2 end
  for _, axis in ipairs({'x', 'y', 'z'}) do
    local minimum, maximum = box.minExtents[axis] - .08, box.maxExtents[axis] + .08
    if math.abs(ray[axis]) < .000001 then
      if origin[axis] < minimum or origin[axis] > maximum then return end
    else
      local a, b = (minimum - origin[axis]) / ray[axis], (maximum - origin[axis]) / ray[axis]
      if a > b then a, b = b, a end
      near, far = math.max(near, a), math.min(far, b)
      if near > far then return end
    end
  end
  return near
end

local function pick(scene, data)
  local pos = worldPoint(scene, data)
  if not pos then return data.optional and {id = false} or 'Point at placed equipment.' end
  local closest, distance
  for _, prop in pairs(scene.props) do
    local object = propObject(scene, prop)
    local point = object and object:getPosition()
    local ray = data.optional and viewRay(scene, data)
    local gap = point and (ray and objectRayHit(object, scene.pose.pos, ray) or
      not data.optional and math.sqrt((pos.x - point.x)^2 + (pos.y - point.y)^2))
    if gap and (data.optional or gap <= equipment[prop.kind].radius + 1.4) and (not distance or gap < distance) then
      closest, distance = prop, gap
    end
  end
  if not closest then return data.optional and {id = false} or 'Point at placed equipment to grab it.' end
  return {id = closest.id, kind = closest.kind, angle = closest.angle}
end

local function preview(scene, data)
  local prop = data.item and scene.props[data.item]
  local kind = prop and prop.kind or data.kind
  local pos = not data.clear and equipment[kind] and worldPoint(scene, data)
  scene.preview = nil
  if pos then
    local heading = placementHeading(kind, pos, math.rad(tonumber(data.angle) or 0))
    local valid = true
    scene.preview = {pos = pos + up * .12, heading = heading, radius = equipment[kind].radius, valid = valid}
  end
  return true
end

local function cameraMap(scene, vehicle)
  local data = {roads = {}, catalog = {}, range = mapRange, x = vehicle:getPosition().x - scene.origin.x,
    y = vehicle:getPosition().y - scene.origin.y}
  for _, spec in ipairs(catalog) do
    local path = spec.model and ('/vehicles/%s/%s'):format(spec.model, spec.config)
    if not path or FS:fileExists(path .. '.pc') then
      data.catalog[#data.catalog + 1] = {key = spec.key, label = spec.label, group = spec.group,
        thumbnail = path and (path .. '.jpg'), effect = spec.blocking and 'Hold traffic' or
          spec.speed and ('Slow to %d mph'):format(math.floor(spec.speed / .44704 + .5)) or 'Visual marker'}
    end
  end
  local network = map.getMap()
  local nodes = network and network.nodes or {}
  local seen = {}
  for id, node in pairs(nodes) do
    local a = node.pos - scene.origin
    if math.abs(a.x) <= mapRange + 35 and math.abs(a.y) <= mapRange + 35 and math.abs(a.z) < 9 then
      seen[id] = true
      for otherId, link in pairs(node.links or {}) do
        local other = nodes[otherId]
        if other and not seen[otherId] and (link.drivability or 1) > .15 then
          local b = other.pos - scene.origin
          data.roads[#data.roads + 1] = {a.x, a.y, b.x, b.y, math.max(2, math.min(14, node.radius or 3))}
          if #data.roads >= 240 then return data end
        end
      end
    end
  end
  return data
end

local function eligibleTraffic(vehicle, data, subject)
  return vehicle and vehicle:getActive() and vehicle:getId() ~= subject and not vehicle:isPlayerControlled() and
    data.isAi and data.role and data.role.name == 'standard' and not data.reserved and not data.hasTrailer
end

local function desiredTrafficMode(scene, vehicle)
  local pos, facing = vehicle:getPosition(), vehicle:getDirectionVector()
  local previous = scene.traffic[vehicle:getId()]
  if previous and previous.mode == 'hold' then
    local barrier = scene.props[previous.barrier]
    if barrier and barrier.pos:squaredDistance(previous.position) <= 6 ^ 2 and pos:squaredDistance(barrier.pos) < 100 ^ 2 then
      return 'hold', barrier
    end
  end
  local limit
  local speed = vehicle:getVelocity():length()
  for _, prop in pairs(scene.props) do
    local spec = equipment[prop.kind]
    if not prop.laneMarker and prop.road and (spec.blocking or spec.speed) then
      local offset = prop.pos - pos
      local forward = facing:dot(offset)
      local side = math.abs(facing.x * offset.y - facing.y * offset.x)
      if math.abs(offset.z) < 2.8 and forward > -3 and forward < math.max(28, speed * 2.5) and
          math.abs(prop.road:dot(facing)) > .72 and side < 5.5 then
        if spec.blocking then return 'hold', prop end
        limit = math.min(limit or math.huge, spec.speed)
      end
    end
  end
  return limit and 'limit', nil, limit
end

local function releaseTraffic(scene, id)
  local vehicle = getObjectByID(id)
  if vehicle and vehicle:getDynDataFieldbyName(trafficField, 0) == scene.tag then
    vehicle:setDynDataFieldbyName(trafficField, 0, '')
    if not vehicle:isPlayerControlled() and (vehicle:getDynDataFieldbyName('injuryLaneControl', 0) or '') == '' then
      vehicle:queueLuaCommand(resumeTraffic)
    end
  end
  scene.traffic[id] = nil
end

local function updateTraffic(scene, incident)
  if not gameplay_traffic then return end
  local seen = {}
  for id, data in pairs(gameplay_traffic.getTrafficData()) do
    local vehicle = getObjectByID(id)
    if eligibleTraffic(vehicle, data, incident.vehicleId)
      and not (incident.fleet and incident.fleet.protectedVehicles and incident.fleet.protectedVehicles[id])
      and (vehicle:getDynDataFieldbyName('injuryLaneControl', 0) or '') == ''
      and vehicle:getPosition():squaredDistance(scene.origin) < 155 ^ 2 then
      local desired, barrier, limit = desiredTrafficMode(scene, vehicle)
      if desired then
        seen[id] = true
        local previous = scene.traffic[id]
        if not previous or previous.mode ~= desired or previous.limit ~= limit then
          vehicle:setDynDataFieldbyName(trafficField, 0, scene.tag)
          vehicle:queueLuaCommand(desired == 'hold' and 'ai.setMode("stop")' or
            (resumeTraffic .. '; ai.setSpeed(%.3f); ai.setSpeedMode("limit")'):format(limit))
        end
        scene.traffic[id] = {mode = desired, limit = limit, barrier = barrier and barrier.id, position = barrier and barrier.pos}
      end
    end
  end
  for id in pairs(scene.traffic) do if not seen[id] then releaseTraffic(scene, id) end end
end

M.releaseTraffic = releaseTraffic

function M.placeLaneMarkers(scene, pos, along, right, width)
  local props = {}
  local function placeMarker(kind, point)
    local id = scene.nextId
    local start = point + up * 1.3
    local distance = castRayStatic(start, -up, 3.6)
    if distance and distance < 3.6 and place(scene, {kind = kind}, start - up * distance) == true then
      scene.props[id].laneMarker = true
      props[#props + 1] = id
    end
  end
  local offset = math.max(.6, width * .32)
  placeMarker('cone', pos - right * offset)
  placeMarker('cone', pos + right * offset)
  placeMarker('flare', pos - along * 2)
  return props
end

function M.removeLaneMarkers(scene, props)
  for _, id in ipairs(props) do
    if scene.props[id] and scene.props[id].laneMarker then removeProp(scene, id) end
  end
end

local function operate(scene, incident, vehicle, data, now, say)
  local rescue = incident.rescueKey and incident.units[incident.rescueKey]
  if not rescue or rescue.status ~= 'on_scene' then return 'Wait for a fire or rescue unit to stage.' end
  if scene.task then return scene.task.unitLabel .. ' is already working.' end
  if vehicle:getVelocity():length() > .65 then return 'Wait until the vehicle is still.' end
  local stabilizing = data.action == 'stabilize'
  if stabilizing and scene.anchor then return 'The vehicle is already stabilized.' end
  if not stabilizing and not scene.anchor then return 'Stabilize the vehicle first.' end
  if not stabilizing and (not doors[data.door] or scene.openDoors[data.door]) then return 'Select a door that has not been opened.' end
  local work = stabilizing and 'Vehicle stabilization' or ('Jaws of Life · ' .. doors[data.door])
  scene.task = {label = work, door = not stabilizing and data.door or nil, pos = vec3(vehicle:getPosition()),
    started = now, endsAt = now + (stabilizing and 5 or 9), unitLabel = rescue.label}
  scene.lastTool = nil
  say(rescue.label, stabilizing and 'Setting wheel chocks and checking the vehicle for movement.' or
    'Hydraulic spreader going in at the ' .. doors[data.door]:lower() .. '.')
  return true
end

local function cutDoor(incident, vehicle, task)
  local front = task.door:sub(1, 1) == 'F'
  local side = task.door:sub(2)
  local group = 'door_' .. task.door
  local part = 'door_' .. (front and side or task.door)
  local code = ([=[
local groups = {%q, %q, %q}
local found = {}
for _, beam in pairs(v.data.beams or {}) do
  local beamGroups = type(beam.breakGroup) == 'table' and beam.breakGroup or {beam.breakGroup}
  for _, name in ipairs(beamGroups) do
    if name == groups[1] or name == groups[2] or name == groups[3] then found[name] = true end
  end
end
local supported = found[groups[1]] and found[groups[2]]
if supported then
  beamstate.breakBreakGroup(groups[3])
  beamstate.breakBreakGroup(groups[1])
  beamstate.breakBreakGroup(groups[2])
end
obj:queueGameEngineLua([==[extensions.crashEmergencyResponse.sceneCutResult(%d,%q,]==] .. tostring(supported == true) .. ")")
]=]):format(group .. '_hinge_upper', group .. '_hinge_lower', part .. '_supportBeams', incident.id, task.door)
  vehicle:queueLuaCommand(code)
end

function M.begin(vehicle, id)
  return {origin = vec3(vehicle:getPosition()), tag = 'injury-scene-' .. id, view = 'driver', props = {},
    nextId = 1, traffic = {}, trafficAt = 0, openDoors = {}}
end

function M.snapshot(scene, incident)
  local result = {view = scene.view, props = {}, stable = scene.anchor ~= nil,
    openDoors = scene.openDoors, lastTool = scene.lastTool, slowed = 0, waiting = 0,
    engineReady = incident.rescueKey ~= nil, groundReady = incident.groundReady ~= nil,
    rescueUnit = incident.rescueKey and incident.units[incident.rescueKey].label}
  local pose = scene.pose
  if pose then
    result.camera = {x = pose.x, y = pose.y, zoom = pose.zoom, heading = pose.heading, tilt = pose.tilt, elevation = pose.elevation, free = pose.free, cx = pose.cx, cy = pose.cy, cz = pose.cz, minCz = pose.minCz}
  end
  for _, prop in pairs(scene.props) do
    result.props[#result.props + 1] = {id = prop.id, kind = prop.kind, label = equipment[prop.kind].label,
      x = prop.pos.x - scene.origin.x, y = prop.pos.y - scene.origin.y, angle = prop.angle}
  end
  table.sort(result.props, function(a, b) return a.id < b.id end)
  for _, traffic in pairs(scene.traffic) do
    if traffic.mode == 'hold' then result.waiting = result.waiting + 1 else result.slowed = result.slowed + 1 end
  end
  if scene.task then
    result.tool = {label = scene.task.label, door = scene.task.door, started = scene.task.started, endsAt = scene.task.endsAt}
  end
  return result
end

function M.command(scene, incident, vehicle, data, now, say)
  if data.action == 'map' then return cameraMap(scene, vehicle) end
  if data.action == 'view' then
    if data.view == 'ground' and scene.view ~= 'ground' and not incident.groundReady then
      return 'Wait for the first crew to stage.'
    end
    return setCamera(scene, vehicle, data)
  end
  if scene.view == 'driver' then return 'Open the scene camera before using scene tools.' end
  if data.action == 'pick' then return pick(scene, data) end
  if data.action == 'preview' then return preview(scene, data) end
  if data.action == 'place' or data.action == 'drop' or data.action == 'remove' or data.action == 'rotate' then
    local result
    if data.action == 'place' then result = place(scene, data)
    elseif data.action == 'drop' then
      local pos = worldPoint(scene, data)
      result = pos and place(scene, data, pos) or 'Choose a placement position.'
      scene.preview = nil
    elseif data.action == 'rotate' then
      local old = scene.props[data.item]
      result = old and place(scene, data, old.pos) or 'Select an item to rotate.'
    else result = removeProp(scene, data.item) end
    if result == true then updateTraffic(scene, incident) end
    return result
  end
  if data.action == 'stabilize' or data.action == 'extricate' then
    if scene.view ~= 'ground' then return 'Enter on-scene response to use rescue tools.' end
    return operate(scene, incident, vehicle, data, now, say)
  end
  return 'Unknown scene command.'
end

function M.cutResult(scene, door, physical, say)
  local task = scene.task
  if not task or not task.queued or door ~= task.door then return end
  scene.openDoors[door] = physical and 'physical' or 'simulated'
  scene.lastTool = physical and (doors[door] .. ' opened with the spreader.') or
    (doors[door] .. ' access simulated. This configuration has no compatible hinge groups.')
  say(task.unitLabel, scene.lastTool)
  scene.task = nil
end

function M.step(scene, incident, vehicle, now, say)
  if now >= scene.trafficAt and (next(scene.props) or next(scene.traffic)) then
    scene.trafficAt = now + .4
    updateTraffic(scene, incident)
  end
  if scene.anchor and vehicle:getPosition():distance(scene.anchor) > 1.5 then scene.anchor = nil end
  local task = scene.task
  if task then
    if task.queued and now >= task.endsAt + 3 then
      scene.lastTool, scene.task = 'Tool operation could not be verified. Try the door again.', nil
    elseif not task.queued and (vehicle:getVelocity():length() > .65 or vehicle:getPosition():distance(task.pos) > 1.2) then
      scene.lastTool, scene.task = 'The vehicle moved. Tool operation stopped.', nil
      say(task.unitLabel, scene.lastTool)
    elseif not task.queued and now >= task.endsAt then
      if task.door then
        task.queued = true
        cutDoor(incident, vehicle, task)
      else
        scene.anchor = vec3(vehicle:getPosition())
        scene.lastTool, scene.task = 'Vehicle stabilized. Select an access door.', nil
        say(task.unitLabel, scene.lastTool)
      end
    end
  end
end

function M.draw(scene, vehicle, clock, aiTasks, patients)
  if scene.view == 'ground' and next(aiTasks) then
    local center = vehicle:getWorldBox():getCenter()
    local height = 1.5
    for _, task in pairs(aiTasks) do
      debugDrawer:drawText(center + up * height,
        task.medicName .. ' · ' .. patients[task.key].label .. ' · ' .. task.steps[task.step].label, colorTool)
      height = height + .36
    end
  end
  local ghost = scene.preview
  if ghost then
    local right = ghost.heading:cross(up) * .36
    local forward = ghost.heading * math.max(.45, ghost.radius)
    local a, b = ghost.pos - forward - right, ghost.pos - forward + right
    local c, d = ghost.pos + forward + right, ghost.pos + forward - right
    local color = ghost.valid and colorValid or colorBlocked
    debugDrawer:drawLine(a, b, color)
    debugDrawer:drawLine(b, c, color)
    debugDrawer:drawLine(c, d, color)
    debugDrawer:drawLine(d, a, color)
    debugDrawer:drawLine(ghost.pos, ghost.pos + forward * 1.5, color)
  end
  for _, prop in pairs(scene.props) do
    if prop.kind == 'flare' then
      local tip = prop.pos + up * .1 + prop.heading * .14
      debugDrawer:drawLine(prop.pos + up * .06 - prop.heading * .14, tip, colorFlare)
      debugDrawer:drawSphere(tip, .055 + .013 * math.sin(clock * 22 + prop.id), colorFlare)
    end
  end
  local task = scene.task
  if task and task.door and scene.view == 'ground' then
    local forward = vehicle:getDirectionVector()
    local right = forward:cross(up):normalized() * (task.door:sub(2) == 'R' and 1 or -1)
    local body = vehicle:getWorldBox():getCenter() + right * .86 + forward * (task.door:sub(1, 1) == 'F' and .46 or -.65)
    local spread = .06 + .26 * math.min(1, (clock - task.started) / (task.endsAt - task.started))
    debugDrawer:drawLine(body + right * .55, body + forward * spread, colorTool)
    debugDrawer:drawLine(body + right * .55, body - forward * spread, colorTool)
  end
end

function M.leaveView(scene, restore)
  stopCamera(scene, restore)
end

function M.finish(scene)
  stopCamera(scene, true)
  for id in pairs(scene.traffic) do releaseTraffic(scene, id) end
  for id in pairs(scene.props) do removeProp(scene, id) end
end

return M
