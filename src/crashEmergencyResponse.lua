local M = {version = 44, release = '0.5.19', dependencies = {'crashVehicleContacts', 'crashSecondaryPatients',
  'crashEmergencyFleet', 'crashSceneCommand', 'crashTrafficPlan', 'crashPatientCare', 'crashMedicalInterventions'}}
local incident, latest, minimapUpdate
local occupantRosters = {}
local say
local serial, clock, publishAfter = 0, 0, 0
local controlsRequested, controlsLive, gameMenu = false, false, false
local controlsGroup, controlsFilter = 'injuryGameMasterControls', 27
local drivingGroup, drivingFilter = 'injuryGameMasterDriving', 29
local drivingBlocked, drivingVehicleId = false, nil
local neutralizeDriving = 'if input and input.neutralizeControls then input.neutralizeControls() end'
local drivingMaps = {'VehicleCommon', 'VehicleSpecific'}
local drivingActions = {'accelerate', 'brake', 'accelerate_brake', 'clutch', 'steering', 'steer_left', 'steer_right',
  'parkingbrake', 'parkingbrake_temporary', 'parkingbrake_toggle', 'shiftUp', 'shiftDown',
  'toggleShifterMode', 'gearR', 'gearN', 'gear1', 'gear2', 'gear3', 'gear4', 'gear5', 'gear6', 'gear7', 'gear8'}
local cursorRequested, cursorOwned, cursorDirty, restoreHidden = false, false, false, false
local cursorCheckIn = 0

local function releaseMenuCursor(restore)
  if not cursorOwned then return end
  cursorOwned, cursorDirty = false, false
  if restore and restoreHidden then
    local canvas = scenetree.findObject('Canvas')
    if canvas then canvas:setCursorVisible(false) end
  end
  restoreHidden = false
end

function M.setMenuCursor(active)
  cursorRequested = active == true or active == 'true'
  if not cursorRequested then
    releaseMenuCursor(not gameMenu)
  elseif not gameMenu then
    cursorDirty = true
  end
end

function M.onMouseLocked(locked)
  if cursorRequested and locked then cursorDirty = true end
end

function M.onCursorVisibilityChanged(visible)
  if cursorRequested and not visible then cursorDirty = true end
end

local function syncMenuCursor(dtReal)
  if not cursorRequested or gameMenu then return end
  cursorCheckIn = cursorCheckIn - (dtReal or 0)
  if not cursorDirty and cursorCheckIn > 0 then return end
  local canvas = scenetree.findObject('Canvas')
  if not canvas then return end
  cursorCheckIn = .12
  local state = core_vehicleTriggers and core_vehicleTriggers.state
  local visible = canvas.getCursorVisible and canvas:getCursorVisible()
  if not canvas.getCursorVisible and state then visible = state.cursorVisibility end
  if not cursorOwned then
    restoreHidden = visible == false and not (state and state.mouseLocked)
    cursorOwned = true
  end
  if not cursorDirty and visible ~= false then return end
  cursorDirty = false
  require('client/canvas').showCursor()
end

local function syncGameMasterDriving(release)
  -- The scene camera can start before the HUD and stays active behind the pause menu.
  local sceneCamera = incident and incident.scene and core_camera and core_camera.getActiveGlobalCameraName and
    core_camera.getActiveGlobalCameraName(0) == 'injurySceneCamera'
  local blocked = not release and (sceneCamera or (controlsRequested and not gameMenu)) or false
  if blocked ~= drivingBlocked then
    if not blocked and drivingVehicleId then
      -- A pedal release can be consumed by the overlay while driving is masked.
      local vehicle = getPlayerVehicle(0)
      if vehicle and vehicle:getId() == drivingVehicleId then vehicle:queueLuaCommand(neutralizeDriving) end
    end
    local filter = core_input_actionFilter
    if filter then
      if filter.setActionMapPlayerBlocked and filter.clearActionMapPlayerMasks then
        if blocked then
          for _, mapName in ipairs(drivingMaps) do filter.setActionMapPlayerBlocked(drivingGroup, mapName, 0, true) end
        else
          filter.clearActionMapPlayerMasks(drivingGroup)
        end
      elseif blocked then
        filter.setGroup(drivingGroup, drivingActions)
        filter.addAction(drivingFilter, drivingGroup, true)
      else
        filter.clear(drivingFilter)
      end
    end
    drivingBlocked = blocked
  end
  local vehicle = blocked and getPlayerVehicle(0)
  local id = vehicle and vehicle:getId() or nil
  if id ~= drivingVehicleId then
    drivingVehicleId = id
    if vehicle then
      vehicle:queueLuaCommand(neutralizeDriving)
    end
  end
end

local function syncGameMasterControls()
  syncGameMasterDriving()
  local active = controlsRequested and not gameMenu
  if active == controlsLive then return end
  controlsLive = active
  if Input and Input.setForwardRawEvents then Input.setForwardRawEvents(active) end
  local filter = core_input_actionFilter
  if filter and active then
    filter.setGroup(controlsGroup, filter.createActionTemplate(
      {'gameCam', 'freeCam', 'radialMenuActivate', 'radialMenu', 'vehicleTriggers', 'vehicleSwitching',
        'missionPopup', 'resetPhysics', 'nodegrabber', 'bigMap'},
      nil, {'moveleft', 'moveright', 'moveforward', 'movebackward',
        'menu_item_select', 'menu_item_back', 'menu_item_up', 'menu_item_down', 'menu_item_left', 'menu_item_right',
        'menu_tab_left', 'menu_tab_right', 'cui_action_2', 'cui_action_3', 'cui_action_4', 'cui_context', 'cui_subtab_l', 'cui_subtab_r'}))
    filter.addAction(controlsFilter, controlsGroup, true)
  elseif filter then
    filter.clear(controlsFilter)
  end
end

function M.setGameMasterControls(active)
  controlsRequested = active == 'true' or active == true
  syncGameMasterControls()
  if controlsRequested and gameMenu then guihooks.trigger('CrashSceneGameMenu', true) end
end

function M.onUiChangedState(route)
  local blocked = route ~= 'play'
  if gameMenu == blocked then return end
  gameMenu = blocked
  if gameMenu then releaseMenuCursor(false)
  elseif cursorRequested then cursorDirty = true end
  syncGameMasterControls()
  if controlsRequested then guihooks.trigger('CrashSceneGameMenu', gameMenu) end
end
local settings = {racingMode = false, autoGameMaster = true, delay = 0, minSeverity = 2, autoClearTraffic = true}
local units = {
  {key = 'police', role = 'police', label = 'Police 1', plate = 'POLICE 1', primary = true},
  {key = 'police2', role = 'police', label = 'Police 2', plate = 'POLICE 2', travel = 6},
  {key = 'police3', role = 'police', label = 'Police 3', plate = 'POLICE 3', travel = 12, vehicle = 'citySuv'},
  {key = 'ems', role = 'ems', label = 'Medic 1', plate = 'MEDIC 1', primary = true},
  {key = 'ems2', role = 'ems', label = 'Medic 2', plate = 'MEDIC 2', travel = 8, vehicle = 'ambulanceTruck'},
  {key = 'ems3', role = 'ems', label = 'Medic 4', plate = 'MEDIC 4', travel = 14, vehicle = 'ambulanceTruck'},
  {key = 'engine', role = 'engine', label = 'Engine 1', plate = 'ENGINE 1', primary = true},
  {key = 'ladder', role = 'ladder', label = 'Ladder 1', plate = 'LADDER 1', primary = true},
  {key = 'engine2', role = 'engine', label = 'Engine 2', plate = 'ENGINE 2', travel = 12},
  {key = 'rescue', role = 'engine', label = 'Rescue 1', plate = 'RESCUE 1', travel = 18},
  {key = 'countyEms', role = 'ems', label = 'County Medic 3', plate = 'CNTY M3', department = 'County EMS', travel = 45},
  {key = 'countyEms2', role = 'ems', label = 'County Medic 5', plate = 'CNTY M5', department = 'County EMS', travel = 55, vehicle = 'ambulanceTruck'},
  {key = 'countyPolice', role = 'police', label = 'Sheriff 1', plate = 'SHERIFF 1', department = 'County Sheriff', travel = 55},
  {key = 'countyPolice2', role = 'police', label = 'Sheriff 2', plate = 'SHERIFF 2', department = 'County Sheriff', travel = 65, vehicle = 'countySuv'},
  {key = 'countyEngine', role = 'engine', label = 'County Engine 2', plate = 'CNTY E2', department = 'County Fire', travel = 70},
  {key = 'countyLadder', role = 'ladder', label = 'County Ladder 2', plate = 'CNTY L2', department = 'County Fire', travel = 80},
  {key = 'statePolice', role = 'police', label = 'State Patrol 1', plate = 'STATE 1', department = 'State Patrol', travel = 65},
  {key = 'statePolice2', role = 'police', label = 'State Patrol 2', plate = 'STATE 2', department = 'State Patrol', travel = 75, vehicle = 'citySuv'},
  {key = 'tow', role = 'tow', label = 'Tow 1', recovery = true},
  {key = 'coroner', role = 'coroner', label = 'Coroner 1', afterDeath = true}
}
local unitOrder, unitLabels = {}, {}
for order, unit in ipairs(units) do
  unitOrder[unit.key], unitLabels[unit.key] = order, unit.label
end
local actions = {
  tourniquet = {time = 10, label = 'Tourniquet', steps = {
    {at = 0, label = 'Inspect', text = 'Reviewing the patient and checking the treatment site.'},
    {at = 2, label = 'Intervention', text = 'Choose the equipment and establish care.'},
    {at = 8, label = 'Recheck', text = 'Rechecking fit, circulation and patient response.'}
  }},
  collar = {time = 10, label = 'Cervical collar', steps = {
    {at = 0, label = 'Inspect', text = 'Reviewing the patient and checking the treatment site.'},
    {at = 2, label = 'Intervention', text = 'Choose the equipment and establish care.'},
    {at = 8, label = 'Recheck', text = 'Rechecking fit, circulation and patient response.'}
  }},
  iv = {time = 18, label = 'IV access', steps = {
    {at = 0, label = 'Inspect', text = 'Reviewing the patient and checking the treatment site.'},
    {at = 2, label = 'Intervention', text = 'Choose the equipment and establish care.'},
    {at = 8, label = 'Recheck', text = 'Rechecking fit, circulation and patient response.'}
  }},
  recheck = {time = 10, label = 'Intervention reassessment', steps = {
    {at = 0, label = 'Inspect', text = 'Reviewing the patient and checking the treatment site.'},
    {at = 2, label = 'Intervention', text = 'Choose the equipment and establish care.'},
    {at = 8, label = 'Recheck', text = 'Rechecking fit, circulation and patient response.'}
  }},
  assess = {time = 5, label = 'Assessment', steps = {
    {at = 0, label = 'Responsiveness', text = 'Checking whether the occupant responds to voice.'},
    {at = 2, label = 'Breathing and pulse', text = 'Checking breathing effort and whether a pulse is present.'},
    {at = 4, label = 'Findings', text = 'Recording the immediate findings and updating the triage status.'}
  }},
  cpr = {time = 18, label = 'CPR', steps = {
    {at = 0, label = 'Confirm arrest', text = 'Confirming the absence of a pulse.'},
    {at = 1, label = 'Compressions', text = 'Maintain a steady rhythm while the medic monitors circulation.'},
    {at = 15, label = 'Pulse recheck', text = 'Checking for a return of spontaneous circulation.'}
  }},
  bleeding = {time = 20, label = 'External bleeding control', clip = 'treated', steps = {
    {at = 0, label = 'Locate wound', text = 'Locating the injury responsible for external blood loss.'},
    {at = 5, label = 'Control bleeding', text = 'Applying bleeding control to the injured area.'},
    {at = 15, label = 'Recheck wound', text = 'Checking the treated area for continued external bleeding.'}
  }},
  breathing = {time = 10, label = 'Breathing support', steps = {
    {at = 0, label = 'Check breathing', text = 'Reviewing the breathing difficulty found during assessment.'},
    {at = 3, label = 'Set up support', text = 'Setting up respiratory support for the occupant.'},
    {at = 7, label = 'Recheck breathing', text = 'Checking respiratory effort and updating the care record.'}
  }},
  limb = {time = 15, label = 'Limb stabilization', steps = {
    {at = 0, label = 'Check injury', text = 'Examining the injured limb and checking for pain or deformity.'},
    {at = 4, label = 'Stabilize limb', text = 'Fitting a support to limit movement of the injured limb.'},
    {at = 11, label = 'Recheck support', text = 'Checking the fit and recording the stabilization.'}
  }},
  transport = {time = 25, label = 'Transport handoff', steps = {
    {at = 0, label = 'Request transport', text = 'Calling for transport and relaying the occupant’s triage priority.'},
    {at = 7, label = 'Relay findings', text = 'Passing the crash findings and care given to the receiving team.'},
    {at = 18, label = 'Confirm handoff', text = 'Waiting for the receiving team to acknowledge the handoff.'}
  }},
  confirm = {time = 5, label = 'Death documentation', steps = {
    {at = 0, label = 'Review findings', text = 'Reviewing the assessment and the recorded absence of signs of life.'},
    {at = 2, label = 'Record outcome', text = 'Recording the occupant’s outcome and when it occurred.'},
    {at = 4, label = 'Notify dispatch', text = 'Passing the documented outcome to dispatch.'}
  }}
}
local seatLabels = {driver = 'Driver', frontRight = 'Front passenger', rearLeft = 'Rear left', rearRight = 'Rear right'}

local function object(value)
  if type(value) == 'table' then return value end
  if type(value) ~= 'string' then return {} end
  local ok, data = pcall(jsonDecode, value)
  return ok and type(data) == 'table' and data or {}
end

local function playerId()
  local vehicle = getPlayerVehicle(0)
  return vehicle and vehicle:getId()
end

local function inReplay()
  return core_replay and core_replay.getState and core_replay.getState() == 'playback'
end

local function cabinSeatKey(key)
  return key:match('^bus_%d+[LRC][A-Z]?$') or key:match('^bus_capsule_[lu]%d+%l+$')
end

local function labelText(value, limit)
  if type(value) ~= 'string' or #value > limit then return nil end
  local text = value:gsub('%c', ' '):match('^%s*(.-)%s*$')
  return text ~= '' and text or nil
end

local function profileNumber(value, minimum, maximum)
  local number = tonumber(value)
  return number and number >= minimum and number <= maximum and number or nil
end

function M.recordOccupantRoster(value)
  if inReplay() then return false end
  local data = object(value)
  local id = tonumber(data.vehicleId)
  if not id or id ~= playerId() or type(data.occupants) ~= 'table' then return false end
  local occupants, seen = {}, {}
  for _, seat in ipairs(data.occupants) do
    local key = type(seat) == 'table' and labelText(seat.key, 48)
    local label = key and (seatLabels[key] or cabinSeatKey(key) and labelText(seat.label, 64))
    if label and not seen[key] then
      local identity
      if type(seat.identity) == 'table' then
        local name = labelText(seat.identity.name, 96)
        if name then
          identity = {name = name, id = labelText(seat.identity.id, 48),
            birthDate = labelText(seat.identity.birthDate, 32), age = profileNumber(seat.identity.age, 1, 100)}
        end
      end
      occupants[#occupants + 1] = {key = key, label = label, age = profileNumber(seat.age, 1, 100),
        massKg = profileNumber(seat.massKg, 2, 300), restraint = labelText(seat.restraint, 48), identity = identity}
      seen[key] = true
    end
  end
  if not seen.driver then return false end
  occupantRosters[id] = occupants
  return true
end

local function firstOnScene(role, otherRole)
  if not incident then return end
  local first, time
  for _, spec in ipairs(units) do
    local unit = incident.units[spec.key]
    if (spec.role == role or spec.role == otherRole) and unit and unit.status == 'on_scene' and
        (not first or (unit.arrivedAt or 0) < time) then
      first, time = spec.key, unit.arrivedAt or 0
    end
  end
  return first
end

local function onScene()
  return firstOnScene('ems') ~= nil
end

local function clearCareTask(task)
  if task.automated then incident.aiTasks[task.provider] = nil
  else incident.task = nil end
end

local function interruptCare(task, patient, reason)
  extensions.crashPatientCare.append(patient, clock - incident.startedAt, task.label .. ' interrupted',
    reason, task.before, patient.vitals, task.medicName)
  clearCareTask(task)
end

local function vehicleDisposition()
  local driver = incident.patients.driver
  if driver and driver.dead then return 'impound' end
  return incident.totalLoss and 'tow' or 'reset'
end

local function queueVehicleRecovery()
  if not incident.dispatched then return end
  local outcome = vehicleDisposition()
  if outcome == 'reset' then return end
  local tow = incident.units.tow
  if not tow then
    tow = {label = 'Tow 1', role = 'tow', order = unitOrder.tow, status = 'responding', message = 'Finding staging space'}
    incident.units.tow = tow
  end
  if tow.disposition ~= outcome then
    tow.disposition = outcome
    say('Dispatch', outcome == 'impound' and 'Vehicle hold requested. Flatbed assigned for impound.' or
      'Flatbed requested. The insurer marked the vehicle a total loss.')
  end
end

local function sceneClosureBlock()
  if incident.task or next(incident.aiTasks) then return 'Wait for the medics to finish patient care.' end
  if incident.coronerTask then return 'Wait for Coroner 1 to finish the current task.' end
  if incident.scene and incident.scene.task then return 'Wait for the rescue crew to finish the current task.' end
  for _, patient in pairs(incident.patients) do
    if patient.dead and not patient.completed.confirm then return 'Document each death before closing the scene.' end
    if patient.dead and patient.coroner.state ~= 'received' then return 'Complete the coroner transfer for each deceased patient.' end
  end
  if vehicleDisposition() ~= 'reset' and (not incident.units.tow or incident.units.tow.status ~= 'on_scene') then
    return 'Wait for the flatbed to stage before concluding the scene.'
  end
end

local function emit()
  local medicKey = incident and incident.units.ems and incident.units.ems.status == 'on_scene' and 'ems' or nil
  local state = {active = incident ~= nil, settings = settings, clock = clock, atScene = medicKey ~= nil, unitRoster = units,
    medicKey = medicKey, policeKey = firstOnScene('police')}
  if incident then
    state.incidentId = incident.id
    state.recordKey = incident.recordKey
    state.vehicleId = incident.vehicleId
    state.location = incident.location
    state.crash = incident.crash == true
    state.dispatched = incident.dispatched == true
    state.elapsed = clock - incident.startedAt
    state.units = incident.units
    state.patients = incident.patients
    state.vehicles = incident.vehicles
    state.log = incident.log
    state.task = incident.task
    state.aiTasks = incident.aiTasks
    state.fieldKit = incident.fieldKit or extensions.crashMedicalInterventions.newFieldKit()
    state.vehicleDisposition = vehicleDisposition()
    state.totalLoss = incident.totalLoss == true
    state.coronerTask = incident.coronerTask
    state.closureBlock = sceneClosureBlock()
    state.arrivedAt = medicKey and incident.units[medicKey].arrivedAt
    state.trafficCleared = incident.fleet.trafficCleared
    state.clearingTraffic = (incident.fleet.sweepUntil or 0) > clock
    if incident.scene then
      state.scene = extensions.crashSceneCommand.snapshot(incident.scene, incident)
      if incident.trafficPlan then
        local lanes = extensions.crashTrafficPlan.snapshot(incident.trafficPlan)
        state.scene.laneControl = lanes
        state.scene.waiting = (state.scene.waiting or 0) + lanes.held
        state.scene.slowed = (state.scene.slowed or 0) + lanes.stopping
      end
    end
  end
  guihooks.trigger('CrashEmergencyResponse', state)
  if incident and #incident.radio > 0 then
    local radio = incident.radio
    incident.radio = {}
    for _, transmission in ipairs(radio) do guihooks.trigger('CrashEmergencyRadio', transmission) end
  end
  publishAfter = clock + .25
end

say = function(speaker, message, clip, voice, task, wave)
  local log = incident.log
  incident.eventId = incident.eventId + 1
  log[#log + 1] = {id = incident.eventId, time = clock - incident.startedAt, speaker = speaker, text = message}
  if #log > 48 then table.remove(log, 1) end
  if clip or voice then
    incident.radio[#incident.radio + 1] = {incidentId = incident.id, clip = clip, speaker = speaker, text = message,
      voice = voice or ('scene_' .. clip), task = task and {token = task.token, step = task.step}, wave = wave}
  end
end

function M.setReportOpen(active)
  local minimap = extensions.ui_apps_minimap_minimap
  if not minimap then return end
  if active and minimap.onUpdate and not minimapUpdate then
    minimapUpdate, minimap.onUpdate = minimap.onUpdate, nil
    extensions.hookUpdate('onUpdate')
  elseif not active and minimapUpdate then
    minimap.onUpdate, minimapUpdate = minimapUpdate, nil
    extensions.hookUpdate('onUpdate')
  end
end

function M.setTreatmentMapHidden(value)
  local minimap = extensions.ui_apps_minimap_minimap
  if not minimap or not minimap.setOcclusionTransform or not minimap.resetOcclusionTransform then return end
  if value == true or value == 'true' then
    minimap.setOcclusionTransform('injuryProTreatment', 0, 0, 1, 1)
  else
    minimap.resetOcclusionTransform('injuryProTreatment')
  end
end

local function clear()
  if incident then
    if incident.trafficPlan then extensions.crashTrafficPlan.release(incident.trafficPlan) end
    if incident.scene then extensions.crashSceneCommand.finish(incident.scene) end
    extensions.crashEmergencyFleet.finish(incident.fleet)
  end
  incident, latest = nil, nil
  syncGameMasterDriving()
end

function M.setSettings(value)
  local data = object(value)
  if type(data.racingMode) == 'boolean' then settings.racingMode = data.racingMode end
  if type(data.autoGameMaster) == 'boolean' then settings.autoGameMaster = data.autoGameMaster end
  if type(data.autoClearTraffic) == 'boolean' then settings.autoClearTraffic = data.autoClearTraffic end
  if tonumber(data.delay) then settings.delay = math.max(0, math.min(120, tonumber(data.delay))) end
  if tonumber(data.minSeverity) then settings.minSeverity = math.max(2, math.min(3, tonumber(data.minSeverity))) end
  if settings.racingMode then clear() end
  emit()
end

local function locationOf(vehicle)
  if not gameplay_city or not gameplay_city.getHighestPrioZone then return 'Crash scene' end
  local zone = gameplay_city.getHighestPrioZone(vehicle:getPosition())
  return zone and zone.name and (_tr and _tr(zone.name) or zone.name) or 'Crash scene'
end

local function updateRecords(seats, source)
  for _, data in ipairs(seats) do
    local seatKey=type(data.key) == 'string' and data.key or ''
    local key=source and ('vehicle:'..source.id..':'..seatKey) or seatKey
    local seatLabel = source and data.seatLabel or seatLabels[seatKey]
    local seatSeed = #seatKey * 701
    if not source and cabinSeatKey(seatKey) and type(data.label) == 'string' then
      seatLabel = data.label:sub(1, 64)
    end
    if source or cabinSeatKey(seatKey) then
      for index = 1, #seatKey do seatSeed = (seatSeed * 31 + seatKey:byte(index)) % 32749 end
    end
    if seatLabel then
      local label = source and (seatLabel .. ' · ' .. source.label) or seatLabel
      local record = incident.patients[key] or {key = key, label = label, state = 'awaiting_ems',
        careSeed = incident.id * 7919 + seatSeed + (source and source.id % 32749 or 0),
        completed = {}, fieldCare = {}, chart = {entries = {}, nextEntry = 0}}
      incident.patients[key] = record
      record.seatKey=seatKey;record.seatLabel=seatLabel;record.vehicleId=source and source.id or incident.vehicleId
      record.vehicleLabel=source and source.label or 'Your vehicle';record.otherVehicle=source~=nil
      record.evidence=source and source.evidence or nil
      record.neckRisk = data.neckRisk == true
      record.age = tonumber(data.age)
      record.massKg = tonumber(data.massKg)
      if source then
        record.restraint = data.restraint
        record.identity = data.identity
      end
      if record.fieldCare.medicalDeath then data.dead=true;data.deathCause=record.fieldCare.medicalCause end
      record.injured = data.injured == true
      record.unconscious = data.unconscious == true
      record.distress = data.distress == true
      record.failingBreathing = data.failingBreathing == true
      record.internal = data.internal == true
      record.external = data.external == true
      record.limb = data.limb == true
      record.bleedingTarget = type(data.bleedingTarget) == 'string' and data.bleedingTarget or nil
      record.bleedingLimb = data.bleedingLimb == true
      record.limbTarget = type(data.limbTarget) == 'string' and data.limbTarget or nil
      record.bleeding = tonumber(data.bleeding) or 0
      record.critical = data.critical == true
      record.summary = data.summary
      if record.state ~= 'handed_off' then
        record.vitals = extensions.crashPatientCare.readings(data.vitals)
        record.findings = type(data.findings) == 'table' and data.findings or {}
        record.bloodShare = tonumber(data.bloodShare)
        local arrest = data.arrest == true and not data.dead and clock >= (record.resumeGraceUntil or 0)
        if arrest and not record.arrest then
          record.arrestAt = clock - incident.startedAt
          say('Scene', label .. ' is in cardiac arrest. No pulse detected.')
        end
        record.arrest = arrest
      end
      record.cause = data.deathCause
      if data.dead and not record.deadAt and record.state ~= 'handed_off' then
        record.deadAt = clock
        record.doa = not onScene()
        record.state = record.doa and 'doa' or 'died_after_arrival'
        record.coroner = {state = 'awaiting_documentation'}
        local reason = 'The patient deteriorated while care was in progress.'
        if incident.task and incident.task.key == record.key then interruptCare(incident.task, record, reason) end
        for _, task in pairs(incident.aiTasks) do
          if task.key == record.key then interruptCare(task, record, reason) end
        end
      end
      if record.deadAt and incident.dispatched and not record.deathReported then
        record.deathReported = true
        say('Dispatch', label .. (record.doa and ' was deceased before the medics arrived.' or ' has deteriorated. No signs of life remain.'),
          record.doa and 'doa' or 'deceased')
      end
      record.dead = record.deadAt ~= nil
      record.priority = record.dead and 'Deceased' or (record.arrest or record.critical or record.unconscious or record.distress) and 'Immediate'
        or (record.injured or record.bleeding > 0) and 'Delayed' or 'Minor'
    end
  end
end

local function eligible(vehicle)
  return vehicle and not settings.racingMode and not inReplay() and extensions.crashEmergencyFleet and
    not (career_career and career_career.isActive())
end

function M.onRegisterQuickAccessMenus()
  if not core_quickAccess then return end
  core_quickAccess.addEntry({level = '/root/sandbox/quick/', uniqueID = 'injuryProDispatchCenter',
    generator = function(entries)
      if rawget(extensions, 'crashEmergencyResponse') ~= M or not eligible(getPlayerVehicle(0)) then return end
      entries[#entries + 1] = {title = 'Dispatch Center', icon = 'medical', uniqueID = 'injuryProOpenDispatch',
        onSelect = function()
          guihooks.trigger('CrashSceneOpenDispatch')
          return {'hide'}
        end}
    end})
end

local function beginIncident(vehicle, crash)
  local id = vehicle:getId()
  serial = serial + 1
  local repair = extensions.beamngInjuryRepair
  local captureKey = repair and (crash and repair.reserveCrashRecordKey or repair.getCrashRecordKey)
  captureKey = captureKey and captureKey(id)
  incident = {id = serial, recordKey = captureKey or ('%d-%d-%d'):format(os.time(), id, serial), vehicleId = id,
    location = locationOf(vehicle), startedAt = clock, crash = crash == true,
    vehicles = {[id]={id=id,label='Your vehicle',primary=true}}, units = {}, patients = {}, aiTasks = {}, log = {}, radio = {}, eventId = 0, dispatchWave = 0, radioArrivals = {},
    fleet = extensions.crashEmergencyFleet.begin(vehicle, serial)}
  if extensions.crashSceneCommand then incident.scene = extensions.crashSceneCommand.begin(vehicle, serial) end
  for _, unit in ipairs(units) do
    if not unit.recovery then
      incident.units[unit.key] = {label = unit.label, role = unit.role, plate = unit.plate, order = unitOrder[unit.key], vehicle = unit.vehicle,
        department = unit.department, status = unit.afterDeath and 'locked' or 'available',
        message = unit.afterDeath and 'Requires documented death' or 'Available'}
    end
  end
  local seats = latest and latest.vehicleId == id and latest.patients or {}
  updateRecords(seats)
end

function M.noticeImpact(id)
  local vehicle = getPlayerVehicle(0)
  if not eligible(vehicle) or id ~= vehicle:getId() then return end
  if incident then
    if incident.vehicleId ~= id or incident.crash then return end
    incident.crash = true
    local repair = extensions.beamngInjuryRepair
    local key = repair and repair.reserveCrashRecordKey and repair.reserveCrashRecordKey(id)
    incident.recordKey = key or incident.recordKey
  else beginIncident(vehicle, true) end
  say('Incident', 'Collision recorded. Assess the scene and send the required crews from Dispatch Center.')
  local repair = extensions.beamngInjuryRepair
  if settings.autoGameMaster and incident.scene and repair and repair.isThirdPersonView and repair.isThirdPersonView() then
    extensions.crashSceneCommand.openOverhead(incident.scene, vehicle)
    syncGameMasterDriving()
  end
  emit()
end

local function otherVehicleOccupants(id)
  if occupantRosters[id] then return occupantRosters[id], 'recorded' end
  local occupants = {{key = 'driver', label = seatLabels.driver}}
  local seatSystem = gameplay_seatOccupants
  if not seatSystem or not seatSystem.getSeats then return occupants, 'driver_only' end
  local ok, seats = pcall(seatSystem.getSeats, id)
  if not ok or type(seats) ~= 'table' then return occupants, 'driver_only' end
  local labels = {FL = 'Front passenger', FR = 'Front passenger', RL = 'Rear left', RR = 'Rear right',
    R1L = 'Rear left', R1R = 'Rear right'}
  local found = {}
  for _, seat in ipairs(seats) do
    local key = labelText(seat.seatId, 32)
    if key and key:match('^[%w_-]+$') and seat.occupied == true and not found[key] then
      local mass = profileNumber(seat.weight, 2, 300)
      if seat.isDriver then
        occupants[1].massKg = mass
      else
        occupants[#occupants + 1] = {key = 'native_' .. key,
          label = labels[key] or labelText(seat.displayName, 64) or ('Seat ' .. key), massKg = mass}
      end
      found[key] = true
    end
  end
  return occupants, #occupants > 1 and 'native' or 'driver_only'
end

local function otherVehicleSource(vehicle, id, model, metadata, evidence)
  local details
  if core_vehicles and core_vehicles.getVehicleDetails then
    local ok, result = pcall(core_vehicles.getVehicleDetails, id)
    if ok and type(result) == 'table' then details = result end
  end
  local config = details and details.configs or {}
  local current = details and details.current or {}
  local modelName = metadata and labelText(metadata.Name, 96)
  local brand = metadata and labelText(metadata.Brand, 64)
  local plate
  if core_vehicles and core_vehicles.getVehicleLicenseText then
    local ok, result = pcall(core_vehicles.getVehicleLicenseText, vehicle)
    if ok then plate = labelText(result, 32) end
  end
  local label = modelName and brand and (brand .. ' ' .. modelName) or modelName or model or ('Vehicle ' .. id)
  return {id = id, label = label, model = model, plate = plate,
    config = labelText(config.Configuration, 160) or labelText(current.config_key, 160),
    evidence = evidence}
end

local function addVehicleContact(id, pid, evidence)
  local vehicle=getObjectByID and getObjectByID(id)
  if not vehicle or vehicle:getClassName()~='BeamNGVehicle' then return false end
  local model=vehicle:getJBeamFilename()
  local modelInfo=core_vehicles and core_vehicles.getModel and core_vehicles.getModel(model)
  local metadata=modelInfo and modelInfo.model
  local kind=metadata and metadata.Type
  if kind=='Prop' or kind=='Trailer' or model=='unicycle' or (model and model:match('^pdtd_')) then return false end
  if incident then for _,responder in pairs(incident.fleet.vehicles or {}) do if responder.id==id then return false end end end
  if not incident or not incident.crash then M.noticeImpact(pid) end
  if not incident or incident.vehicleId~=pid then return false end
  local existing = incident.vehicles[id]
  if existing then
    if existing.evidence and existing.evidence.method == 'engine' and evidence.method == 'vehicle' then
      existing.evidence = evidence
      for _, patient in pairs(incident.patients) do
        if patient.otherVehicle and patient.vehicleId == id then patient.evidence = evidence end
      end
      emit()
      return true
    end
    return false
  end
  local count=0;for _ in pairs(incident.vehicles) do count=count+1 end
  if count>=8 then return false end
  local occupants, occupancy = otherVehicleOccupants(id)
  local source = otherVehicleSource(vehicle, id, model, metadata, evidence)
  source.occupancy, source.occupantCount = occupancy, #occupants
  incident.vehicles[id]=source
  incident.fleet.protectedVehicles=incident.fleet.protectedVehicles or {};incident.fleet.protectedVehicles[id]=true
  vehicle:queueLuaCommand('ai.setMode("disabled"); input.event("parkingbrake",1,"FILTER_AI")')
  local patients = {}
  for _, seat in ipairs(occupants) do
    patients[#patients + 1] = extensions.crashSecondaryPatients.create(source.evidence, seat)
  end
  updateRecords(patients, source)
  say('Scene', 'Another involved vehicle: ' .. source.label .. '. Its occupant records are available in the vehicle selector.')
  emit();return true
end

function M.recordVehicleContact(value)
  if not eligible(getPlayerVehicle(0)) then return false end
  local data = object(value)
  local id, other, pid = tonumber(data.vehicleId), tonumber(data.otherId), playerId()
  if not id or not other or id == pid or other ~= pid then return false end
  local deltaV, peakG = tonumber(data.deltaV), tonumber(data.peakG)
  if not deltaV or deltaV ~= deltaV or deltaV < 0 or deltaV > 100
    or not peakG or peakG ~= peakG or peakG < 0 or peakG > 200 then return false end
  return addVehicleContact(id, pid, {deltaV = deltaV, peakG = peakG, method = 'vehicle'})
end

local function recordEngineContact(id, deltaV)
  addVehicleContact(id, playerId(), {deltaV = deltaV, method = 'engine'})
end

function M.onVehicleSpawned(id)
  occupantRosters[id] = nil
  extensions.crashVehicleContacts.forget(id)
end
function M.onVehicleDestroyed(id)
  occupantRosters[id] = nil
  extensions.crashVehicleContacts.forget(id)
end
function M.onExtensionLoaded()
  M.onRegisterQuickAccessMenus()
end

function M.dispatch(value)
  local data = object(value)
  local vehicle = getPlayerVehicle(0)
  if not eligible(vehicle) or data.incidentId and (not incident or data.incidentId ~= incident.id) then return end
  if incident and incident.vehicleId ~= vehicle:getId() then return end
  local selected = {}
  if type(data.units) == 'table' then
    for _, key in ipairs(data.units) do selected[key] = true end
  else
    for _, spec in ipairs(units) do if spec.primary then selected[spec.key] = true end end
  end
  if not incident then beginIncident(vehicle, false) end
  local sent, coronerSent = {}, false
  local wave, lead = incident.dispatchWave + 1
  for _, spec in ipairs(units) do
    local unit = incident.units[spec.key]
    if selected[spec.key] and unit and not spec.recovery and unit.status == 'available' then
      unit.status, unit.message, unit.dispatchAt = 'dispatching', 'Alerted', clock + settings.delay
      unit.arrivalDue = unit.dispatchAt + (spec.travel or 0)
      if spec.afterDeath then
        coronerSent = true
      else
        sent[#sent + 1] = spec.label
        unit.wave = wave
        if not lead or unit.arrivalDue < lead.arrivalDue or
            unit.arrivalDue == lead.arrivalDue and unit.role == 'ems' then lead = unit end
      end
    end
  end
  if #sent == 0 and not coronerSent then emit(); return end
  incident.dispatched = true
  local hasInjury = incident.crash
  for _, patient in pairs(incident.patients) do
    if patient.injured or patient.dead then hasInjury = true; break end
  end
  local location = incident.location ~= 'Crash scene' and (' near ' .. incident.location) or ''
  local call = hasInjury and 'respond to a vehicle collision' or 'respond to a request for medical assistance'
  if #sent > 0 then
    incident.dispatchWave = wave
    lead.radioTurnout = true
    local voice = hasInjury and 'dispatch' or 'dispatch_assistance'
    local clip = voice
    if #sent == 1 and lead.role == 'ems' then
      clip = hasInjury and 'dispatch_ems_collision' or 'dispatch_ems_assistance'
    end
    say('Dispatch', table.concat(sent, ', ') .. ', ' .. call .. location .. '.',
      clip, 'scene_' .. voice)
  end
  if coronerSent then say('Dispatch', 'Coroner 1 assigned. Coordinate the case transfer with the medics.') end
  if latest and latest.vehicleId == incident.vehicleId then updateRecords(latest.patients) end
  queueVehicleRecovery()
  emit()
  return true
end

function M.updatePatients(value)
  if settings.racingMode or inReplay() then return end
  local data = object(value)
  if not data.vehicleId or data.vehicleId ~= playerId() or type(data.patients) ~= 'table' then return end
  if type(data.occupants) == 'table' then M.recordOccupantRoster(data) end
  if incident and incident.vehicleId ~= data.vehicleId then clear() end
  latest = data
  if incident then
    updateRecords(data.patients)
    queueVehicleRecovery()
    if incident.crash then return end
  end
  for _, seat in ipairs(data.patients) do
    if seat.dead or seat.unconscious or (tonumber(seat.maxSeverity) or 0) >= settings.minSeverity or
        (tonumber(seat.bleeding) or 0) >= 100 then M.noticeImpact(data.vehicleId); return end
  end
end

local function beginCare(patient, id, provider, interactive, automated)
  local action = actions[id]
  local target = id == 'limb' and patient.limbTarget or id == 'bleeding' and patient.bleedingTarget or nil
  local task = {id = id, key = patient.key, provider = provider, medicName = unitLabels[provider], automated = automated,
    token = incident.eventId + 1, label = action.label, startedAt = clock, endsAt = clock + action.time,
    steps = action.steps, step = 1, target = target, before = patient.vitals,
    prompt = interactive and extensions.crashPatientCare.prompt(id, patient) or nil}
  if id == 'cpr' then
    task.cpr = {count = 0, onBeat = 0, feedback = 'Waiting for compressions',
      nextCompression = automated and clock + 1 or nil, ventilationAt = automated and clock + 3 or nil}
  end
  if automated then incident.aiTasks[provider] = task else incident.task = task end
  if id == 'assess' then
    say(task.medicName, patient.label .. ', can you hear me? Checking responsiveness and breathing.', nil,
      not automated and 'scene_assess_started' or nil, task)
    if not patient.dead and not task.prompt then
      say(patient.label, patient.unconscious and 'No response to voice.' or 'I can hear you. What happened?', nil,
        not automated and not patient.unconscious and 'scene_patient_reply' or nil, task)
    end
  else
    say(task.medicName, action.label .. ' started for ' .. patient.label .. '.', not automated and id == 'bleeding' and 'treating' or nil,
      not automated and 'scene_' .. id .. '_started' or nil, task)
  end
end

function M.startFieldTreatment(value)
 local data=object(value)
 if inReplay() or not onScene() or data.incidentId~=incident.id or playerId()~=incident.vehicleId then return 'Wait for Medic 1 at this scene.' end
 if incident.task then return 'Finish or stop the current hands-on treatment first.' end
 if not incident.units.ems or incident.units.ems.status~='on_scene' then return 'Medic 1 has not arrived.' end
 local p=incident.patients[data.key]
 if not p or p.completed.confirm then return 'This patient is unavailable.' end
 for _,job in pairs(incident.aiTasks) do if job.key==p.key then return job.medicName..' has this patient.' end end
 incident.fieldKit=incident.fieldKit or extensions.crashMedicalInterventions.newFieldKit()
 incident.fieldToken=(incident.fieldToken or 100000)+1
 local task,err=extensions.crashMedicalInterventions.fieldBegin(p,data,incident.fieldKit,clock,incident.fieldToken)
 if not task then return err end
 task.incidentStartedAt=incident.startedAt
 incident.task=task
 local bodySite=data.site:gsub('(%l)(%u)','%1 %2'):lower()
 say('Medic 1',task.label..' for the '..p.label:lower()..', '..bodySite..'.',data.tool=='dressing' and 'treating' or nil,data.tool=='exam' and not p.exam and 'scene_assess_started' or nil,task)
 emit();return true
end
function M.fieldTransport(value)
 local data=object(value)
 if data.destination~='trauma' and data.destination~='emergency' then return 'Choose a receiving facility.' end
 local result=M.startAction({incidentId=data.incidentId,key=data.key,action='transport',interactive=false})
 if result~=true then return result end
 local p=incident.patients[data.key];local task=incident.task
 task.choice={id=data.destination,label=data.destination=='trauma' and 'Trauma center' or 'Local emergency department'}
 task.destination=task.choice.label;task.transport=true
 local delay=data.destination=='trauma' and 32 or (p.internal or p.priority=='Immediate') and 50 or 18
 task.endsAt=clock+delay
 say('Dispatch','Transport to '..task.destination..'. Scenario transfer time '..delay..' seconds; patient monitoring continues.')
 emit();return true
end

function M.fieldContact(value)
 local data=object(value);local task=incident and incident.task
 if inReplay() or not task or not task.field or data.incidentId~=incident.id or data.token~=task.token or playerId()~=incident.vehicleId then return false end
 return extensions.crashMedicalInterventions.fieldContact(task,data,clock)
end

function M.startAction(value)
  local data = object(value)
  if inReplay() or not onScene() or data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then
    return 'Wait for a medic to arrive.'
  end
  if incident.task then return incident.task.medicName .. ' is already working with a patient.' end
  local action, patient = actions[data.action], incident.patients[data.key]
  if not action or not patient or patient.state == 'handed_off' or patient.completed.confirm then return 'This patient is unavailable.' end
  for _, job in pairs(incident.aiTasks) do
    if job.key == patient.key then return job.medicName .. ' is already treating this patient.' end
  end
  local id = data.action
  if id ~= 'assess' and not patient.assessed then return 'Complete the patient assessment first.' end
  if patient.dead and id ~= 'assess' and id ~= 'confirm' then return 'This patient has no signs of life.' end
  if id == 'cpr' and not patient.arrest then return 'CPR requires a patient in cardiac arrest.' end
  if id == 'confirm' and not patient.dead then return 'The patient still has signs of life.' end
  if id == 'bleeding' and not patient.external then return 'There is no controllable external bleeding.' end
  if id == 'breathing' and not patient.distress and not patient.arrest then return 'The assessment shows no breathing distress.' end
  if id == 'limb' and not patient.limb then return 'The assessment shows no qualifying limb injury.' end
  if id == 'transport' and not patient.injured and not patient.fieldCare.medications then return 'No hospital handoff is indicated by this assessment.' end
  if id == 'transport' and patient.arrest and not patient.lastResuscitation then return 'Attempt resuscitation before the handoff.' end
  local breathingUpgrade = id == 'breathing' and not patient.fieldCare.ventilation and (patient.failingBreathing or patient.arrest)
  if id == 'recheck' then patient.completed.recheck = nil end
  if patient.completed[id] and not breathingUpgrade then return 'This action is already complete.' end
  if not incident.units.ems or incident.units.ems.status ~= 'on_scene' then return 'Wait for Medic 1 to arrive. Other medics manage their own patients.' end
  if id == 'tourniquet' and (not patient.external or not patient.bleedingLimb) then return 'A tourniquet requires an active limb wound.' end
  if id == 'collar' and not patient.neckRisk then return 'No cervical injury risk identified on this assessment.' end
  if id == 'iv' and not patient.injured then return 'No IV indication found in this simulation.' end
  beginCare(patient, id, 'ems', data.interactive == true, false)
  emit()
  return true
end

local function applyChoice(task, patient)
  task.effective, task.result = extensions.crashPatientCare.apply(task.id, task.choice.id, patient)
  say(task.medicName, (task.result or task.choice.label) .. ' · ' .. patient.label)
end

function M.chooseCare(value)
  local data = object(value)
  local task = incident and incident.task
  if inReplay() or not task or playerId() ~= incident.vehicleId or data.incidentId ~= incident.id or
      data.token ~= task.token or not task.awaitingChoice then return 'This treatment decision is no longer active.' end
  local care = extensions.crashPatientCare
  local choice = care.choose(task, data.choice)
  if not choice then return 'Choose one of the options for this patient.' end
  local patient = incident.patients[task.key]
  task.choice, task.awaitingChoice = choice, nil
  local elapsed = task.steps[task.step].at
  task.startedAt, task.endsAt = clock - elapsed, clock + actions[task.id].time - elapsed
  if task.id == 'assess' then
    local speaker, reply = care.assessmentReply(patient, choice.id)
    task.result = reply
    say(speaker == patient.label and speaker or task.medicName, reply, nil, speaker == patient.label and 'scene_patient_reply' or nil, task)
  elseif task.id == 'tourniquet' or task.id == 'collar' or task.id == 'iv' or
      task.id == 'bleeding' and (choice.id == 'pressure' or patient.bleedingLimb) then
    task.contact = {elapsed = 0, duration = 3}
    say(task.medicName, 'Maintain contact while completing ' .. task.label:lower() .. '.')
  else
    applyChoice(task, patient)
  end
  emit()
  return true
end

function M.setCareContact(value)
  local data = object(value)
  local task = incident and incident.task
  if inReplay() or not task or not task.contact or data.token ~= task.token or
      data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then return end
  task.contact.heldUntil = data.held == true and clock + .9 or nil
end

function M.performCompression(value)
  local data = object(value)
  local task = incident and incident.task
  if inReplay() or not task or not task.cpr or task.step ~= 2 or data.token ~= task.token or
      data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then return end
  if extensions.crashPatientCare.compression(task.cpr, clock) then emit() end
end

function M.patientMonitor(value)
  local data = object(value)
  if inReplay() or not onScene() or data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then
    return 'Wait for a medic to arrive.'
  end
  local patient = incident.patients[data.key]
  if not patient or not patient.assessed or patient.dead or patient.state == 'handed_off' then
    return 'The patient must be available and assessed.'
  end
  local elapsed = clock - incident.startedAt
  local care = extensions.crashPatientCare
  if data.action == 'attach' and not patient.monitor then
    patient.monitor = {attachedAt = elapsed, cuffAt = elapsed + 4}
    care.append(patient, elapsed, 'Monitor connected', 'Pulse and breathing channels active. Cuff measurement started.')
  elseif data.action == 'pressure' and patient.monitor and not patient.monitor.cuffAt then
    patient.monitor.cuffAt = elapsed + 4
  elseif data.action == 'record' and patient.monitor then
    local sample = care.readings(patient.vitals)
    local pressure = patient.monitor.pressure
    sample.systolic, sample.diastolic = pressure and pressure.systolic, pressure and pressure.diastolic
    care.append(patient, elapsed, 'Monitor snapshot', 'Live readings saved to the patient chart.', patient.monitor.lastSnapshot, sample)
    patient.monitor.lastSnapshot = sample
  else
    return 'This monitor action is unavailable.'
  end
  emit()
  return true
end

function M.resuscitationSupport(value)
  local data = object(value)
  local task = incident and incident.task
  if inReplay() or not task or not task.cpr or data.token ~= task.token or
      data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then
    return 'This resuscitation is no longer active.'
  end
  local patient = incident.patients[task.key]
  if patient.fieldCare.ventilation or task.cpr.ventilationAt then return 'Ventilation is already assigned.' end
  task.cpr.ventilationAt = clock + 3
  say(task.medicName, 'A second responder is preparing assisted ventilation.')
  emit()
  return true
end

function M.cancelCare(value)
  local data = object(value)
  local task = incident and incident.task
  if inReplay() or not task or data.incidentId ~= incident.id or data.token ~= task.token or
      playerId() ~= incident.vehicleId then return 'This task is no longer active.' end
  local patient = incident.patients[task.key]
  interruptCare(task, patient, task.result or 'Medic reassigned before care was completed.')
  say(task.medicName, 'Task paused for ' .. patient.label .. '.')
  emit()
  return true
end

function M.writeCareNote(value)
  local data = object(value)
  if inReplay() or not onScene() or data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then
    return 'The patient chart is no longer active.'
  end
  local patient = incident.patients[data.key]
  if not patient or not patient.assessed then return 'Assess this patient before recording a note.' end
  local text = type(data.notes) == 'string' and data.notes:sub(1, 600):match('^%s*(.-)%s*$') or ''
  if text == '' then return 'Enter an observation first.' end
  extensions.crashPatientCare.append(patient, clock - incident.startedAt, 'Field observation', text, nil, patient.vitals)
  emit()
  return true
end

local function finishTask(task)
  local patient = incident.patients[task.key]
  local care = extensions.crashPatientCare
  local elapsed = clock - incident.startedAt
  clearCareTask(task)
  if task.id == 'assess' then
    patient.assessed = true
    if not patient.chart.initial then patient.chart.initial = patient.vitals end
    say(task.medicName, patient.label .. ': ' .. (patient.dead and 'No signs of life.' or patient.arrest and 'No pulse. Cardiac arrest.' or
      (patient.summary or 'Assessment complete.') .. (patient.internal and ' Suspected internal bleeding. Request trauma transport.' or '')),
      not task.automated and patient.dead and 'assessed_fatality' or nil,
      not task.automated and (patient.dead and 'scene_assess_deceased' or 'scene_assess_complete') or nil)
  elseif task.id == 'cpr' then
    local restored, description = care.resuscitationResult(patient, task.cpr)
    task.result = description
    patient.lastResuscitation = {time = elapsed, restored = restored, attempts = task.cpr.count, onBeat = task.cpr.onBeat}
    if restored then
      patient.arrest = false
      patient.resumeGraceUntil = clock + 2
    end
    say(task.medicName, description .. ' · ' .. patient.label)
  else
    if task.effective ~= false then patient.completed[task.id] = true end
    if task.id == 'transport' then
      patient.state = 'handed_off'
      patient.chart.handoff = care.handoff(patient, task.choice and task.choice.id or 'emergency', elapsed)
      say('Receiving hospital', 'Handoff accepted from ' .. task.medicName .. ' for ' .. patient.label .. '.',
        nil, not task.automated and 'scene_transport_complete' or nil)
    elseif task.id == 'confirm' then
      patient.coroner.state, patient.coroner.documentedAt = 'awaiting_coroner', elapsed
      if incident.units.coroner.status == 'locked' then
        incident.units.coroner.status, incident.units.coroner.message = 'available', 'Available for documented death'
      end
      say(task.medicName, patient.label .. (patient.doa and ' documented deceased before arrival.' or ' documented deceased during response.'),
        not task.automated and 'confirmed_death' or nil)
    elseif task.effective == false then
      say(task.medicName, patient.label .. ' needs a different care plan.')
    else
      say(task.medicName, task.label .. ' complete for ' .. patient.label .. '.', not task.automated and actions[task.id].clip or nil,
        not task.automated and 'scene_' .. task.id .. '_complete' or nil)
    end
  end
  local description = task.result or (task.id == 'assess' and patient.summary or 'Completed in the field.')
  if task.choice then description = task.choice.label .. '. ' .. description end
  if task.id == 'transport' then description = patient.chart.handoff.destination .. ' accepted the handoff.' end
  care.append(patient, elapsed, task.label, description, task.before, patient.vitals, task.medicName)
end

local function automatedChoice(task, patient)
  local care = extensions.crashPatientCare
  local choice = ({
    bleeding = patient.bleedingLimb and 'limb_control' or 'pressure',
    breathing = (patient.failingBreathing or patient.arrest) and 'ventilation' or 'oxygen',
    limb = 'splint', tourniquet = 'injured_limb', collar = 'fit', iv = 'secure', recheck = 'review',
    transport = (patient.internal or patient.priority == 'Immediate') and 'trauma' or 'emergency'
  })[task.id]
  if not choice then return end
  task.choice = care.choose({prompt = care.prompt(task.id, patient)}, choice)
  applyChoice(task, patient)
end

local function advanceTask(task, dtSim)
  if task.field then
    local patient=incident.patients[task.key]
    if extensions.crashMedicalInterventions.fieldAdvance(task,patient,dtSim,clock) then
      clearCareTask(task)
      extensions.crashPatientCare.append(patient,clock-incident.startedAt,task.label,('Site %s; application quality %d%%. %s'):format(task.field.site,math.floor(task.quality*100+.5),task.result),task.before,patient.vitals,'Medic 1')
      say('Medic 1',task.result..' · '..patient.label,nil,task.field.tool=='exam' and patient.assessed and 'scene_assess_complete' or nil,task)
    end
    return
  end
  if task.awaitingChoice then return end
  if task.contact then
    local contact = task.contact
    contact.elapsed = contact.heldUntil and clock <= contact.heldUntil and contact.elapsed + dtSim or 0
    task.startedAt, task.endsAt = task.startedAt + dtSim, task.endsAt + dtSim
    if contact.elapsed < contact.duration then return end
    task.contact = nil
    applyChoice(task, incident.patients[task.key])
  end
  local elapsed = clock - task.startedAt
  if task.cpr and task.cpr.ventilationAt and clock >= task.cpr.ventilationAt then
    task.cpr.ventilationAt = nil
    local patient = incident.patients[task.key]
    local _, description = extensions.crashPatientCare.apply('breathing', 'ventilation', patient)
    patient.completed.breathing = true
    say(task.medicName, description .. ' · ' .. patient.label)
  end
  if task.automated and task.cpr and task.step == 2 and task.cpr.onBeat < 12 and
      clock >= task.cpr.nextCompression then
    extensions.crashPatientCare.compression(task.cpr, clock)
    task.cpr.nextCompression = clock + .56
  end
  if task.cpr and task.cpr.onBeat >= 12 then
    if task.step == 2 then
      task.step, task.endsAt = 3, clock + 2
      say(task.medicName, 'Pause compressions for the simulated pulse recheck.')
    elseif clock >= task.endsAt then
      finishTask(task)
    end
    return
  end
  local nextStep = task.steps[task.step + 1]
  local before = task.step
  while nextStep and elapsed >= nextStep.at do
    task.step = task.step + 1
    if task.prompt and not task.choice and task.step == task.prompt.step then
      task.awaitingChoice = true
      local duration = actions[task.id].time
      task.startedAt, task.endsAt = clock - nextStep.at, clock + duration - nextStep.at
      say(task.medicName, task.prompt.question)
      return
    end
    nextStep = task.steps[task.step + 1]
  end
  if task.automated and task.step >= 2 and not task.choice then
    automatedChoice(task, incident.patients[task.key])
  end
  if clock >= task.endsAt then
    finishTask(task)
  elseif task.step ~= before then
    local step = task.steps[task.step]
    say(task.medicName, incident.patients[task.key].label .. ': ' .. step.text, nil,
      not task.automated and 'scene_' .. task.id .. '_' .. task.step or nil, task)
  end
end

local priorityRank = {Immediate = 1, Delayed = 2, Minor = 3, Deceased = 4}

local function nextCare(patient)
  if patient.state == 'handed_off' or patient.completed.confirm then return end
  if not patient.assessed then return 'assess' end
  if patient.dead then return 'confirm' end
  if patient.arrest and not patient.lastResuscitation then return 'cpr' end
  if patient.external and not patient.fieldCare.bleeding then
    return patient.bleedingLimb and 'tourniquet' or 'bleeding'
  end
  if (patient.fieldCare.iv and not patient.fieldCare.iv.patent) or (patient.fieldCare.airwayPenalty or 0)>0 then return 'recheck' end
  if patient.distress and (not patient.completed.breathing or patient.failingBreathing and not patient.fieldCare.ventilation) then
    return 'breathing'
  end
  if patient.neckRisk and not patient.completed.collar then return 'collar' end
  if patient.critical and not patient.completed.iv and (patient.fieldCare.fluidMl or 0)<1000 then return 'iv' end
  if patient.limb and not patient.completed.limb then return 'limb' end
  if patient.injured then return 'transport' end
end

local function advanceMedics(dtSim)
  local lead = 'ems'
  local busy = {}
  if incident.task then
    local task = incident.task
    if incident.units[task.provider].status == 'on_scene' then
      advanceTask(task, dtSim)
      if incident.task then busy[task.key] = true end
    else
      interruptCare(task, incident.patients[task.key], 'The assigned medic left the scene.')
    end
  end
  -- Reserve active patients before assigning anyone else.
  for provider, task in pairs(incident.aiTasks) do
    if provider == lead or incident.units[provider].status ~= 'on_scene' then
      interruptCare(task, incident.patients[task.key],
        provider == lead and 'Medic reassigned to lead patient care.' or 'The assigned medic left the scene.')
    else
      advanceTask(task, dtSim)
      if incident.aiTasks[provider] then busy[task.key] = true end
    end
  end
  if not lead then return end
  local candidate, action
  for _, spec in ipairs(units) do
    local unit = incident.units[spec.key]
    if spec.role == 'ems' and spec.key ~= lead and unit.status == 'on_scene' and not incident.aiTasks[spec.key] then
      candidate, action = nil, nil
      for key, patient in pairs(incident.patients) do
        local requested = key ~= 'driver' and not busy[key] and nextCare(patient)
        if requested and (not candidate or priorityRank[patient.priority] < priorityRank[candidate.priority] or
            patient.priority == candidate.priority and key < candidate.key) then
          candidate, action = patient, requested
        end
      end
      if candidate then
        busy[candidate.key] = true
        beginCare(candidate, action, spec.key, false, true)
      end
    end
  end
end

function M.requestCoroner(value)
  local data = object(value)
  if inReplay() or not incident or data.incidentId ~= incident.id or playerId() ~= incident.vehicleId then
    return 'This collision is no longer active.'
  end
  if incident.units.coroner.status ~= 'available' then return incident.units.coroner.message end
  return M.dispatch({incidentId = incident.id, units = {'coroner'}})
end

function M.coronerCase(value)
  local data = object(value)
  if inReplay() or not incident or data.incidentId ~= incident.id or playerId() ~= incident.vehicleId or
      incident.units.coroner.status ~= 'on_scene' then return 'Coroner 1 must be on scene.' end
  if incident.coronerTask then return 'Coroner 1 is already handling a case.' end
  local patient = incident.patients[data.key]
  if not patient or not patient.dead or not patient.completed.confirm then return 'The death needs medic documentation first.' end
  local case = patient.coroner
  local stage, label, duration
  if data.action == 'document' and case.state == 'awaiting_coroner' and
      (data.identification == 'verified' or data.identification == 'pending') then
    stage, label, duration = 'document', 'Scene examination', 10
  elseif data.action == 'receive' and case.state == 'documented' then
    stage, label, duration = 'receive', 'Custody transfer', 12
  else
    return 'Choose an available step for this case.'
  end
  incident.coronerTask = {key = patient.key, id = stage, label = label,
    identification = data.identification, notes = type(data.notes) == 'string' and data.notes:sub(1, 600) or nil,
    startedAt = clock, endsAt = clock + duration}
  say('Coroner 1', label .. ' started for ' .. patient.label .. '.')
  emit()
  return true
end

local function finishCoronerCase()
  local task = incident.coronerTask
  local patient = incident.patients[task.key]
  local case = patient.coroner
  local elapsed = clock - incident.startedAt
  if task.id == 'document' then
    case.state, case.examinedAt = 'documented', elapsed
    case.reference = ('ME-%s-%s'):format(incident.recordKey, patient.key)
    case.identification = task.identification == 'verified' and 'Verified in scene records' or 'Identification pending'
    case.notes = task.notes
    say('Coroner 1', case.reference .. ' opened. Scene examination and medic documentation logged.')
  else
    case.state, case.receivedAt = 'received', elapsed
    say('Coroner 1', case.reference .. ' received into coroner custody.')
  end
  extensions.crashPatientCare.append(patient, elapsed, task.label, case.reference .. ' · ' .. case.identification)
  incident.coronerTask = nil
end

function M.onUpdate(dtReal, dtSim)
  syncMenuCursor(dtReal)
  if inReplay() then
    if incident and incident.trafficPlan then extensions.crashTrafficPlan.release(incident.trafficPlan) end
    extensions.crashVehicleContacts.reset()
    if incident and incident.scene and incident.scene.view ~= 'driver' then
      extensions.crashSceneCommand.leaveView(incident.scene, false)
      emit()
    end
    syncGameMasterDriving(true)
    return
  end
  syncGameMasterDriving()
  if not dtSim or dtSim <= 0 then return end
  clock = clock + dtSim
  local vehicle = getPlayerVehicle(0)
  if eligible(vehicle) then
    extensions.crashVehicleContacts.update(vehicle:getId(), map and map.objects, dtSim, recordEngineContact)
  else
    extensions.crashVehicleContacts.reset()
  end
  if not incident then return end
  if not vehicle or vehicle:getId() ~= incident.vehicleId then
    clear(); emit(); return
  end
  if incident.crash and incident.scene then
    local police = firstOnScene('police')
    incident.trafficPlan = incident.trafficPlan or extensions.crashTrafficPlan.new(incident.scene)
    extensions.crashTrafficPlan.step(incident.trafficPlan, incident, vehicle, clock, dtSim, police and incident.units[police].label)
  end
  local elapsed = clock - incident.startedAt
  for _, patient in pairs(incident.patients) do
    if patient.state ~= 'handed_off' then
      extensions.crashMedicalInterventions.tick(patient, dtSim, extensions.crashPatientCare.append, elapsed)
      extensions.crashMedicalInterventions.fieldTick(patient,dtSim,extensions.crashPatientCare.append,elapsed,clock,
        incident.task and incident.task.key==patient.key and incident.task.cpr~=nil)
      if patient.otherVehicle then
        extensions.crashSecondaryPatients.advance(patient,dtSim)
        local refreshed={};for k,v in pairs(patient) do refreshed[k]=v end
        refreshed.key=patient.seatKey;refreshed.dead=patient.fieldCare.medicalDeath==true
        refreshed.deathCause=patient.fieldCare.medicalCause
        updateRecords({refreshed},incident.vehicles[patient.vehicleId])
      end
      extensions.crashPatientCare.samplePressure(patient, elapsed)
    end
  end
  for _, spec in ipairs(units) do
    local unit = incident.units[spec.key]
    if unit and unit.status == 'dispatching' and clock >= unit.dispatchAt then
      unit.status, unit.message = 'responding', clock < unit.arrivalDue and 'En route' or 'Finding staging space'
      local clip = unit.radioTurnout and not spec.afterDeath and spec.role .. '_responding' or nil
      say('Dispatch', spec.label .. ' responding.', clip,
        clip and (not spec.primary and 'scene_dispatch_ack' or spec.role == 'ems' and 'scene_medic_responding') or nil, nil, unit.wave)
    end
  end
  local sweep = (incident.fleet.sweepUntil or 0) > clock
  local arrivals
  if incident.dispatched or sweep then
    arrivals = extensions.crashEmergencyFleet.step(incident.fleet, incident.units, clock, incident.dispatched and settings.autoClearTraffic)
  end
  local radioArrivalByWave = {}
  for _, key in ipairs(arrivals or {}) do
    local wave = incident.units[key].wave
    if wave and not incident.radioArrivals[wave] and (not radioArrivalByWave[wave] or incident.units[key].role == 'ems') then
      radioArrivalByWave[wave] = key
    end
  end
  for _, key in ipairs(arrivals or {}) do
    incident.units[key].arrivedAt = clock - incident.startedAt
    if key == 'coroner' then
      say('Coroner 1', 'Staged. Ready to review documented deaths and open case records.')
    elseif key == 'tow' then
      say(incident.units.tow.label, incident.units.tow.disposition == 'impound' and
        'Flatbed staged for impound transport.' or 'Flatbed staged for the totaled vehicle.')
    else
      local wave = incident.units[key].wave
      local role = incident.units[key].role
      local clip = wave and radioArrivalByWave[wave] == key and role .. '_scene' or nil
      if clip then incident.radioArrivals[wave] = true end
      say(unitLabels[key], role == 'ems' and 'On scene. Checking the occupants.' or
        'On scene. Securing the collision site.', clip,
        clip and (key ~= role and 'scene_dispatch_arrival' or role == 'ems' and 'scene_medic_scene') or nil, nil, wave)
    end
  end
  advanceMedics(dtSim)
  if incident.coronerTask and clock >= incident.coronerTask.endsAt then finishCoronerCase() end
  if incident.units.coroner and incident.units.coroner.status == 'on_scene' and not incident.coronerTask then
    for key, patient in pairs(incident.patients) do
      if patient.completed.confirm and patient.coroner and patient.coroner.state ~= 'received' then
        M.coronerCase({incidentId=incident.id,key=key,action=patient.coroner.state=='documented' and 'receive' or 'document',
          identification='pending',notes='Automated coroner examination based on medic documentation; identification remains pending verification.'})
        break
      end
    end
  end
  incident.rescueKey = firstOnScene('engine', 'ladder')
  incident.groundReady = incident.rescueKey or firstOnScene('police') or firstOnScene('ems')
  if incident.scene then extensions.crashSceneCommand.step(incident.scene, incident, vehicle, clock, say) end
  if clock >= publishAfter then emit() end
end

function M.onReplayCoreEvent(event)
  if event.event == 'playbackStarted' and incident and incident.trafficPlan then
    extensions.crashTrafficPlan.release(incident.trafficPlan)
  end
end

function M.setTrafficControl(value)
  local data = object(value)
  local vehicle = getPlayerVehicle(0)
  if inReplay() or not vehicle or not incident or not incident.crash or not incident.scene
    or data.incidentId ~= incident.id or vehicle:getId() ~= incident.vehicleId then
    return 'The crash scene is no longer available.'
  end
  local police = firstOnScene('police')
  incident.trafficPlan = incident.trafficPlan or extensions.crashTrafficPlan.new(incident.scene)
  local result = extensions.crashTrafficPlan.command(incident.trafficPlan, incident, vehicle, clock,
    police and incident.units[police].label, data)
  if result == true then emit() end
  return result
end

function M.commandScene(value)
  local data = object(value)
  if data.action == 'traffic' then
    data.action = data.control
    return M.setTrafficControl(data)
  end
  local vehicle = getPlayerVehicle(0)
  if inReplay() or not incident or not incident.scene or data.incidentId ~= incident.id or
      not vehicle or vehicle:getId() ~= incident.vehicleId then return 'The incident is no longer active.' end
  local result = extensions.crashSceneCommand.command(incident.scene, incident, vehicle, data, clock, say)
  if data.action == 'view' then syncGameMasterDriving() end
  if result == true and not (data.quiet and (data.action == 'view' or data.action == 'preview')) then emit() end
  return result
end

function M.commandSceneFromHud(value)
  local data = object(value)
  local result = M.commandScene(data)
  guihooks.trigger('CrashSceneCommandResult', {incidentId = data.incidentId, requestId = data.requestId, result = result})
end

function M.openGameMaster()
  local vehicle = getPlayerVehicle(0)
  if not eligible(vehicle) then return end
  if not incident then beginIncident(vehicle, false) end
  if incident.vehicleId == vehicle:getId() and incident.scene then
    extensions.crashSceneCommand.openOverhead(incident.scene, vehicle)
    syncGameMasterDriving()
    emit()
  end
end

function M.sceneCutResult(id, door, physical)
  if not incident or not incident.scene or incident.id ~= id or playerId() ~= incident.vehicleId then return end
  extensions.crashSceneCommand.cutResult(incident.scene, door, physical == true, say)
  emit()
end

function M.onPreRender()
  if not incident or not incident.scene or inReplay() then return end
  local vehicle = getPlayerVehicle(0)
  if not vehicle or vehicle:getId() ~= incident.vehicleId then return end
  extensions.crashSceneCommand.draw(incident.scene, vehicle, clock, incident.aiTasks, incident.patients)
end

function M.requestTotalLossTow(value)
  local data = object(value)
  if inReplay() or not incident or not incident.dispatched or playerId() ~= incident.vehicleId or
      data.incidentId ~= incident.id or data.vehicleId ~= incident.vehicleId then return end
  if incident.totalLoss then return end
  incident.totalLoss = true
  queueVehicleRecovery()
  emit()
end

function M.clearNearbyTraffic()
  if inReplay() or not incident or playerId() ~= incident.vehicleId then return end
  extensions.crashEmergencyFleet.clearTraffic(incident.fleet, clock)
  emit()
end

function M.retryAccess()
  local vehicle = getPlayerVehicle(0)
  if inReplay() or not incident or not vehicle or vehicle:getId() ~= incident.vehicleId then return end
  extensions.crashEmergencyFleet.retry(incident.fleet, incident.units, vehicle)
  emit()
end

function M.resetForVehicle(id)
  if playerId() == id then extensions.crashVehicleContacts.reset() end
  if (incident and incident.vehicleId == id) or (latest and latest.vehicleId == id) then clear(); emit() end
end

local function recoverSceneVehicle(vehicle)
  if not spawn or not spawn.safeTeleport or (career_career and career_career.isActive()) then
    return 'Vehicle recovery from this panel is available in Freeroam.'
  end
  local ok, recovered = pcall(function()
    return spawn.safeTeleport(vehicle, vehicle:getPosition(), quatFromDir(vehicle:getDirectionVector()),
      nil, nil, nil, nil, true)
  end)
  if not ok or recovered == false then return 'The vehicle could not be recovered.' end
  if incident then clear(); emit() end
  return true
end

function M.resetScene(value)
  local data = object(value)
  local vehicle = getPlayerVehicle(0)
  if inReplay() or not vehicle or vehicle:getId() ~= data.vehicleId then
    return 'The vehicle is no longer available for reset.'
  end
  if (incident and (incident.vehicleId ~= data.vehicleId or incident.id ~= data.incidentId)) or
      (not incident and data.incidentId ~= nil) then
    return 'The scene is no longer available.'
  end
  return recoverSceneVehicle(vehicle)
end

function M.conclude(value)
  local data = object(value)
  local vehicle = getPlayerVehicle(0)
  if inReplay() or not onScene() or data.incidentId ~= incident.id or
      not vehicle or vehicle:getId() ~= incident.vehicleId then return 'The scene is no longer available.' end
  local blocked = sceneClosureBlock()
  if blocked then return blocked end
  if data.disposition and data.disposition ~= vehicleDisposition() then
    return 'The vehicle disposition changed. Review the updated outcome.'
  end
  return recoverSceneVehicle(vehicle)
end

function M.onClientEndMission()
  occupantRosters = {}
  extensions.crashVehicleContacts.reset()
  cursorRequested = false
  releaseMenuCursor(false)
  M.setGameMasterControls(false)
  M.setReportOpen(false)
  M.setTreatmentMapHidden(false)
  clear()
  emit()
end

M.onExtensionUnloaded = M.onClientEndMission
M.requestState = emit
M.retry = M.retryAccess
return M
