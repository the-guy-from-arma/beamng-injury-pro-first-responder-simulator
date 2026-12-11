local M = {version = 2}
local previous, lastState
local heartbeat = 0
local function reset()
  if previous then guihooks.trigger('CrashSceneNativeMouse', {reset = true}) end
  previous = nil
end
function M.onPreRender(dtReal)
  if not core_camera or core_camera.getActiveGlobalCameraName(0) ~= 'injurySceneCamera' then reset(); return end
  if not ui_imgui or not ui_imgui.GetIO then return end
  local io = ui_imgui.GetIO()
  if not io or io.DisplaySize.x <= 0 or io.DisplaySize.y <= 0 then return end
  local x, y = tonumber(io.MousePos.x), tonumber(io.MousePos.y)
  if not x or not y or x < 0 or y < 0 or x > io.DisplaySize.x or y > io.DisplaySize.y then reset(); return end
  local state = {sx = x / io.DisplaySize.x, sy = y / io.DisplaySize.y,
    left = ui_imgui.IsMouseDown(0), right = ui_imgui.IsMouseDown(1), middle = ui_imgui.IsMouseDown(2),
    wheel = tonumber(io.MouseWheel) or 0, shift = io.KeyShift == true, ctrl = io.KeyCtrl == true, alt = io.KeyAlt == true}
  lastState = state
  heartbeat = heartbeat + (dtReal or 0)
  if not previous or state.sx ~= previous.sx or state.sy ~= previous.sy or state.left ~= previous.left or
      state.right ~= previous.right or state.middle ~= previous.middle or state.wheel ~= 0 or heartbeat > .25 then
    guihooks.trigger('CrashSceneNativeMouse', state)
    heartbeat = 0
  end
  previous = state
end
function M.getState() return lastState end
M.onExtensionUnloaded = reset
return M
