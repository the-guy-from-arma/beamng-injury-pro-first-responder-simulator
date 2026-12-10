local current, position = '', 0
local files = {{filename = 'replays/test.rpl'}}
local deleted = {}
local queued = false
local unloaded = 0
local status
core_replay = {
  state = {state = 'inactive'},
  getState = function() return core_replay.state.state end,
  getLoadedFile = function() return current end,
  getRecordings = function() return files end,
  getPositionSeconds = function() return position end,
  loadFile = function(path)
    core_replay.state.state, current, position = queued and 'inactive' or 'playback', path, 0
    return {success = true}
  end,
  stopAndUnload = function()
    unloaded = unloaded + 1
    core_replay.state.state, current = 'inactive', ''
    return {success = true}
  end,
  stopRecording = function()
    core_replay.state.state = 'inactive'
    return {success = true, filename = files[1].filename}
  end,
  removeRecording = function(path)
    assert(core_replay.state.state == 'inactive')
    deleted[#deleted + 1] = path
    return {success = true}
  end
}
guihooks = {trigger = function(_, value) status = value end}
commands = {isFreeCamera = function() return false end}
simTimeAuthority = {pause = function() end}
ui_router = {navigate = function() end}
local replay = dofile('src/beamngInjuryReplay.lua')
local path = files[1].filename
core_replay.state.state = 'recording'
assert(replay.saveForScene() == path and #deleted == 0)
assert(status.sceneReplay == path)
replay.clearSceneReplay()
assert(status.sceneReplay == '' and status.lastSaved == path)
core_replay.state.state, current = 'recording', path
assert(replay.command('save') and status.sceneReplay == '')
core_replay.state.state, current = 'recording', path
replay.noteImpact(25)
assert(replay.command('save') and status.sceneReplay == path)
assert(replay.command('watch', path))
position = 2
assert(replay.command('returnToGame', false) and #deleted == 0)
assert(replay.command('watch', path))
assert(replay.command('returnToGame', true) and #deleted == 0)
assert(replay.command('watch', path))
position = 3
replay.onUpdate(.1, .1)
position = 0
assert(replay.command('returnToGame', true) and deleted[1] == path and #deleted == 1)
assert(status.sceneReplay == '')

core_replay.state.state, current = 'recording', path
replay.onReplayCoreEvent({event = 'recordingStarted'})
replay.noteImpact(25)
replay.stopForVehicleReset()
assert(core_replay.getState() == 'inactive' and status.reset and not status.armed)
assert(status.lastSaved == path and status.completedCrashReplay == path and status.sceneReplay == '' and #deleted == 1)

assert(replay.command('watch', path))
position = 2
replay.onResetGameplay(1)
assert(core_replay.getState() == 'playback')
replay.onResetGameplay(0)
assert(core_replay.getState() == 'inactive' and status.reset and #deleted == 1)

queued = true
local before = unloaded
for _ = 1, 2 do
  assert(replay.command('watch', path))
  replay.stopForVehicleReset()
  assert(core_replay.getLoadedFile() == '' and status.reset)
end
assert(unloaded == before + 2)

core_replay.state.state, current = 'recording', path
replay.onReplayCoreEvent({event = 'recordingStarted'})
replay.onClientEndMission()
assert(core_replay.getState() == 'inactive' and status.lastSaved == path and #deleted == 1)
print('Replay linking, retention, repair, reset, pending playback, and level exit passed.')
