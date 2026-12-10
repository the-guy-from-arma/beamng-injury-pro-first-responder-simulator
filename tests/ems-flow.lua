local states, radios = {}, {}
local replayState, vehicleId = 'inactive', 48
local arrive, cleaned = false, 0
extensions = {crashEmergencyFleet = {
  begin = function() return {trafficCleared = 0} end,
  finish = function() cleaned = cleaned + 1 end,
  clearTraffic = function(fleet, now) fleet.sweepUntil = now + 12 end,
  step = function(_, units)
    local arrivals = {}
    if arrive then
      for key, unit in pairs(units) do
        if unit.status == 'responding' then
          unit.status = 'on_scene'
          arrivals[#arrivals + 1] = key
        end
      end
    end
    return arrivals
  end
}}
core_replay = {getState = function() return replayState end}
guihooks = {trigger = function(event, data)
  if event == 'CrashEmergencyResponse' then states[#states + 1] = data end
  if event == 'CrashEmergencyRadio' then
    local state = states[#states]
    assert(state.active and state.incidentId == data.incidentId)
    local unit, status = (data.clip or ''):match('^(%a+)_(%a+)$')
    if status == 'responding' or status == 'scene' then
      assert(state.units[unit].status == (status == 'scene' and 'on_scene' or 'responding'))
    end
    radios[#radios + 1] = data
  end
end}
function getPlayerVehicle()
  return vehicleId and {getId = function() return vehicleId end}
end

local function current() return states[#states] end
local ems = dofile('src/crashEmergencyResponse.lua')
local driver = {key = 'driver', injured = true, maxSeverity = 4, external = true, internal = true,
  distress = true, limb = true, critical = true, bleeding = 230, summary = 'Chest and leg injuries.',
  limbTarget = 'Broken right foot'}
local passenger = {key = 'frontRight', dead = true, injured = true, deathCause = 'Fatal trauma'}
local rear = {key = 'rearLeft', injured = true, maxSeverity = 3, internal = true}
local snapshot = {vehicleId = 48, patients = {driver, passenger, rear}}

ems.setSettings({racingMode = false, autoGameMaster = false, delay = 0})
ems.updatePatients(snapshot)
assert(current().crash and not current().dispatched and current().units.ems.status == 'available')
arrive = true
ems.clearNearbyTraffic()
ems.onUpdate(3, 3)
assert(current().clearingTraffic and not current().atScene and #radios == 0)
assert(current().units.engine.status == 'available' and current().units.police.status == 'available')
arrive = false
ems.dispatch()
assert(current().patients.frontRight.doa and not current().atScene)
assert(radios[1].clip == 'dispatch')
local incident = current().incidentId
local function action(id, key)
  return ems.startAction({incidentId = incident, action = id, key = key or 'driver'})
end
assert(action('assess') ~= true)
ems.onUpdate(50, 50)
assert(not current().atScene and action('assess') ~= true, 'Elapsed time must never unlock care')
ems.clearNearbyTraffic()
assert(current().clearingTraffic)
arrive = true
ems.onUpdate(1, 1)
assert(current().atScene and current().patients.driver.priority == 'Immediate')
assert(not current().task and action('bleeding') ~= true)
assert(action('assess') == true)
assert(current().task.step == 1 and current().task.steps[1].label == 'Responsiveness')
assert(action('assess', 'rearLeft') ~= true)
ems.onUpdate(2, 2)
assert(not current().patients.driver.assessed and current().task.step == 2)
replayState = 'playback'
ems.onUpdate(20, 20)
assert(not current().patients.driver.assessed and current().task.step == 2 and action('assess') ~= true)
replayState = 'inactive'
ems.onUpdate(2, 2)
assert(not current().patients.driver.assessed and current().task.step == 3)
ems.onUpdate(1, 1)
assert(current().patients.driver.assessed)
assert(action('confirm') ~= true)
assert(action('breathing') == true)
ems.onUpdate(10, 10)
assert(current().patients.driver.completed.breathing and not current().patients.rearLeft.completed.breathing)
assert(action('bleeding') == true)
ems.onUpdate(20, 20)
assert(current().patients.driver.completed.bleeding and current().patients.driver.internal)
assert(action('limb') == true)
assert(current().task.target == 'Broken right foot' and current().task.step == 1)
ems.onUpdate(4, 4)
assert(current().task.step == 2 and radios[#radios].voice == 'scene_limb_2')
ems.onUpdate(7, 7)
assert(current().task.step == 3 and not current().patients.driver.completed.limb)
assert(current().log[#current().log - 1].text:find('Fitting a support', 1, true))
assert(current().log[#current().log].text:find('Checking the fit', 1, true))
assert(radios[#radios].task.step == 3)
ems.onUpdate(4, 4)
assert(current().patients.driver.completed.limb)
assert(action('transport') == true)
ems.onUpdate(25, 25)
assert(current().patients.driver.state == 'handed_off')
assert(action('confirm', 'frontRight') ~= true)
assert(action('assess', 'frontRight') == true)
ems.onUpdate(5, 5)
assert(radios[#radios].clip == 'assessed_fatality')
assert(action('confirm', 'frontRight') == true)
assert(radios[#radios].clip ~= 'confirmed_death')
ems.onUpdate(5, 5)
assert(current().patients.frontRight.completed.confirm)
assert(radios[#radios].clip == 'confirmed_death')
assert(action('assess', 'rearLeft') == true)
ems.onUpdate(5, 5)
assert(action('bleeding', 'rearLeft') ~= true)
assert(action('transport', 'rearLeft') == true)
rear.dead = true
ems.updatePatients(snapshot)
ems.onUpdate(1, 1)
assert(not current().task and current().patients.rearLeft.state == 'died_after_arrival' and not current().patients.rearLeft.doa)
assert(#current().log > 12 and #radios >= 5)
ems.resetForVehicle(48)
assert(not current().active and action('assess') ~= true and cleaned == 1)
arrive = false
ems.dispatch()
assert(radios[#radios].clip == 'dispatch_assistance')
ems.onUpdate(1, 1)
assert(current().units.ems.status == 'responding' and radios[#radios].clip == 'ems_responding')
local repaired = false
getPlayerVehicle = function()
  return {getId = function() return vehicleId end, getPosition = function() return {} end, getDirectionVector = function() return {} end}
end
quatFromDir = function() return {} end
spawn = {safeTeleport = function(_, _, _, _, _, _, _, reset) repaired = reset end}
assert(ems.conclude({incidentId = current().incidentId}) ~= true)
arrive = true
ems.onUpdate(49, 49)
local recovery = {incidentId = current().incidentId, vehicleId = vehicleId}
ems.requestTotalLossTow({incidentId = recovery.incidentId + 1, vehicleId = vehicleId})
assert(not current().units.tow)
local callsBeforeTow = #radios
ems.requestTotalLossTow(recovery)
ems.requestTotalLossTow(recovery)
assert(current().units.tow.status == 'responding' and not repaired)
assert(ems.conclude(recovery) ~= true)
ems.onUpdate(1, 1)
assert(current().units.tow.status == 'on_scene' and #radios == callsBeforeTow)
assert(ems.conclude({incidentId = current().incidentId}) == true and repaired and not current().active)
ems.setSettings({racingMode = true})
ems.dispatch()
assert(not current().active)

local rawEvents, controlsBlocked = false, false
Input = {setForwardRawEvents = function(active) rawEvents = active end}
core_input_actionFilter = {
  setGroup = function() end,
  createActionTemplate = function(_, _, actions) return actions end,
  addAction = function(_, _, active) controlsBlocked = active end,
  clear = function() controlsBlocked = false end
}
ems.setGameMasterControls('true')
assert(rawEvents and controlsBlocked, 'Game Master must capture controller input')
ems.onUiChangedState('menu')
assert(not rawEvents and not controlsBlocked, 'The stock pause menu must receive buttons')
ems.onUiChangedState('play')
assert(rawEvents and controlsBlocked, 'Controller input must return to the open Game Master')
ems.onClientEndMission()
assert(not rawEvents and not controlsBlocked, 'Leaving the mission must release control')

local camera, globalCamera
core_camera = {
  getActiveCamName = function() return camera end,
  getActiveGlobalCameraName = function() return globalCamera end
}
extensions.beamngInjuryRepair = dofile('src/beamngInjuryRepair.lua')
local overhead = 0
extensions.crashSceneCommand = {
  begin = function() return {} end,
  finish = function() end,
  snapshot = function(scene) return scene end,
  openOverhead = function() overhead = overhead + 1 end
}
ems.setSettings({racingMode = false, autoGameMaster = true})
for _, view in ipairs({'driver', 'occupant.frontRight', 'free'}) do
  camera = view
  globalCamera = view == 'free' and view or nil
  ems.noticeImpact(vehicleId)
  assert(current().crash and overhead == 0, 'Automatic overhead is only for exterior vehicle views')
  ems.resetForVehicle(vehicleId)
end
camera, globalCamera = 'orbit', nil
ems.noticeImpact(vehicleId)
assert(current().crash and overhead == 1)
ems.resetForVehicle(vehicleId)
camera = 'driver'
ems.openGameMaster()
assert(overhead == 2, 'Manual Game Master remains available from the cockpit')
ems.resetForVehicle(vehicleId)
print('EMS dispatch, arrival, assessment, treatment, transport, death, replay, reset, and controller ownership passed.')
