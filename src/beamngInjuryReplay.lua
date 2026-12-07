local M = {version = 3}
local armedFile, remaining, armGrace
local postRoll = 8
local lastSaved

local function publish(result, list)
  local replay = core_replay
  guihooks.trigger('BeamNGInjuryReplay', {
    state = replay.state,
    files = list and replay.getRecordings() or nil,
    lastSaved = lastSaved,
    armed = armedFile ~= nil,
    afterImpact = remaining ~= nil,
    error = result and result.success == false and result.message or nil
  })
end

function M.requestStatus()
  publish(nil, true)
end

local function ownsRecording()
  local file = core_replay.getLoadedFile()
  return core_replay.getState() == 'recording' and type(file) == 'string' and
    file:gsub('^/', '') == armedFile:gsub('^/', '')
end

function M.noteImpact(peakG)
  if not armedFile or remaining or (tonumber(peakG) or 0) < 10 then return end
  if not ownsRecording() then return end
  remaining = postRoll
  publish()
end

local function saveRecording()
  local result = core_replay.stopRecording()
  if result and result.success then
    lastSaved = result.filename
    armedFile, remaining = nil, nil
  end
  return result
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
  local result, list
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
    end
  elseif action == 'library' then
    if ui_router and ui_router.navigate then
      ui_router.navigate('pause.replay.all')
    else
      result = {success = false, message = 'The native replay library is unavailable.'}
    end
  elseif state == 'playback' then
    if action == 'pause' then replay.togglePlay()
    elseif action == 'stop' then result = replay.stopAndUnload()
    elseif action == 'seek' and type(value) == 'number' then replay.seek(math.max(0, math.min(1, value)))
    elseif action == 'speed' and type(value) == 'number' then replay.setSpeed(math.max(.001, math.min(8, value)))
    elseif action == 'jump' and (value == -5 or value == 5) then replay.jumpTime(value)
    elseif action == 'frame' and (value == -1 or value == 1) then replay.jumpFrames(value)
    elseif action == 'camera' and (value == 'orbit' or value == 'cockpit' or value == 'free') then result = nativeCamera(value)
    end
  end
  publish(result, list)
  return not result or result.success ~= false
end

function M.onUpdate(dtReal, dtSim)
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
  armedFile, remaining, armGrace = nil, nil, nil
end

return M
