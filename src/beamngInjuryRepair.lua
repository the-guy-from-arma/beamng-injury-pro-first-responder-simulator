local M = {version = 4}
local safeTeleport, wrappedTeleport
local serial = 0
local lastReset

local function playerId()
  local vehicle = getPlayerVehicle(0)
  return vehicle and vehicle:getId()
end

local function resetVehicle(id, reason)
  if not id or id ~= playerId() then return end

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
  if id then resetVehicle(id, 'Repair') end
  return ...
end

function M.onExtensionLoaded()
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

function M.onExtensionUnloaded()
  if spawn and spawn.safeTeleport == wrappedTeleport and safeTeleport then
    spawn.safeTeleport = safeTeleport
  end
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

function M.requestCameraState()
  local name = core_camera and core_camera.getActiveCamName and core_camera.getActiveCamName(0)
  guihooks.trigger('BeamNGInjuryDriverView', isCockpit(name) and playerId() ~= nil)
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
    gameValue = tonumber(config.Value or model.Value),
    level = getCurrentLevelIdentifier and getCurrentLevelIdentifier() or nil
  })
end

function M.onClientEndMission()
  lastReset = nil
end

return M
