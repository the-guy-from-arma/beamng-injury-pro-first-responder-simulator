local states={}
local arrive=true
extensions={crashMedicalInterventions=dofile('src/crashMedicalInterventions.lua')}
extensions.crashPatientCare=dofile('src/crashPatientCare.lua')
extensions.crashVehicleContacts=dofile('src/crashVehicleContacts.lua')
extensions.crashEmergencyFleet={begin=function()return {trafficCleared=0}end,finish=function()end,
 step=function(_,units)local result={}for key,u in pairs(units)do if u.status=='responding' then u.status='on_scene';result[#result+1]=key end end return result end}
getPlayerVehicle=function()return {getId=function()return 48 end}end
core_replay={getState=function()return 'inactive'end}
guihooks={trigger=function(event,data)if event=='CrashEmergencyResponse'then states[#states+1]=data end end}
local ems=dofile('src/crashEmergencyResponse.lua')
local p={key='driver',unconscious=true,injured=true,external=true,bleedingLimb=true,neckRisk=true,bleeding=600,critical=true,vitals={pulse=120,systolic=85,oxygen=90}}
ems.setSettings({delay=0,autoGameMaster=false})
ems.updatePatients({vehicleId=48,patients={p}});ems.dispatch()
ems.onUpdate(60,60)
local function state()return states[#states]end
local id=state().incidentId
local function start(action)
 assert(ems.startAction({incidentId=id,key='driver',action=action,interactive=true})==true)
 ems.onUpdate(2,2)
 assert(state().task.awaitingChoice)
 return state().task.token
end
local function choose(token,choice,hold)
 assert(ems.chooseCare({incidentId=id,token=token,choice=choice})==true)
 if hold then for _=1,7 do ems.setCareContact({incidentId=id,token=token,held=true});ems.onUpdate(.5,.5)end end
 ems.onUpdate(25,25)
end
choose(start('assess'),'monitor')
assert(state().patients.driver.assessed)
local token=start('tourniquet');choose(token,'other_limb',true)
assert(not state().patients.driver.fieldCare.bleeding and not state().patients.driver.completed.tourniquet)
choose(start('collar'),'quick',true)
assert(state().patients.driver.fieldCare.airwayPenalty==6)
choose(start('recheck'),'review')
assert(state().patients.driver.fieldCare.airwayPenalty==0)
token=start('iv')
p.dead=true;p.deathCause='Hemorrhage during care'
ems.updatePatients({vehicleId=48,patients={p}})
ems.onUpdate(.5,.5)
assert(not state().task and state().patients.driver.dead and state().patients.driver.state=='died_after_arrival')
assert(ems.chooseCare({incidentId=id,token=token,choice='secure'})~=true)
assert(not state().patients.driver.fieldCare.iv)
print('PASS medical workflow: timed choices, hold interaction, wrong-site failure, collar complication/recheck, death interrupts IV, stale choices rejected.')
