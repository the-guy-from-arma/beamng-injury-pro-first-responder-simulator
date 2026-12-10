local M = {version = 7}
local armedFile, remaining, armGrace
local postRoll = 8
local lastSaved
local impactRecording, sceneReplay
local watchedFile, watchedProgress
local stoppingForReset
local reviewPaused = false
local responseExtension, responseUpdate, wrappedResponseUpdate

local function restoreResponseUpdate()
  if responseExtension and responseExtension.onUpdate == wrappedResponseUpdate then
    responseExtension.onUpdate = responseUpdate
    extensions.hookUpdate('onUpdate')
  end
  responseExtension, responseUpdate, wrappedResponseUpdate = nil, nil, nil
end

local function guardResponseUpdate()
  local response = extensions.crashEmergencyResponse
  if not response or not response.onUpdate or response.onUpdate == wrappedResponseUpdate then return end
  restoreResponseUpdate()
  local original = response.onUpdate
  responseExtension, responseUpdate = response, original
  wrappedResponseUpdate = function(...)
    if reviewPaused or core_replay.getState() == 'playback' then return end
    return original(...)
  end
  response.onUpdate = wrappedResponseUpdate
  extensions.hookUpdate('onUpdate')
end

function M.setReviewPaused(active)
  reviewPaused = active == true
  guardResponseUpdate()
end

function M.onReplayCoreEvent(event)
  if event.event == 'recordingStarted' or event.event == 'recordingStopped' or event.event == 'playbackStopped' then
    stoppingForReset = nil
  end
  if event.event == 'playbackStarted' then guardResponseUpdate() end
end

function M.onExtensionUnloaded()
  restoreResponseUpdate()
end

local function publish(result, list, reset, completedCrashReplay)
  local replay = core_replay
  guihooks.trigger('BeamNGInjuryReplay', {
    state = replay.state,
    files = list and replay.getRecordings() or nil,
    lastSaved = lastSaved or '',
    sceneReplay = sceneReplay or '',
    armed = armedFile ~= nil,
    afterImpact = remaining ~= nil,
    reset = reset,
    completedCrashReplay = completedCrashReplay,
    error = result and result.success == false and result.message or nil
  })
end

function M.requestStatus()
  guardResponseUpdate()
  publish(nil, true)
end

local function ownsRecording()
  local file = core_replay.getLoadedFile()
  return core_replay.getState() == 'recording' and type(file) == 'string' and
    file:gsub('^/', '') == armedFile:gsub('^/', '')
end

function M.noteImpact(peakG)
  if (tonumber(peakG) or 0) < 10 or core_replay.getState() ~= 'recording' then return end
  impactRecording = core_replay.getLoadedFile()
  if armedFile and not remaining and ownsRecording() then
    remaining = postRoll
    publish()
  end
end

local function saveRecording(forScene)
  local loaded = core_replay.getLoadedFile()
  local result = core_replay.stopRecording()
  if result and result.success then
    lastSaved = result.filename
    if forScene or (type(loaded) == 'string' and loaded ~= '' and loaded == impactRecording) then
      sceneReplay = lastSaved
    end
    impactRecording = nil
    armedFile, remaining = nil, nil
  end
  return result
end

function M.saveForScene()
  if core_replay.getState() ~= 'recording' then return false end
  local result = saveRecording(true)
  publish(result, true)
  return result and result.success and result.filename or false
end

function M.clearSceneReplay()
  impactRecording, sceneReplay = nil, nil
  publish()
end

function M.stopForVehicleReset()
  local replay = core_replay
  local state = replay.getState()
  if state ~= 'inactive' and stoppingForReset == state then return end
  if state == 'recording' or state == 'playback' then stoppingForReset = state end
  local result, changed
  if state == 'recording' then
    changed = true
    result = saveRecording()
  elseif state == 'playback' or watchedFile then
    changed = true
    result = replay.stopAndUnload()
  end
  if changed and (not result or result.success ~= true) then
    stoppingForReset = nil
    publish(result)
    return
  end

  local completedCrashReplay = state == 'recording' and sceneReplay or nil
  armedFile, remaining, armGrace = nil, nil, nil
  watchedFile, watchedProgress = nil, nil
  reviewPaused = false
  impactRecording, sceneReplay = nil, nil
  if state == 'playback' then
    if commands.isFreeCamera(0) then commands.setGameCamera(0) end
    simTimeAuthority.pause(false)
    if ui_router then ui_router.navigate('play') end
  end
  publish(result, changed, true, completedCrashReplay)
end

function M.onResetGameplay(player)
  -- Vehicle reset input can arrive while the replay owns the simulation.
  if (player == 0 or player == -1) and core_replay.getState() == 'playback' then M.stopForVehicleReset() end
end

local function nativeCamera(mode)
  if mode == 'free' then return commands.setFreeCamera(0) end
  local vehicle = getPlayerVehicle(0)
  if not vehicle then return {success = false, message = 'No replay vehicle is selected.'} end
  local name = 'orbit'
  if mode == 'cockpit' then name = core_camera.getDriverCameraNameById(vehicle:getId()) end
  if not name then return {success = false, message = 'This replay vehicle has no driver camera.'} end
  core_camera.setByName(0, name)
end

local function knownFile(path)
  for _, replay in ipairs(core_replay.getRecordings()) do
    if replay.filename == path then return true end
  end
  return false
end

function M.command(action, value)
  local replay = core_replay
  local state = replay.getState()
  local result, list, deletionError
  if action == 'start' or action == 'arm' then
    result = replay.startRecording()
    if result and result.success and action == 'arm' then
      armedFile = result.filename
      armGrace = 2
      postRoll = math.max(3, math.min(20, tonumber(value) or 8))
    end
  elseif action == 'save' and state == 'recording' then
    result = saveRecording()
    list = true
  elseif action == 'watch' and state ~= 'recording' then
    if type(value) ~= 'string' or not knownFile(value) then
      result = {success = false, message = 'That replay is unavailable. Refresh the replay list.'}
    else
      result = replay.loadFile(value, true)
      if result and result.success then
        watchedFile, watchedProgress = value, false
      end
    end
  elseif action == 'library' then
    if ui_router and ui_router.navigate then
      ui_router.navigate('pause.replay.all')
    else
      result = {success = false, message = 'The native replay library is unavailable.'}
    end
  elseif state == 'playback' then
    if action == 'pause' then replay.togglePlay()
    elseif action == 'returnToGame' then
      local loaded = replay.getLoadedFile()
      local viewed = type(loaded) == 'string' and watchedFile and
        loaded:gsub('^/', '') == watchedFile:gsub('^/', '') and (watchedProgress or replay.getPositionSeconds() > 0.1)
      result = replay.stopAndUnload()
      if result and result.success then
        if value == true and viewed and knownFile(watchedFile) then
          local removal = replay.removeRecording(watchedFile)
          if removal and removal.success == false then deletionError = removal end
          if removal and removal.success then
            if lastSaved == watchedFile then lastSaved = nil end
            if sceneReplay == watchedFile then sceneReplay = nil end
          end
        end
        watchedFile, watchedProgress = nil, nil
        reviewPaused = false
        if commands.isFreeCamera(0) then commands.setGameCamera(0) end
        simTimeAuthority.pause(false)
        ui_router.navigate('play')
        list = true
      end
    elseif action == 'seek' and type(value) == 'number' then replay.seek(math.max(0, math.min(1, value)))
    elseif action == 'speed' and type(value) == 'number' then replay.setSpeed(math.max(.001, math.min(8, value)))
    elseif action == 'jump' and (value == -5 or value == 5) then replay.jumpTime(value)
    elseif action == 'frame' and (value == -1 or value == 1) then replay.jumpFrames(value)
    elseif action == 'camera' and (value == 'orbit' or value == 'cockpit' or value == 'free') then result = nativeCamera(value)
    end
  end
  publish(deletionError or result, list)
  return not result or result.success ~= false
end

function M.onUpdate(dtReal, dtSim)
  local loaded = watchedFile and core_replay.getLoadedFile()
  if type(loaded) == 'string' and core_replay.getState() == 'playback' and
      loaded:gsub('^/', '') == watchedFile:gsub('^/', '') and core_replay.getPositionSeconds() > .1 then
    watchedProgress = true
  end
  if not armedFile then return end
  if not ownsRecording() then
    if armGrace and armGrace > 0 then
      armGrace = armGrace - dtReal
      return
    end
    armedFile, remaining = nil, nil
    publish()
    return
  end
  armGrace = nil
  if not remaining then return end
  remaining = remaining - dtSim
  if remaining <= 0 then
    local result = saveRecording()
    armedFile, remaining = nil, nil
    publish(result, true)
  end
end

function M.onClientEndMission()
  -- Native replay owns cross-map playback. Finalize user recordings before the level closes.
  if core_replay.getState() == 'recording' then M.stopForVehicleReset() end
  armedFile, remaining, armGrace = nil, nil, nil
  stoppingForReset = nil
  watchedFile, watchedProgress = nil, nil
  reviewPaused = false
  impactRecording, sceneReplay = nil, nil
end

function M.onVehicleSwitched(oldId, newId, player)
  if player == 0 and oldId ~= newId then M.clearSceneReplay() end
end

return M
