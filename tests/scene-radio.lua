local function le(n)return string.char(n%256,math.floor(n/256)%256,math.floor(n/65536)%256,math.floor(n/16777216)%256)end
local payload=string.rep('\0',88200)
local wav='RIFF'..le(36+#payload)..'WAVEfmt '..le(16)..string.char(1,0,1,0)..le(44100)..le(88200)..string.char(2,0,16,0)..'data'..le(#payload)..payload
local paths,stops={},0
readFile=function()return wav end
Engine={Audio={playOnce=function(channel,path,settings)assert(channel=='AudioGui' and settings.volume==.8);paths[#paths+1]=path;return {sourceId=42}end}}
scenetree={findObjectById=function()return {stop=function()stops=stops+1 end}end}
local radio=dofile('src/crashSceneRadio.lua')
assert(not radio.play('../bad',.8,'bad'))
local result=radio.play('thunderlink_medic_turnout',.8,'one')
assert(result.ok and math.abs(result.duration-1)<.001)
assert(paths[1]=='/ui/modules/apps/CrashInjuryPro/audio/dispatch/thunderlink_medic_turnout.wav')
assert(not radio.stop('stale') and stops==0)
assert(radio.stop('one') and stops==1)
radio.play('thunderlink_medic_turnout',.8,'two');radio.onClientEndMission('ignored');assert(stops==2)
readFile=function()return 'not a wave file'end;assert(not radio.play('thunderlink_missing',.8,'three'))
print('PASS native radio original WAV path, measured duration, token cancellation and mission cleanup.')
