-- Native playback of the same local recordings when CEF blocks autoplay.
local M={version=1}
local source, activeToken
local function u32(s,p)
  local a,b,c,d=s:byte(p,p+3);if not d then return 0 end
  return a+b*256+c*65536+d*16777216
end
local function duration(wav)
  if type(wav)~='string' or wav:sub(1,4)~='RIFF' or wav:sub(9,12)~='WAVE' then return end
  local p,rate,bytes=13
  while p+7<=#wav do
    local name,size=wav:sub(p,p+3),u32(wav,p+4)
    if name=='fmt ' and size>=16 then rate=u32(wav,p+16) end
    if name=='data' then bytes=size end
    if size>#wav then return end
    p=p+8+size+size%2
  end
  if rate and rate>0 and bytes then return math.min(60,bytes/rate) end
end
function M.stop(token)
  if token and token~=activeToken then return false end
  local sound=source and scenetree.findObjectById(source)
  if sound then sound:stop(0) end
  source,activeToken=nil,nil;return true
end
function M.play(clip,volume,token)
  if type(clip)~='string' or not clip:match('^[%w_]+$') or
    not (clip:match('^thunderlink_') or clip:match('^blueline_') or clip:match('^scene_') or clip=='ems_dispatch_tones') then return false end
  local path='/ui/modules/apps/CrashInjuryPro/audio/dispatch/'..clip..'.wav'
  local seconds=duration(readFile(path));local gain=math.max(0,math.min(1,tonumber(volume) or 0))
  if not seconds or gain==0 then return false end
  M.stop()
  local result=Engine.Audio.playOnce('AudioGui',path,{volume=gain})
  source=result and result.sourceId;activeToken=token
  if not source or source==0 then return false end
  return {ok=true,duration=seconds,token=token}
end
M.onClientEndMission=function() M.stop() end
M.onExtensionUnloaded=function() M.stop() end
return M
