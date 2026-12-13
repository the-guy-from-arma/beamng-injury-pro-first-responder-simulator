local M = {}
local assetRoot = '/art/shapes/injurypro_passengers/'
local materialName = 'injurypro_passenger_cloth'
local models = {frontRight = 'tee', rearLeft = 'cap', rearRight = 'tee'}
local occupants, vehicleId = {}, nil
local maskPending = false

-- Calibrated anchors for Civic mods that predate the native occupant slots.
local legacySeats = {
  civic24_spadie = {
    frontRight = {nodes = {'sf2r', 'sf2rr'}, blend = .5, forward = .07, height = .105},
    rearLeft = {nodes = {'sr2', 'sr2ll'}, blend = .69, forward = .085, height = .115},
    rearRight = {nodes = {'sr2', 'sr2rr'}, blend = .69, forward = .085, height = .115}
  },
  acmcivic = {
    frontRight = {nodes = {'sf2r', 'sf2rr'}, blend = .5, forward = .14, height = .14},
    rearLeft = {nodes = {'sr2', 'sr2ll'}, blend = .59, forward = .125, height = .13,
      fallback = {nodes = {'sf2l', 'sf2ll'}, blend = .55, forward = -.715, height = .12}},
    rearRight = {nodes = {'sr2', 'sr2rr'}, blend = .59, forward = .125, height = .13,
      fallback = {nodes = {'sf2r', 'sf2rr'}, blend = .55, forward = -.715, height = .12}}
  }
}

local function getObject(id)
  return id and scenetree.findObjectById(id) or nil
end

local function refreshOriginals(id)
  local seats = gameplay_seatOccupants
  if id and seats and seats.refreshOccupantMeshes then seats.refreshOccupantMeshes(id) end
end

local function remove(key)
  local occupant = occupants[key]
  if not occupant then return end
  local object = getObject(occupant.objectId)
  if object then object:delete() end
  occupants[key] = nil
end

function M.clear()
  if not vehicleId then return end
  for key in pairs(occupants) do remove(key) end
  refreshOriginals(vehicleId)
  vehicleId = nil
  maskPending = false
end

local function findNode(nodes, name)
  for _, node in pairs(nodes) do
    if node.name == name then return node.cid end
  end
end

local function anchorFor(vehicle, vdata, key, seat)
  local source
  if seat and seat.partPath then
    local stem = 'ocp' .. seat.seatId
    source = {nodes = {stem .. '2l', stem .. '2r'}, blend = .5, forward = .105, height = .06}
  elseif seat and seat.x then
    local ref = vdata.refNodes and vdata.refNodes[0]
    local node = ref and vdata.nodes[ref.ref]
    local base = node and node.pos
    return {cabin = true, x = seat.x - (base and base.x or 0), y = seat.y - (base and base.y or 0),
      z = seat.z - (base and base.z or 0), yaw = math.rad(seat.yaw)}
  else
    local legacy = legacySeats[vehicle:getJBeamFilename()]
    source = legacy and legacy[key]
  end
  if not source then return end
  local a = findNode(vdata.nodes, source.nodes[1])
  local b = findNode(vdata.nodes, source.nodes[2])
  if (a == nil or b == nil) and source.fallback then
    source = source.fallback
    a = findNode(vdata.nodes, source.nodes[1])
    b = findNode(vdata.nodes, source.nodes[2])
  end
  if a == nil or b == nil then return end
  return {a = a, b = b, blend = source.blend, forward = source.forward, height = source.height,
    part = seat and seat.partPath}
end

local function positionObject(object, vehicle, anchor, origin, forward, up, rotation)
  local pos
  if anchor.cabin then
    local left = up:cross(forward)
    local facing = forward * math.cos(anchor.yaw) + left * math.sin(anchor.yaw)
    pos = origin + left * anchor.x - forward * anchor.y + up * (anchor.z + .06) - facing * .015
    rotation = quatFromDir(facing, up)
  else
    local a = vehicle:getNodePosition(anchor.a)
    local b = vehicle:getNodePosition(anchor.b)
    pos = origin + a + (b - a) * anchor.blend + forward * anchor.forward + up * anchor.height
  end
  object:setPosRot(pos.x, pos.y, pos.z, rotation.x, rotation.y, rotation.z, rotation.w)
end

local function spawnModel(vehicle, model, anchor)
  local group = scenetree.MissionGroup
  local path = assetRoot .. model .. '.dae'
  if not group or not FS:fileExists(path) then return end
  if not scenetree.findObject(materialName) then
    local materials = assetRoot .. 'main.materials.json'
    if not FS:fileExists(materials) then return end
    loadJsonMaterialsFile(materials)
    if not scenetree.findObject(materialName) then return end
  end
  local object = createObject('TSStatic')
  object:setField('shapeName', 0, path)
  object:setField('collisionType', 0, 'None')
  object:setField('decalType', 0, 'None')
  object.dynamic = true
  object.canSave = false
  object:registerObject(Sim.getUniqueName('InjuryProPassenger'))
  if not getObject(object:getId()) then return end
  group:addObject(object)
  local forward, up = vehicle:getDirectionVector(), vehicle:getDirectionVectorUp()
  positionObject(object, vehicle, anchor, vehicle:getPosition(), forward, up, quatFromDir(forward, up))
  return object:getId()
end

local function hideStockModel(vehicle, vdata, part)
  if not part then return end
  for _, entries in ipairs({vdata.flexbodies or {}, vdata.props or {}}) do
    for _, entry in pairs(entries) do
      if entry.partPath == part and entry.mesh then
        local original = entry.originalMesh or entry.mesh
        if original == 'character_head' or original == 'character_torso' then
          vehicle:setMeshAlpha(0, entry.mesh)
        end
      end
    end
  end
end

function M.sync(vehicle, seats, owned, profiles, enabled)
  local id = vehicle:getId()
  if vehicleId ~= id then M.clear() end
  if not enabled or rawget(extensions, 'hotw') or not settings.getValue('enableSeatOccupants', true) or
      (core_replay and core_replay.getState() == 'playback') then
    M.clear()
    return
  end
  local data = core_vehicle_manager.getVehicleData(id)
  local vdata = data and data.vdata
  if not vdata or not vdata.nodes then return end
  vehicleId = id

  for key in pairs(occupants) do
    if not profiles[key] then remove(key); refreshOriginals(id) end
  end
  for key, profile in pairs(profiles) do
    local model = models[key] or (key:match('^bus_') and 'tee')
    local seat = seats[key]
    local show = model and profile.age >= 18 and (not seat or seat.x or owned[seat.seatId])
    local occupant = occupants[key]
    if not show and occupant then
      remove(key)
      refreshOriginals(id)
    elseif show and (not occupant or not getObject(occupant.objectId)) then
      local anchor = anchorFor(vehicle, vdata, key, seat)
      local objectId = anchor and spawnModel(vehicle, model, anchor)
      if objectId then occupants[key] = {objectId = objectId, anchor = anchor} end
    end
  end
  -- Reapply after native weight or occupancy changes refresh the stock meshes.
  for _, occupant in pairs(occupants) do hideStockModel(vehicle, vdata, occupant.anchor.part) end
end

function M.onPreRender()
  if not next(occupants) then return end
  local vehicle = getPlayerVehicle(0)
  if not vehicle or vehicle:getId() ~= vehicleId then M.clear(); return end
  local origin, forward, up = vehicle:getPosition(), vehicle:getDirectionVector(), vehicle:getDirectionVectorUp()
  local rotation = quatFromDir(forward, up)
  local data = maskPending and core_vehicle_manager.getVehicleData(vehicleId)
  maskPending = false
  for _, occupant in pairs(occupants) do
    local object = getObject(occupant.objectId)
    if object then
      positionObject(object, vehicle, occupant.anchor, origin, forward, up, rotation)
      if data and data.vdata then hideStockModel(vehicle, data.vdata, occupant.anchor.part) end
    end
  end
end

function M.onCameraChanged(player, _, id)
  if player == 0 and id == vehicleId then maskPending = true end
end

function M.onVehicleDestroyed(id)
  if id == vehicleId then M.clear() end
end

M.onVehicleResetted = M.onVehicleDestroyed

function M.onReplayCoreEvent(event)
  if event.event == 'playbackStarted' then M.clear() end
end

M.onExtensionUnloaded = M.clear
M.onClientEndMission = M.clear
return M
