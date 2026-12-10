local M = {version = 12, dependencies = {'injuryPassengerModels'}}
local safeTeleport, wrappedTeleport
local captureExtension, captureOriginal, captureWrapped
local captureHistory
local serial = 0
local lastReset
local visiblePassengers = {}
local fatalityToneSource

local function playerId()
  local vehicle = getPlayerVehicle(0)
  return vehicle and vehicle:getId()
end

function M.stopFatalityTone()
  local sound = fatalityToneSource and scenetree.findObjectById(fatalityToneSource)
  fatalityToneSource = nil
  if sound then sound:stop(0) end
end

local function clearPassengerModels(id, seatSystem)
  for seatId in pairs(visiblePassengers[id] or {}) do seatSystem.clearDummyOccupant(id, seatId) end
  visiblePassengers[id] = nil
end

-- Only manage native dummy occupants that this extension placed itself.
function M.syncPassengerModels(value)
  local seatSystem = gameplay_seatOccupants
  local vehicle = getPlayerVehicle(0)
  local id = vehicle and vehicle:getId()
  if not seatSystem or not seatSystem.getSeats or not seatSystem.setDummyOccupant or not id or
      (core_replay and core_replay.getState() == 'playback') then return end
  local ok, data = pcall(jsonDecode, value)
  if not ok or type(data) ~= 'table' or data.id ~= id or type(data.seats) ~= 'table' then return end
  for oldId in pairs(visiblePassengers) do
    if oldId ~= id then clearPassengerModels(oldId, seatSystem) end
  end
  local seats, driverOnRight = {}, false
  for _, seat in ipairs(seatSystem.getSeats(id)) do
    seats[seat.seatId] = seat
    if seat.isDriver then driverOnRight = seat.seatId == 'FR' end
  end
  local desired, modelSeats, profiles = {}, {}, {}
  local function add(key, seatId)
    local seat = seats[seatId]
    local profile = data.seats[key]
    local mass = tonumber(type(profile) == 'table' and profile.mass or profile)
    modelSeats[key] = seat
    if mass then
      profiles[key] = {age = type(profile) == 'table' and (tonumber(profile.age) or 35) or 35}
    end
    if mass and seat and not seat.isDriver and seat.partPath then
      desired[seatId] = math.min(300, math.max(1, mass))
    end
  end
  add('frontRight', driverOnRight and 'FL' or 'FR')
  add('rearLeft', seats.RL and 'RL' or 'R1L')
  add('rearRight', seats.RR and 'RR' or 'R1R')
  local owned = visiblePassengers[id] or {}
  for seatId in pairs(owned) do
    local seat = seats[seatId]
    if not seat or seat.occupantType ~= 'dummy' or not desired[seatId] then
      if seat and seat.occupantType == 'dummy' then seatSystem.clearDummyOccupant(id, seatId) end
      owned[seatId] = nil
    end
  end
  for seatId, mass in pairs(desired) do
    local seat = seats[seatId]
    if (not seat.occupied or owned[seatId]) and (not seat.occupied or owned[seatId] ~= mass) and
        seatSystem.setDummyOccupant(id, seatId, mass) then
      owned[seatId] = mass
    end
  end
  visiblePassengers[id] = next(owned) and owned or nil
  local models = extensions.injuryPassengerModels
  if models then models.sync(vehicle, modelSeats, owned, profiles, data.realistic ~= false) end
end

local function resetVehicle(id, reason)
  if not id or id ~= playerId() then return end
  M.stopFatalityTone()
  local replay = extensions.beamngInjuryReplay
  if replay and replay.stopForVehicleReset then replay.stopForVehicleReset() end
  if captureHistory and captureHistory.id == id then captureHistory = nil end

  local response = extensions.crashEmergencyResponse
  if response and response.resetForVehicle then
    response.resetForVehicle(id)
  end
  serial = serial + 1
  lastReset = {objID = id, serial = serial}
  guihooks.trigger('BeamNGInjuryRepair', lastReset)
  log('I', 'beamngInjuryRepair', string.format('%s cleared the injury response for vehicle %d', reason, id))
end

local function finishTeleport(id, ...)
  if id and (...) ~= false then resetVehicle(id, 'Repair') end
  return ...
end

function M.onExtensionLoaded()
  local injury = extensions.crashInjuryPro
  if injury and injury.onBufferReady then
    captureExtension = injury
    captureOriginal = injury.onBufferReady
    local original = captureOriginal
    captureWrapped = function(id, payload)
      if id ~= playerId() or not payload or not payload.gx or (core_replay and core_replay.getState() == 'playback') then
        return original(id, payload)
      end
      local history = captureHistory and captureHistory.id == id and captureHistory
        or {id = id, items = {}, key = ('capture-%d-%d-%d'):format(os.time(), id, serial)}
      payload.injuryHistoryKey = history.key
      original(id, payload)
      if payload.vehicleId ~= id then return end
      captureHistory = history
      local items = history.items
      if #items < 32 then items[#items + 1] = payload end
      local replay = extensions.beamngInjuryReplay
      if replay and replay.noteImpact then replay.noteImpact(payload.peakResultantG) end
    end
    injury.onBufferReady = captureWrapped
  end

  if not spawn or not spawn.safeTeleport then return end
  local original = spawn.safeTeleport
  safeTeleport = original
  -- Repair in the native Vehicle and radial menus uses safeTeleport with
  -- resetVehicle=true. A flip or teleport with false preserves damage.
  wrappedTeleport = function(vehicle, pos, rot, statics, visibility, traffic, centered, reset, ...)
    local id = reset ~= false and vehicle and vehicle:getId() or nil
    return finishTeleport(id, original(vehicle, pos, rot, statics, visibility, traffic, centered, reset, ...))
  end
  spawn.safeTeleport = wrappedTeleport
end

function M.getCrashRecordKey(id)
  return captureHistory and captureHistory.id == id and captureHistory.key or nil
end

function M.reserveCrashRecordKey(id)
  if id ~= playerId() or not id then return end
  if not captureHistory or captureHistory.id ~= id then
    captureHistory = {id = id, items = {}, key = ('capture-%d-%d-%d'):format(os.time(), id, serial)}
  end
  return captureHistory.key
end

function M.onExtensionUnloaded()
  local models = extensions.injuryPassengerModels
  if models then models.clear() end
  M.stopFatalityTone()
  if gameplay_seatOccupants then
    for id in pairs(visiblePassengers) do clearPassengerModels(id, gameplay_seatOccupants) end
  end
  if captureExtension and captureExtension.onBufferReady == captureWrapped then
    captureExtension.onBufferReady = captureOriginal
  end
  if spawn and spawn.safeTeleport == wrappedTeleport and safeTeleport then
    spawn.safeTeleport = safeTeleport
  end
end

function M.rememberScenarioSeed(id, seed)
  if captureHistory and id == captureHistory.id and type(seed) == 'number' then
    captureHistory.seed = captureHistory.seed or seed
  end
end

function M.requestCaptureHistory()
  local history = captureHistory
  if not history or history.id ~= playerId() or #history.items == 0 then return end
  for index, payload in ipairs(history.items) do
    guihooks.trigger('BeamNGInjuryHistoryBuffer', {objID = history.id, serial = serial, index = index,
      count = #history.items, seed = history.seed, payload = payload})
  end
end

function M.onVehicleDestroyed(id)
  visiblePassengers[id] = nil
  if captureHistory and captureHistory.id == id then captureHistory = nil end
end

function M.onVehicleResetted(id)
  resetVehicle(id, 'Reset')
end

function M.onRecoveryPromptRepairHereUsed()
  resetVehicle(playerId(), 'Repair')
end

function M.requestState()
  if lastReset and lastReset.objID == playerId() then
    guihooks.trigger('BeamNGInjuryRepair', lastReset)
  end
end

local function isCockpit(name)
  return name == 'driver' or (type(name) == 'string' and name:sub(1, 9) == 'occupant.')
end

local function activeCameraName()
  return core_camera and core_camera.getActiveCamName and core_camera.getActiveCamName(0)
end

function M.isThirdPersonView()
  local name = activeCameraName()
  return playerId() ~= nil and type(name) == 'string' and name ~= '' and not isCockpit(name) and
    not (core_camera.getActiveGlobalCameraName and core_camera.getActiveGlobalCameraName(0))
end

function M.requestCameraState()
  guihooks.trigger('BeamNGInjuryDriverView', isCockpit(activeCameraName()) and playerId() ~= nil)
end

function M.playFatalityTone(volume)
  if not playerId() or not isCockpit(activeCameraName()) or
      (core_replay and core_replay.getState() == 'playback') then return false end
  local gain = math.min(1, math.max(0, tonumber(volume) or 0))
  if gain == 0 then return false end
  M.stopFatalityTone()
  local result = Engine.Audio.playOnce('AudioGui',
    '/ui/modules/apps/CrashInjuryPro/audio/dispatch/ems_death_tone.wav', {volume = gain})
  fatalityToneSource = result and result.sourceId
  return fatalityToneSource ~= nil and fatalityToneSource ~= 0
end

function M.onCameraChanged(player, name, vehicleId)
  if player ~= 0 then return end
  guihooks.trigger('BeamNGInjuryDriverView', isCockpit(name) and vehicleId ~= nil and vehicleId == playerId())
end

function M.requestReportVehicle(id)
  if not id or id ~= playerId() then return end
  local ok, details = pcall(core_vehicles.getVehicleDetails, id)
  if not ok or type(details) ~= 'table' then return end
  local current, model, config = details.current or {}, details.model or {}, details.configs or {}
  local name = (model.Brand or '') .. ' ' .. (model.Name or current.key or 'Vehicle')
  guihooks.trigger('BeamNGInjuryReportVehicle', {
    id = id,
    key = current.key,
    name = name:match('^%s*(.-)%s*$'),
    config = config.Configuration,
    plate = core_vehicles.getVehicleLicenseText and core_vehicles.getVehicleLicenseText(getPlayerVehicle(0)),
    gameValue = tonumber(config.Value or model.Value),
    level = getCurrentLevelIdentifier and getCurrentLevelIdentifier() or nil
  })
end

-- Same reference endpoints and deformation ratios as Detailed Vehicle Damage.
-- Take one snapshot on demand and cap the geometry sent across the UI bridge.
local captureStructure = [=[
local snapshot = {total = 0, broken = 0, deformed = 0, reference = {}, bent = {}, failed = {}}
if v and v.data and v.data.beams and beamstate and beamstate.deformedBeams then
  local beams = v.data.beams
  local damage = beamstate.deformedBeams
  local nodes = v.data.nodes
  local step = math.max(1, math.ceil(tableSizeC(beams) / 650))
  for _, beam in pairs(beams) do
    local cid = beam.cid
    local a, b = nodes[beam.id1], nodes[beam.id2]
    if cid and a and a.pos and b and b.pos then
      local broken = obj:beamIsBroken(cid)
      local deformed = not broken and (damage[cid] or 0) > 0
      snapshot.total = snapshot.total + 1
      if broken then snapshot.broken = snapshot.broken + 1 end
      if deformed then snapshot.deformed = snapshot.deformed + 1 end
      local bucket = broken and snapshot.failed or deformed and snapshot.bent or snapshot.reference
      if (broken or deformed or cid % step == 0) and #bucket < (broken and 1000 or deformed and 1000 or 650) then
        local p, q = a.pos, b.pos
        bucket[#bucket + 1] = {-p.x, p.y, p.z, -q.x, q.y, q.z}
      end
    end
  end
end
obj:queueGameEngineLua('extensions.beamngInjuryRepair.publishStructure(' ..
  tostring(obj:getId()) .. ',' .. tostring(requestToken) .. ',' .. serialize(snapshot) .. ')')
]=]

function M.requestStructure(id, token)
  local vehicle = getPlayerVehicle(0)
  if not vehicle or vehicle:getId() ~= id or type(token) ~= 'number' then return end
  vehicle:queueLuaCommand(string.format('local requestToken = %.0f\n', token) .. captureStructure)
end

function M.publishStructure(id, token, data)
  if id ~= playerId() then return end
  data.id = id
  data.token = token
  guihooks.trigger('BeamNGInjuryStructure', data)
end

function M.onClientEndMission()
  M.stopFatalityTone()
  if gameplay_seatOccupants then
    for id in pairs(visiblePassengers) do clearPassengerModels(id, gameplay_seatOccupants) end
  end
  lastReset = nil
  captureHistory = nil
end

return M
