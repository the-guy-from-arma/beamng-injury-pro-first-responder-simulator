local M = {}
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

function M.onClientEndMission()
  lastReset = nil
end

return M
