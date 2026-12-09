local current, position = '', 0
local files = {{filename = 'replays/test.rpl'}}
local deleted = {}
local status
core_replay = {
  state = {state = 'inactive'},
  getState = function() return core_replay.state.state end,
  getLoadedFile = function() return current end,
  getRecordings = function() return files end,
  getPositionSeconds = function() return position end,
  loadFile = function(path)
    core_replay.state.state, current, position = 'playback', path, 0
    return {success = true}
  end,
  stopAndUnload = function()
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
print('Replay retention passed for crash linking, default keep, unopened playback, and opted-in deletion.')
