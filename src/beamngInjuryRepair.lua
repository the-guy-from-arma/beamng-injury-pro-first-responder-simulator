local M = {version = 14, dependencies = {'injuryPassengerModels'}}
local safeTeleport, wrappedTeleport
local captureExtension, captureOriginal, captureWrapped
local captureHistory
local serial = 0
local lastReset
local visiblePassengers = {}
local fatalityToneSource
local driverControl, lastDriverControl
local drivingBlocked, recoveryBlocked = false, false
local drivingFilterId, drivingFilterGroup = 28, 'injuryProDriverBlackout'
local recoveryFilterGroup = 'injuryProFatalRecovery'
local recoveryActions = {'reset_physics', 'reset_all_physics', 'recover_vehicle', 'recover_vehicle_alt', 'recover_to_last_road'}
local drivingActions = {'steering', 'steer_left', 'steer_right', 'accelerate', 'brake', 'accelerate_brake', 'clutch', 'parkingbrake',
  'parkingbrake_temporary', 'parkingbrake_toggle',
  'shiftUp', 'shiftDown', 'gearR', 'gearN', 'gear1', 'gear2', 'gear3', 'gear4', 'gear5', 'gear6', 'gear7', 'gear8'}
local neutralDriverControl = {unconscious = false, armsBrokenSides = 0, legDegraded = false,
  shockSluggish = false, medKitBusy = false}

local function playerId()
  local vehicle = getPlayerVehicle(0)
  return vehicle and vehicle:getId()
end

local function setDrivingBlocked(blocked)
  if blocked == drivingBlocked then return end
  drivingBlocked = blocked
  local filter = core_input_actionFilter
  if not filter then return end
  if blocked then
    filter.setGroup(drivingFilterGroup, drivingActions)
    filter.addAction(drivingFilterId, drivingFilterGroup, true)
  else
    filter.addAction(drivingFilterId, drivingFilterGroup, false)
  end
end

local function sendVehicleControl(vehicle, payload, releaseHeldInput)
  local command = 'local c = controller.getController("crashInjuryProRealisticControl") if c then c.setRealisticControlState('
    .. serialize(payload) .. ') end'
  if releaseHeldInput then
    -- Clear input held when the lock engaged, even before the vehicle controller next runs.
    command = command .. '; if input.neutralizeControls then input.neutralizeControls() end'
  end
  vehicle:queueLuaCommand(command)
end

local function setRecoveryBlocked(blocked)
  if recoveryBlocked == blocked then return end
  recoveryBlocked = blocked
  local filter = core_input_actionFilter
  if not filter then return end
  if blocked then filter.setGroup(recoveryFilterGroup, recoveryActions) end
  filter.addAction(drivingFilterId, recoveryFilterGroup, blocked)
end

local function clearDriverControl()
  local vehicle = driverControl and scenetree.findObjectById(driverControl.vehicleId)
  if vehicle then sendVehicleControl(vehicle, jsonEncode(neutralDriverControl), false) end
  driverControl, lastDriverControl = nil, nil
  setDrivingBlocked(false)
  setRecoveryBlocked(false)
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

-- The Capsule defines its seating positions in optional passenger ballast parts.
-- Read the compatible parts for the installed interior without fitting the ballast.
local function capsuleCabinSeats(data)
  if not data.ioCtx then return {} end
  local partIO = require('jbeam/io')
  local compatible = partIO.getAvailableSlotNameMap(data.ioCtx) or {}
  local activeSlots, installedNodes, seats = {}, {}, {}
  for _, node in pairs(data.vdata.nodes or {}) do
    if node.name then installedNodes[node.name] = true end
  end
  for _, part in pairs(data.vdata.activePartsData) do
    for _, slot in ipairs(part.slots2 or {}) do
      if type(slot.name) == 'string' and slot.name:match('^capsule_.*seats.*_ballast$') then
        activeSlots[slot.name] = true
      end
    end
  end
  for slotName in pairs(activeSlots) do
    for _, partName in ipairs(compatible[slotName] or {}) do
      local part = partIO.getPart(data.ioCtx, partName)
      for _, slot in ipairs(part and part.slots2 or {}) do
        local id, deck
        if type(slot.name) == 'string' then
          id, deck = slot.name:match('^capsule_dummy_sit_(([lu])%d+%l+)$')
        end
        local pos = slot.nodeMove
        local row, letter
        if type(slot.description) == 'string' then row, letter = slot.description:match('(%d+)([A-Z]+)$') end
        if id and row and pos and tonumber(pos.x) and tonumber(pos.y) and tonumber(pos.z) and not seats[id] then
          local prefix = slot.variables and slot.variables['$prefix']
          local rotation = slot.nodeRotate or slot.nodeRotate1
          seats[id] = {id = 'capsule_' .. id, deck = deck == 'u' and 'upper' or 'lower', row = tonumber(row), letter = letter,
            x = tonumber(pos.x), y = tonumber(pos.y), z = tonumber(pos.z) + .45, yaw = tonumber(rotation and rotation.z) or 0,
            stockOccupant = prefix and installedNodes[prefix .. '_0'] or false}
        end
      end
    end
  end
  local result = {}
  for _, seat in pairs(seats) do result[#result + 1] = seat end
  return result
end

local cachedCabinData, cachedCabin
local function cabinFor(vehicle)
  local data = core_vehicle_manager and core_vehicle_manager.getVehicleData(vehicle:getId())
  local vdata = data and data.vdata
  if not vdata or not vdata.activePartsData then return end
  if cachedCabinData == vdata then return cachedCabin end

  local model = vehicle:getJBeamFilename()
  local seats, seen = model == 'capsule' and capsuleCabinSeats(data) or {}, {}
  for _, part in pairs(vdata.activePartsData) do
    for _, slot in ipairs(part.slots2 or {}) do
      local id = type(slot.name) == 'string' and slot.name:match('^seat_occupant_(%d+[LRC][A-Z]?)$')
      local pos = slot.nodeMove
      if id and not seen[id] and pos and tonumber(pos.x) and tonumber(pos.y) and tonumber(pos.z) then
        seen[id] = true
        seats[#seats + 1] = {id = id, x = pos.x, y = pos.y, z = pos.z, yaw = tonumber(slot.nodeRotate1 and slot.nodeRotate1.z) or 0}
      end
    end
  end
  table.sort(seats, function(a, b)
    if a.deck ~= b.deck then return (a.deck or '') < (b.deck or '') end
    local rowA, rowB = a.row or tonumber(a.id:match('^%d+')), b.row or tonumber(b.id:match('^%d+'))
    if rowA ~= rowB then return rowA < rowB end
    if a.x ~= b.x then return a.x > b.x end
    return a.id < b.id
  end)
  cachedCabinData = vdata
  cachedCabin = (#seats > 3 or model == 'citybus' or model == 'capsule') and {id = vehicle:getId(), seats = seats} or nil
  return cachedCabin
end

function M.cabinSeats(id)
  local vehicle = id and getObjectByID(id) or getPlayerVehicle(0)
  return vehicle and cabinFor(vehicle) or nil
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
  local function add(key, seatId, cabinSeat)
    local seat = seats[seatId]
    local profile = data.seats[key]
    local mass = tonumber(type(profile) == 'table' and profile.mass or profile)
    modelSeats[key] = seat or cabinSeat
    if mass and not (cabinSeat and cabinSeat.stockOccupant) then
      profiles[key] = {age = type(profile) == 'table' and (tonumber(profile.age) or 35) or 35}
    end
    if mass and seat and not seat.isDriver and seat.partPath then
      desired[seatId] = math.min(300, math.max(1, mass))
    end
  end
  local cabin = cabinFor(vehicle)
  if cabin then
    for _, seat in ipairs(cabin.seats) do add('bus_' .. seat.id, seat.id, seat) end
  else
    add('frontRight', driverOnRight and 'FL' or 'FR')
    add('rearLeft', seats.RL and 'RL' or 'R1L')
    add('rearRight', seats.RR and 'RR' or 'R1R')
  end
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
  if driverControl then clearDriverControl() end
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
  if driverControl then clearDriverControl() end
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
  if driverControl and driverControl.vehicleId == id then clearDriverControl() end
  visiblePassengers[id] = nil
  if captureHistory and captureHistory.id == id then captureHistory = nil end
end

function M.onVehicleSwitched(oldId, newId, player)
  if player == 0 and driverControl and driverControl.vehicleId ~= newId then clearDriverControl() end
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
  return name == 'driver' or name == 'onboard.driver' or (type(name) == 'string' and name:sub(1, 9) == 'occupant.')
end

local function activeCameraName()
  return core_camera and core_camera.getActiveCamName and core_camera.getActiveCamName(0)
end

local function applyDriverControl(vehicle, cockpit)
  local payload = (cockpit or driverControl.fatal) and driverControl or neutralDriverControl
  local blocked = payload.unconscious
  local releaseHeldInput = blocked and not drivingBlocked
  setDrivingBlocked(blocked)
  local encoded = jsonEncode(payload)
  if encoded ~= lastDriverControl then
    lastDriverControl = encoded
    sendVehicleControl(vehicle, encoded, releaseHeldInput)
  end
end

function M.setDriverControlState(value)
  local ok, data = pcall(jsonDecode, value)
  local vehicle = getPlayerVehicle(0)
  if not ok or type(data) ~= 'table' or not vehicle or data.vehicleId ~= vehicle:getId() then return end
  if not data.active or (core_replay and core_replay.getState() == 'playback') then
    if driverControl then clearDriverControl() end
    return
  end
  if driverControl and driverControl.vehicleId ~= data.vehicleId then clearDriverControl() end
  driverControl = {vehicleId = data.vehicleId, unconscious = data.unconscious == true or data.fatal == true, fatal = data.fatal == true,
    armsBrokenSides = math.min(2, math.max(0, tonumber(data.armsBrokenSides) or 0)),
    legDegraded = data.legDegraded == true, shockSluggish = data.shockSluggish == true, medKitBusy = data.medKitBusy == true}
  applyDriverControl(vehicle, isCockpit(activeCameraName()))
  setRecoveryBlocked(data.fatal == true and data.sceneRecovery == true and spawn and spawn.safeTeleport ~= nil and
    not (career_career and career_career.isActive()) or false)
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
  local vehicle = getPlayerVehicle(0)
  local cockpit = isCockpit(name) and vehicle and vehicleId == vehicle:getId() or false
  if vehicle and driverControl and driverControl.vehicleId == vehicle:getId() then applyDriverControl(vehicle, cockpit) end
  guihooks.trigger('BeamNGInjuryDriverView', cockpit)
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
  if driverControl then clearDriverControl() end
  if gameplay_seatOccupants then
    for id in pairs(visiblePassengers) do clearPassengerModels(id, gameplay_seatOccupants) end
  end
  lastReset = nil
  captureHistory = nil
end

return M
