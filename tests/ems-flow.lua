local states, radios = {}, {}
local replayState, vehicleId = 'inactive', 48
local arrive, cleaned = false, 0
extensions = {crashEmergencyFleet = {
  begin = function() return {trafficCleared = 0} end,
  finish = function() cleaned = cleaned + 1 end,
  clearTraffic = function(fleet, now) fleet.sweepUntil = now + 12 end,
  step = function(_, units, now)
    local arrivals = {}
    if arrive then
      for key, unit in pairs(units) do
        if unit.status == 'responding' and now >= (unit.arrivalDue or 0) then
          unit.status = 'on_scene'
          arrivals[#arrivals + 1] = key
        end
      end
    end
    return arrivals
  end
}}
extensions.crashMedicalInterventions = dofile('src/crashMedicalInterventions.lua')
extensions.crashPatientCare = dofile('src/crashPatientCare.lua')
extensions.crashSecondaryPatients = dofile('src/crashSecondaryPatients.lua')
extensions.crashVehicleContacts = dofile('src/crashVehicleContacts.lua')
core_replay = {getState = function() return replayState end}
guihooks = {trigger = function(event, data)
  if event == 'CrashEmergencyResponse' then states[#states + 1] = data end
  if event == 'CrashEmergencyRadio' then
    local state = states[#states]
    assert(state.active and state.incidentId == data.incidentId)
    local unit, status = (data.clip or ''):match('^(%a+)_(%a+)$')
    if status == 'responding' or status == 'scene' then
      local expected = status == 'scene' and 'on_scene' or 'responding'
      local matched = false
      for key, assigned in pairs(state.units) do
        if (assigned.role or key) == unit and (not data.wave or assigned.wave == data.wave) and
            (assigned.status == expected or data.wave and status == 'responding' and assigned.status == 'on_scene') then
          matched = true
        end
      end
      assert(matched)
    end
    radios[#radios + 1] = data
  end
end}
function getPlayerVehicle()
  return vehicleId and {getId = function() return vehicleId end}
end

local function current() return states[#states] end
local ems = dofile('src/crashEmergencyResponse.lua')
local occlusion = {nativeMenu = true}
extensions.ui_apps_minimap_minimap = {
  setOcclusionTransform = function(id, x, y, w, h) occlusion[id] = {x, y, w, h} end,
  resetOcclusionTransform = function(id) occlusion[id] = nil end
}
ems.setTreatmentMapHidden('true')
assert(table.concat(occlusion.injuryProTreatment, ',') == '0,0,1,1')
ems.setTreatmentMapHidden('false')
assert(not occlusion.injuryProTreatment and occlusion.nativeMenu)
ems.setTreatmentMapHidden(true)
ems.onClientEndMission()
assert(not occlusion.injuryProTreatment and occlusion.nativeMenu)
local cursor = {shows = 0, cursorVisibility = false, mouseLocked = false}
core_vehicleTriggers = {state = cursor}
package.loaded['client/canvas'] = {
  showCursor = function() cursor.shows = cursor.shows + 1; cursor.cursorVisibility = true; cursor.mouseLocked = false end
}
scenetree = {findObject = function(name)
  assert(name == 'Canvas')
  return {setCursorVisible = function(_, visible) cursor.cursorVisibility = visible end}
end}
ems.setMenuCursor('true')
ems.onUpdate(0, 0)
assert(cursor.cursorVisibility and cursor.shows == 1)
ems.onUpdate(0, 0)
assert(cursor.shows == 1, 'The cursor must not be forced every frame')
cursor.mouseLocked = true
ems.onMouseLocked(true)
replayState = 'playback'
ems.onUpdate(0, 0)
assert(not cursor.mouseLocked and cursor.shows == 2, 'Replay controls must release mouse capture')
replayState = 'inactive'
ems.setMenuCursor('false')
assert(not cursor.cursorVisibility, 'Return to the previous driving cursor visibility')
ems.setMenuCursor(true)
ems.onUpdate(0, 0)
ems.onUiChangedState('menu')
ems.onCursorVisibilityChanged(false)
ems.onUpdate(0, 0)
assert(cursor.shows == 3, 'The native pause menu owns the cursor')
ems.onUiChangedState('play')
ems.onUpdate(0, 0)
assert(cursor.shows == 4)
ems.onClientEndMission()
ems.onMouseLocked(true)
ems.onUpdate(0, 0)
assert(cursor.shows == 4)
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
local function interactive(id, key)
  return ems.startAction({incidentId = incident, action = id, key = key or 'driver', interactive = true})
end
local function choose(id)
  return ems.chooseCare({incidentId = incident, token = current().task.token, choice = id})
end
assert(action('assess') ~= true)
ems.onUpdate(50, 50)
assert(not current().atScene and action('assess') ~= true, 'Elapsed time must never unlock care')
ems.clearNearbyTraffic()
assert(current().clearingTraffic)
arrive = true
ems.onUpdate(1, 1)
assert(current().atScene and current().patients.driver.priority == 'Immediate')
local phaseCalls = {}
for _, radio in ipairs(radios) do
  if radio.clip:match('_responding$') or radio.clip:match('_scene$') then phaseCalls[#phaseCalls + 1] = radio.clip end
end
assert(table.concat(phaseCalls, ',') == 'ems_responding,ems_scene')
for _, key in ipairs({'ems', 'police', 'engine', 'ladder'}) do
  assert(current().units[key].status == 'on_scene')
end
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
assert(ems.requestCoroner({incidentId = incident}) ~= true)
driver.failingBreathing = true
driver.vitals = {pulse = 106, oxygen = 69, respiration = 7, bleed = 230, systolic = 79}
ems.updatePatients(snapshot)
assert(interactive('assess') == true)
ems.onUpdate(2, 2)
assert(current().task.awaitingChoice and choose('invalid') ~= true)
ems.onUpdate(12, 12)
assert(current().task.awaitingChoice, 'Care must wait for the operator while the scene clock advances')
assert(choose('symptoms') == true)
ems.onUpdate(3, 3)
assert(current().patients.driver.chart.entries[2].text:find('trouble catching', 1, true))
assert(interactive('breathing') == true)
ems.onUpdate(3, 3)
assert(choose('oxygen') == true and current().patients.driver.fieldCare.oxygen)
assert(not current().patients.driver.fieldCare.breathing)
ems.onUpdate(7, 7)
assert(not current().patients.driver.completed.breathing)
assert(interactive('breathing') == true)
ems.onUpdate(3, 3)
assert(choose('ventilation') == true and current().patients.driver.fieldCare.ventilation)
driver.vitals.oxygen, driver.vitals.respiration = 85, 12
ems.updatePatients(snapshot)
ems.onUpdate(7, 7)
assert(current().patients.driver.completed.breathing and not current().patients.rearLeft.completed.breathing)
local chart = current().patients.driver.chart.entries
assert(chart[#chart].before.oxygen == 69 and chart[#chart].after.oxygen == 85)
assert(interactive('bleeding') == true)
ems.onUpdate(5, 5)
assert(choose('limb_control') == true and not current().patients.driver.fieldCare.bleeding)
ems.onUpdate(15, 15)
assert(not current().patients.driver.completed.bleeding)
assert(interactive('bleeding') == true)
ems.onUpdate(5, 5)
assert(choose('pressure') == true and current().task.contact and not current().patients.driver.fieldCare.bleeding)
local contactToken = current().task.token
local function hold(held)
  ems.setCareContact({incidentId = incident, token = contactToken, held = held})
end
hold(true)
ems.onUpdate(.5, .5)
assert(current().task.contact.elapsed == .5)
ems.onUpdate(2, 2)
assert(current().task.contact.elapsed == 0, 'A lost hold must expire and reset the active step')
for _ = 1, 6 do
  hold(true)
  ems.onUpdate(.5, .5)
end
assert(not current().task.contact and current().patients.driver.fieldCare.bleeding)
driver.vitals.bleed = 80
ems.updatePatients(snapshot)
ems.onUpdate(15, 15)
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
assert(ems.writeCareNote({incidentId = incident, key = 'driver', notes = ' Patient reports chest pain. '}) == true)
assert(interactive('transport') == true)
ems.onUpdate(7, 7)
assert(choose('trauma') == true)
ems.onUpdate(18, 18)
assert(current().patients.driver.state == 'handed_off')
assert(current().patients.driver.chart.handoff.destination == 'Trauma center')
assert(action('confirm', 'frontRight') ~= true)
assert(action('assess', 'frontRight') == true)
ems.onUpdate(5, 5)
assert(radios[#radios].clip == 'assessed_fatality')
assert(action('confirm', 'frontRight') == true)
assert(radios[#radios].clip ~= 'confirmed_death')
ems.onUpdate(5, 5)
assert(current().patients.frontRight.completed.confirm)
assert(radios[#radios].clip == 'confirmed_death')
assert(current().units.coroner.status == 'available' and current().closureBlock)
local function coroner(action, identification)
  return ems.coronerCase({incidentId = incident, key = 'frontRight', action = action,
    identification = identification, notes = 'Scene witness statement logged.'})
end
assert(coroner('document', 'pending') ~= true)
assert(ems.requestCoroner({incidentId = incident}) == true)
ems.onUpdate(1, 1)
assert(current().units.coroner.status == 'on_scene')
assert(coroner('receive') ~= true)
assert(current().coronerTask and current().coronerTask.id == 'document', 'Coroner automatically examines documented deaths')
assert(action('assess', 'rearLeft') == true, 'Coroner and medic work independently')
ems.onUpdate(10, 10)
assert(current().patients.frontRight.coroner.state == 'documented')
assert(current().patients.frontRight.coroner.notes:find('Automated coroner examination',1,true))
assert(current().coronerTask and current().coronerTask.id == 'receive', 'Coroner automatically transfers custody')
ems.onUpdate(12, 12)
assert(current().patients.frontRight.coroner.state == 'received')
assert(not current().closureBlock)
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
repaired = false
ems.noticeImpact(vehicleId)
local resetScene = {incidentId = current().incidentId, vehicleId = vehicleId}
local cleanedBeforeReset = cleaned
assert(ems.resetScene({incidentId = resetScene.incidentId, vehicleId = vehicleId + 1}) ~= true)
assert(ems.resetScene({vehicleId = vehicleId}) ~= true and not repaired)
replayState = 'playback'
assert(ems.resetScene(resetScene) ~= true and not repaired)
replayState = 'inactive'
assert(ems.resetScene(resetScene) == true and repaired and not current().active)
assert(cleaned == cleanedBeforeReset + 1)
assert(ems.resetScene(resetScene) ~= true and cleaned == cleanedBeforeReset + 1)
repaired = false
assert(ems.resetScene({vehicleId = vehicleId + 1}) ~= true and not repaired)
assert(ems.resetScene({vehicleId = vehicleId}) == true and repaired and not current().active)
assert(cleaned == cleanedBeforeReset + 1)
ems.setSettings({racingMode = true})
ems.dispatch()
assert(not current().active)

local rawEvents, controlsBlocked = false, false
local actionMasks, neutralized, heldBrake = {}, 0, 0
getPlayerVehicle = function()
  return {getId = function() return vehicleId end, queueLuaCommand = function(_, command)
    assert(command:find('neutralizeControls', 1, true))
    neutralized = neutralized + 1
    heldBrake = 0
  end}
end
Input = {setForwardRawEvents = function(active) rawEvents = active end}
core_input_actionFilter = {
  setGroup = function() end,
  createActionTemplate = function(_, _, actions) return actions end,
  addAction = function(_, _, active) controlsBlocked = active end,
  clear = function() controlsBlocked = false end,
  setActionMapPlayerBlocked = function(owner, map, player, blocked)
    assert(owner == 'injuryGameMasterDriving' and player == 0)
    actionMasks[map] = blocked
  end,
  clearActionMapPlayerMasks = function(owner)
    assert(owner == 'injuryGameMasterDriving')
    assert(heldBrake == 0, 'Clear a latched pedal before restoring the driving action map')
    actionMasks = {}
  end
}
ems.setGameMasterControls('true')
assert(rawEvents and controlsBlocked and actionMasks.VehicleCommon and actionMasks.VehicleSpecific and neutralized == 1,
  'Game Master must capture controller input and clear held driving controls')
heldBrake = 1 -- The input queue can retain a press when the overlay consumes its release.
ems.onUiChangedState('menu')
assert(not rawEvents and not controlsBlocked and not next(actionMasks), 'Pause must receive buttons when the scene camera is inactive')
ems.onUiChangedState('play')
assert(rawEvents and controlsBlocked and actionMasks.VehicleCommon and neutralized == 3)
ems.onClientEndMission()
assert(not rawEvents and not controlsBlocked and not next(actionMasks), 'Leaving the mission must release control')

local camera, globalCamera
core_camera = {
  getActiveCamName = function() return camera end,
  getActiveGlobalCameraName = function() return globalCamera end
}
extensions.beamngInjuryRepair = dofile('src/beamngInjuryRepair.lua')
local overhead = 0
extensions.crashSceneCommand = {
  begin = function() return {} end,
  finish = function() globalCamera = nil end,
  snapshot = function(scene) return scene end,
  openOverhead = function(scene) overhead = overhead + 1; globalCamera = 'injurySceneCamera'; scene.view = 'overhead' end,
  command = function(scene) globalCamera = nil; scene.view = 'driver'; return true end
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
assert(actionMasks.VehicleCommon and actionMasks.VehicleSpecific and not rawEvents, 'Native entry must block driving before HUD capture')
ems.setGameMasterControls(true)
ems.onUiChangedState('menu')
assert(not rawEvents and not controlsBlocked and actionMasks.VehicleCommon and actionMasks.VehicleSpecific,
  'The pause menu gets its own controls while driving remains blocked behind it')
ems.onUiChangedState('play')
ems.setGameMasterControls(false)
assert(not rawEvents and actionMasks.VehicleCommon, 'A HUD reload must leave the native camera protected')
heldBrake = 1
assert(ems.commandScene({action='view', view='driver', incidentId=current().incidentId}) == true)
assert(not next(actionMasks), 'Returning to the driver view must release driving')
ems.resetForVehicle(vehicleId)
camera = 'driver'
ems.openGameMaster()
assert(overhead == 2, 'Manual Game Master remains available from the cockpit')
ems.resetForVehicle(vehicleId)
assert(not next(actionMasks), 'Repair or reset must release the native camera lock')
camera, globalCamera = 'orbit', nil
ems.setSettings({autoGameMaster = false})
ems.noticeImpact(vehicleId)
assert(current().crash and not current().settings.autoGameMaster and overhead == 2 and not globalCamera,
  'A crash with auto-open disabled must keep the native third-person camera')
assert(not next(actionMasks), 'An automatic camera opt-out must leave Game Master driving filters inactive')
ems.openGameMaster()
assert(overhead == 3, 'Game Master can still be opened manually with auto-open disabled')
ems.resetForVehicle(vehicleId)
print('EMS dispatch, arrival, assessment, treatment, transport, death, replay, reset, and controller ownership passed.')

local filterGroups, filters, vehicleCommands = {}, {}, {}
core_input_actionFilter = {
  setGroup = function(name, list) filterGroups[name] = list end,
  addAction = function(_, name, enabled)
    for _, key in ipairs(filterGroups[name]) do filters[key] = enabled end
  end
}
local vehicle = {
  getId = function() return vehicleId end,
  queueLuaCommand = function(_, command) vehicleCommands[#vehicleCommands + 1] = command end
}
getPlayerVehicle = function() return vehicle end
scenetree = {findObjectById = function(id) return id == vehicleId and vehicle end}
log = function() end
jsonEncode = function(data) return data.unconscious and 'locked' or 'free' end
jsonDecode = function(data) return data end
serialize = tostring
local repair = extensions.beamngInjuryRepair
local function setDriverState(unconscious, fatal)
  repair.setDriverControlState({vehicleId = vehicleId, active = true, unconscious = unconscious, fatal = fatal, sceneRecovery = true})
end
camera = 'occupant.driver'
setDriverState(true)
assert(filters.accelerate and filters.steer_left and not filters.reset_physics)
assert(vehicleCommands[#vehicleCommands]:find('input.neutralizeControls', 1, true))
setDriverState(false)
assert(not filters.accelerate)
setDriverState(true)
assert(filters.accelerate)
repair.onCameraChanged(0, 'orbit', vehicleId)
assert(not filters.accelerate)
repair.onCameraChanged(0, 'occupant.driver', vehicleId)
assert(filters.accelerate)
setDriverState(true, true)
repair.onCameraChanged(0, 'orbit', vehicleId)
assert(filters.accelerate and filters.reset_physics and filters.recover_vehicle)
repair.onVehicleResetted(vehicleId)
assert(not filters.accelerate and not filters.reset_physics and not filters.recover_vehicle)
print('Driver control follows recurring cockpit blackouts, releases in Orbit for living drivers, and stays locked after a fatality until recovery.')

local critical = {key = 'driver', injured = true, unconscious = true, arrest = false, distress = true,
  failingBreathing = true, maxSeverity = 4, bloodShare = .7, vitals = {pulse = 113, systolic = 91, diastolic = 62}}
extensions.crashSceneCommand.step = function() end
extensions.crashSceneCommand.leaveView = function(scene) scene.view = 'driver' end
extensions.crashTrafficPlan = {
  new = function() return {} end, step = function() end, release = function() end,
  snapshot = function() return {held = 0, stopping = 0} end
}
ems.updatePatients({vehicleId = vehicleId, patients = {critical}})
ems.dispatch()
ems.onUpdate(1, 1)
incident = current().incidentId
assert(current().atScene and action('assess') == true)
ems.onUpdate(5, 5)
assert(action('cpr') ~= true, 'A pulse must rule out CPR')
local function monitor(operation)
  return ems.patientMonitor({incidentId = incident, key = 'driver', action = operation})
end
assert(monitor('attach') == true and current().patients.driver.monitor.cuffAt)
ems.onUpdate(3, 3)
assert(not current().patients.driver.monitor.pressure)
critical.vitals.systolic = 85
ems.updatePatients({vehicleId = vehicleId, patients = {critical}})
ems.onUpdate(1, 1)
assert(current().patients.driver.monitor.pressure.systolic == 85)
assert(monitor('record') and current().patients.driver.monitor.lastSnapshot.systolic == 85)
critical.arrest = true
critical.vitals = {pulse = 0, respiration = 0}
ems.updatePatients({vehicleId = vehicleId, patients = {critical}})
ems.onUpdate(.5, .5)
assert(current().patients.driver.arrest and current().patients.driver.priority == 'Immediate')
assert(monitor('pressure') and action('transport') ~= true)
assert(action('cpr'))
local request = {incidentId = incident, token = current().task.token}
ems.onUpdate(1.1, 1.1)
for _ = 1, 7 do
  ems.performCompression(request)
  ems.onUpdate(.22, .22)
end
assert(current().task.cpr.feedback == 'Too fast')
ems.onUpdate(20, 20)
assert(not current().patients.driver.lastResuscitation.restored)
assert(current().patients.driver.monitor.pressure.unreadable and not current().patients.driver.monitor.pressure.systolic)
assert(action('cpr'))
request.token = current().task.token
assert(ems.resuscitationSupport(request) == true)
ems.onUpdate(1.1, 1.1)
for _ = 1, 13 do
  ems.performCompression(request)
  ems.onUpdate(.56, .56)
end
ems.onUpdate(2, 2)
assert(current().patients.driver.lastResuscitation.restored)
assert(current().patients.driver.fieldCare.ventilation and current().patients.driver.fieldCare.resuscitations == 1)
assert(not current().patients.driver.arrest)
assert(monitor('pressure') == true)
critical.arrest = false
critical.vitals = {pulse = 126, systolic = 77, diastolic = 50}
ems.updatePatients({vehicleId = vehicleId, patients = {critical}})
ems.onUpdate(4, 4)
assert(current().patients.driver.monitor.pressure.systolic == 77)
assert(current().patients.driver.chart.entries[#current().patients.driver.chart.entries].title == 'Cuff reading')
assert(extensions.crashPatientCare.resuscitationResult({bloodShare = .43, fieldCare = {ventilation = true}},
  {count = 13, onBeat = 12}) == false)
print('The EMS monitor measures and logs changing pressure. CPR rejects patients with pulses, tracks rhythm, and distinguishes unsuccessful and assisted recovery.')

ems.resetForVehicle(vehicleId)
local passengerA = {key = 'frontRight', injured = true, maxSeverity = 4, critical = true, external = true, distress = true,
  failingBreathing = true, vitals = {pulse = 115}}
local passengerB = {key = 'rearLeft', injured = true, maxSeverity = 3, limb = true, vitals = {pulse = 92}}
critical.arrest = false
ems.updatePatients({vehicleId = vehicleId, patients = {critical, passengerA, passengerB}})
incident = current().incidentId
assert(ems.dispatch({incidentId = incident, units = {'ems2', 'police2', 'countyEms', 'countyEngine'}}))
ems.onUpdate(7, 7)
assert(current().units.police2.status == 'on_scene' and current().units.police.status == 'available')
assert(current().units.countyEms.status == 'responding' and not current().atScene)
ems.onUpdate(1, 1)
assert(not current().atScene and current().medicKey == nil, 'Medic 2 does not take the player role')
assert(ems.startAction({incidentId=incident,key='driver',action='assess',interactive=true}) ~= true)
assert(ems.dispatch({incidentId=incident,units={'ems'}}))
ems.onUpdate(1,1)
assert(current().atScene and current().medicKey=='ems')
assert(ems.startAction({incidentId=incident,key='driver',action='assess',interactive=true}))
ems.onUpdate(36,36)
ems.onUpdate(1,1)
assert(current().task.provider=='ems' and current().aiTasks.ems2, 'Supporting crews remain autonomous')
replayState = 'playback'
ems.onUpdate(45, 45)
assert(current().task.awaitingChoice)
replayState = 'inactive'
for _ = 1, 85 do ems.onUpdate(1, 1) end
assert(current().patients.frontRight.completed.bleeding and current().patients.frontRight.fieldCare.ventilation)
assert(current().patients.rearLeft.completed.limb and current().patients.rearLeft.state == 'handed_off')
assert(current().patients.frontRight.chart.entries[1].provider ~= 'Medic 1')
assert(current().patients.rearLeft.chart.entries[1].provider ~= 'Medic 1')
assert(current().units.countyEngine.status == 'on_scene' and current().task.medicName == 'Medic 1')
assert(ems.requestTotalLossTow({incidentId = incident, vehicleId = vehicleId}) == nil)
assert(current().vehicleDisposition == 'tow' and current().totalLoss)
critical.dead = true
ems.updatePatients({vehicleId = vehicleId, patients = {critical, passengerA, passengerB}})
ems.onUpdate(1, 1)
assert(current().vehicleDisposition == 'impound' and current().totalLoss and current().units.tow.disposition == 'impound')
print('Individual unit calls, delayed mutual aid, separate AI patient assignments, replay pause, and impound priority passed.')
-- Direct patient actions use the same authoritative incident, ownership and replay guards.
ems.resetForVehicle(vehicleId)
local fieldPatient={key='driver',age=40,massKg=75,injured=true,maxSeverity=3,external=true,bleedingLimb=true,
 bleedingTarget='Open right thigh wound',internal=true,critical=true,vitals={pulse=110,oxygen=91,systolic=85},bloodShare=.8}
ems.updatePatients({vehicleId=vehicleId,patients={fieldPatient,passengerA}});incident=current().incidentId
assert(ems.dispatch({incidentId=incident,units={'ems','ems2'}}));ems.onUpdate(12,12);ems.requestState()
assert(current().atScene)
assert(ems.startFieldTreatment({incidentId=-1,key='driver',tool='exam',site='head'})~=true)
assert(ems.startFieldTreatment({incidentId=incident,key='frontRight',tool='exam',site='head'})~=true,'AI ownership is enforced by the backend')
local function fieldUse(tool,site)
 assert(ems.startFieldTreatment({incidentId=incident,key='driver',tool=tool,site=site})==true)
 local token=current().task.token
 assert(ems.fieldContact({incidentId=incident,token=token+1,site=site,control=.65,held=true})==false)
 for i=1,100 do
  ems.fieldContact({incidentId=incident,token=token,site=site,control=.65,held=true})
  ems.onUpdate(.1,.1);ems.requestState()
  if not current().task then return end
 end
 error('Hands-on action did not complete')
end
fieldUse('exam','head');assert(not current().patients.driver.assessed)
fieldUse('exam','chest');fieldUse('exam','rightArm');assert(current().patients.driver.assessed)
fieldUse('iv','rightArm');assert(current().patients.driver.fieldCare.iv.patent and current().fieldKit.iv==5)
assert(ems.startFieldTreatment({incidentId=incident,key='driver',tool='fentanyl',site='rightArm',dose=3,route='iv'})==true)
local fieldToken=current().task.token
replayState='playback';assert(ems.fieldContact({incidentId=incident,token=fieldToken,site='rightArm',control=.65,held=true})==false);replayState='inactive'
assert(ems.cancelCare({incidentId=incident,token=fieldToken})==true)
assert(current().fieldKit.fentanyl==5 and not current().patients.driver.fieldCare.medications,'Cancelled preparation uses stock but delivers no drug')
assert(ems.fieldTransport({incidentId=incident,key='driver',destination='emergency'})==true)
assert(math.abs(current().task.endsAt-current().clock-50)<.001 and not current().task.awaitingChoice)
assert(ems.cancelCare({incidentId=incident,token=current().task.token})==true)
assert(ems.fieldTransport({incidentId=incident,key='driver',destination='trauma'})==true)
assert(math.abs(current().task.endsAt-current().clock-32)<.001)
ems.onUpdate(33,33);ems.requestState();assert(current().patients.driver.state=='handed_off')
ems.resetForVehicle(vehicleId);ems.updatePatients({vehicleId=vehicleId,patients={fieldPatient}});incident=current().incidentId
assert(ems.dispatch({incidentId=incident,units={'ems'}}));ems.onUpdate(12,12);ems.requestState()
current().patients.driver.fieldCare.medicalDeath=true;current().patients.driver.fieldCare.medicalCause='Clinical arrest during care'
ems.updatePatients({vehicleId=vehicleId,patients={fieldPatient}});ems.requestState();assert(current().patients.driver.dead)
fieldPatient.dead=false;ems.updatePatients({vehicleId=vehicleId,patients={fieldPatient}});ems.requestState();assert(current().patients.driver.dead,'Fresh telemetry cannot revive a clinical death')
print('PASS authoritative hands-on interaction, AI ownership, stale tokens, replay, supplies, route-dependent transport and clinical-death persistence.')
-- Separate patient identities and treatment paths for a confirmed contacted vehicle.
ems.resetForVehicle(vehicleId)
core_vehicles={getModel=function() return {model={Type='Car',Name='Test Coupe'}} end}
local otherCommands={}
getObjectByID=function(id) if id==71 then return {getClassName=function() return 'BeamNGVehicle' end,getJBeamFilename=function() return 'testcar' end,queueLuaCommand=function(_,s) otherCommands[#otherCommands+1]=s end} end end
assert(not ems.recordVehicleContact({vehicleId=71,otherId=999,deltaV=12,peakG=25}))
assert(not ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=0/0,peakG=25}))
assert(ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=12,peakG=25}))
assert(not ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=15,peakG=30}),'Repeat contact must not reset care')
local otherKey='vehicle:71:driver';local otherPatient=current().patients[otherKey]
assert(otherPatient.otherVehicle and otherPatient.vehicleId==71 and current().vehicles[71].label=='Test Coupe')
assert(current().vehicles[71].occupancy=='driver_only' and current().vehicles[71].occupantCount==1)
assert(otherPatient.seatLabel=='Driver' and not otherPatient.identity and not otherPatient.age and not otherPatient.massKg and not otherPatient.restraint)
ems.updatePatients({vehicleId=vehicleId,patients={{key='driver',injured=true,maxSeverity=2,vitals={pulse=88}}}})
assert(current().patients.driver~=current().patients[otherKey],'Drivers must have independent care records')
incident=current().incidentId;assert(ems.dispatch({incidentId=incident,units={'ems'}}));ems.onUpdate(12,12);ems.requestState()
assert(ems.startFieldTreatment({incidentId=incident,key=otherKey,tool='exam',site='head'})==true)
local t=current().task.token
for i=1,35 do ems.fieldContact({incidentId=incident,token=t,site='head',control=.65,held=true});ems.onUpdate(.1,.1) end
ems.requestState();assert(current().patients[otherKey].exam.head and not current().patients.driver.exam)
current().patients[otherKey].assessed=true
assert(ems.startFieldTreatment({incidentId=incident,key=otherKey,tool='tourniquet',site='rightLeg'})==true)
t=current().task.token
for i=1,70 do ems.fieldContact({incidentId=incident,token=t,site='rightLeg',control=.65,held=true});ems.onUpdate(.1,.1) end
ems.requestState();assert(current().patients[otherKey].fieldCare.bleeding and not current().patients.driver.fieldCare.bleeding)
replayState='playback';assert(not ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=14,peakG=22}));replayState='inactive'
print('PASS confirmed other-vehicle contact, duplicate suppression, separate driver identity and working examination/tourniquet care.')

-- A vehicle used earlier in the mission keeps its explicit occupant roster when control changes.
ems.resetForVehicle(vehicleId)
local primaryId = vehicleId
vehicleId = 71
assert(not ems.recordOccupantRoster({vehicleId=primaryId,occupants={{key='driver'}}}))
local recordedRoster = {
  {key='driver',age=32,massKg=79.5,restraint='Seatbelt',identity={name='Test Driver',id='SIM-32',age=32}},
  {key='frontRight',age=25,massKg=62,restraint='No belt',identity={name='Test Passenger'}},
  {key='bus_capsule_u01a',label='Upper deck · Seat 1A',age=40,massKg=90},
  {key='frontRight',age=55},
  {key='not_a_seat',label='Invalid'}
}
ems.updatePatients({vehicleId=vehicleId,patients={},occupants=recordedRoster})
assert(not ems.recordOccupantRoster({vehicleId=vehicleId,occupants={{key='frontRight'}}}),
  'An incomplete publication cannot replace the recorded roster')
recordedRoster[1].identity.name = 'Mutated input'
recordedRoster[2].massKg = 5
vehicleId = primaryId
core_vehicles.getVehicleDetails=function(id)
  assert(id==71)
  return {current={config_key='sport'},configs={Configuration='Sport (Manual)'}}
end
core_vehicles.getVehicleLicenseText=function() return 'TEST 71' end
assert(ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=12,peakG=25}))
local partner=current().vehicles[71]
local driver=current().patients[otherKey]
local passenger=current().patients['vehicle:71:frontRight']
local upper=current().patients['vehicle:71:bus_capsule_u01a']
assert(partner.occupancy=='recorded' and partner.occupantCount==3 and partner.model=='testcar')
assert(partner.config=='Sport (Manual)' and partner.plate=='TEST 71' and partner.evidence.deltaV==12)
assert(driver.identity.name=='Test Driver' and driver.age==32 and driver.massKg==79.5 and driver.restraint=='Seatbelt')
assert(passenger.identity.name=='Test Passenger' and passenger.massKg==62 and passenger.seatLabel=='Front passenger')
assert(upper.seatLabel=='Upper deck · Seat 1A' and upper.age==40 and upper.otherVehicle)
driver.fieldCare.bleeding = true
ems.onUpdate(.1,.1);ems.requestState()
assert(current().patients[otherKey].fieldCare.bleeding and not current().patients[passenger.key].fieldCare.bleeding)
assert(current().patients[upper.key].seatLabel==upper.seatLabel and current().patients[passenger.key].identity.name=='Test Passenger')
assert(not ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=16,peakG=34}))
assert(current().patients[otherKey].fieldCare.bleeding and current().vehicles[71].evidence.deltaV==12)

-- An object that reuses the vehicle ID cannot inherit the old profiles. Native occupancy is explicit.
ems.resetForVehicle(vehicleId)
ems.onVehicleDestroyed(71)
gameplay_seatOccupants = {getSeats = function(id)
  assert(id==71)
  return {
    {seatId='FL',isDriver=true,occupied=true,weight=82},
    {seatId='FR',occupied=false},
    {seatId='RL',occupied=true,weight=69},
  }
end}
assert(ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=3,peakG=10}))
assert(current().vehicles[71].occupancy=='native' and current().vehicles[71].occupantCount==2)
assert(not current().patients[otherKey].identity and current().patients[otherKey].massKg==82)
assert(not current().patients['vehicle:71:native_FR'])
local nativePassenger=current().patients['vehicle:71:native_RL']
assert(nativePassenger and nativePassenger.seatLabel=='Rear left' and nativePassenger.massKg==69)
gameplay_seatOccupants=nil
print('PASS other-vehicle configuration, explicit roster and native occupancy, stable patient profiles, and cleanup on vehicle destruction.')

-- Native map contacts must create a crash even if the other vehicle VM never reports.
ems.resetForVehicle(vehicleId)
local playerMap = {vel={x=20,y=0,z=0},objectCollisions={}}
local trafficMap = {vel={x=0,y=0,z=0},objectCollisions={}}
map = {objects={[vehicleId]=playerMap,[71]=trafficMap}}
ems.onUpdate(.1,.1);ems.requestState()
assert(not current().active,'Proximity and motion alone must never start a collision report')
playerMap.objectCollisions[71]=1
trafficMap.vel.x=8
ems.onUpdate(.1,.1)
playerMap.objectCollisions={}
ems.onUpdate(.5,.5);ems.requestState()
assert(current().crash and current().patients[otherKey],'A one-frame native collision must populate the driver')
assert(current().vehicles[71].evidence.method=='engine' and current().vehicles[71].evidence.deltaV==8)
assert(current().vehicles[71].evidence.peakG==nil)
current().patients[otherKey].fieldCare.collar=true
assert(ems.recordVehicleContact({vehicleId=71,otherId=vehicleId,deltaV=10,peakG=13}))
assert(current().vehicles[71].evidence.method=='vehicle' and current().vehicles[71].evidence.peakG==13)
assert(current().patients[otherKey].fieldCare.collar,'Late telemetry preserves treatment')
ems.resetForVehicle(vehicleId)
map.objects[71]=nil
playerMap.objectCollisions[71]=1
ems.onUpdate(.1,.1)
playerMap.objectCollisions={}
ems.onUpdate(.5,.5);ems.requestState()
assert(current().patients[otherKey] and current().vehicles[71].evidence.deltaV==nil,
  'Player-side contact must include the other car even when its speed is unavailable')
map=nil
print('PASS native map contacts cover a missing vehicle recorder and late telemetry preserves care.')

ems.resetForVehicle(vehicleId)
ems.updatePatients({vehicleId = vehicleId, patients = {
  {key = 'bus_1LA', label = 'Row 1 left A', injured = true, maxSeverity = 3, vitals = {pulse = 87}},
  {key = 'bus_8C', label = 'Row 8 center', injured = true, maxSeverity = 3, vitals = {pulse = 104}},
  {key = 'bus_capsule_u01a', label = 'Upper deck · Seat 1A', injured = true, maxSeverity = 2, vitals = {pulse = 91}}
}})
local busPatients = current().patients
assert(busPatients.bus_1LA.label == 'Row 1 left A' and busPatients.bus_8C.label == 'Row 8 center')
assert(busPatients.bus_1LA.vitals.pulse == 87 and busPatients.bus_8C.vitals.pulse == 104)
assert(busPatients.bus_1LA.careSeed ~= busPatients.bus_8C.careSeed)
assert(busPatients.bus_capsule_u01a.label == 'Upper deck · Seat 1A' and busPatients.bus_capsule_u01a.vitals.pulse == 91)
print('PASS bus seats have independent EMS records.')
