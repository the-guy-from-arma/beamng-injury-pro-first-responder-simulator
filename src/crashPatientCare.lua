local M = {}

local function option(id, label)
  return {id = id, label = label}
end

function M.readings(value)
  if type(value) ~= 'table' then return {} end
  local result = {}
  for _, key in ipairs({'pulse', 'oxygen', 'respiration', 'systolic', 'diastolic', 'bleed', 'lostMl', 'remainingMl'}) do
    local n = tonumber(value[key])
    if n and n == n and n >= 0 and n < 100000 then result[key] = math.floor(n + .5) end
  end
  return result
end

function M.append(patient, clock, title, text, before, after)
  local chart = patient.chart
  chart.nextEntry = chart.nextEntry + 1
  local entries = chart.entries
  entries[#entries + 1] = {id = chart.nextEntry, time = clock, title = title, text = text, before = before, after = after}
  if #entries > 32 then table.remove(entries, 2) end
end

function M.prompt(action, patient)
  if action == 'assess' then
    if patient.dead or patient.unconscious then
      return {title = 'Primary survey', question = 'Choose how to document the patient who is unable to answer.', step = 2,
        choices = {option('monitor', 'Record monitor and response'), option('witness', 'Ask a witness about the crash')}}
    end
    return {title = 'Patient interview', question = 'What do you want to ask the patient?', step = 2,
      choices = {option('symptoms', 'Ask about pain or breathing'), option('mechanism', 'Ask what happened in the crash')}}
  elseif action == 'bleeding' then
    return {title = 'Choose bleeding care', question = patient.bleedingTarget or 'Where is the active external bleeding?', step = 2,
      choices = {option('pressure', 'Direct pressure and dressing'), option('limb_control', 'Limb bleeding control')}}
  elseif action == 'breathing' then
    return {title = 'Choose respiratory support', question = patient.failingBreathing and 'Breathing is failing.' or 'The patient is breathing with difficulty.', step = 2,
      choices = {option('oxygen', 'Supplemental oxygen'), option('ventilation', 'Assisted ventilation')}}
  elseif action == 'limb' then
    return {title = 'Injury stabilization', question = patient.limbTarget or 'Protect the injured limb during movement.', step = 2,
      choices = {option('splint', 'Stabilize and check circulation'), option('support', 'Support during movement')}}
  elseif action == 'transport' then
    return {title = 'Receiving facility', question = 'Select a destination for the handoff.', step = 2,
      choices = {option('trauma', 'Trauma center'), option('emergency', 'Local emergency department')}}
  end
end

function M.choose(task, id)
  for _, option in ipairs(task.prompt.choices) do
    if id == option.id then return option end
  end
end

function M.assessmentReply(patient, id)
  if id == 'witness' or id == 'mechanism' then
    if id == 'witness' then return 'Witness', 'They were in the car at impact. I cannot confirm when they stopped responding.' end
    return patient.label, 'I remember the hit. I am not sure what happened after that.'
  end
  if id == 'monitor' then
    return 'Medic 1', patient.dead and 'No signs of life recorded.' or 'No response to voice. Recording breathing and circulation.'
  end
  if patient.distress then return patient.label, 'I am having trouble catching my breath.' end
  if patient.injured then return patient.label, 'I am hurting. It gets worse when I move.' end
  return patient.label, 'I am shaken up. I can hear you and breathe normally.'
end

function M.apply(action, choice, patient)
  local care = patient.fieldCare
  if action == 'bleeding' then
    if choice == 'limb_control' and not patient.bleedingLimb then
      return false, 'The active wound is outside a limb. Change the bleeding control plan.'
    end
    care.bleeding = true
    return true, 'External bleeding control applied. Internal injury remains active in the simulation.'
  elseif action == 'breathing' then
    care.oxygen = true
    if choice == 'oxygen' and patient.failingBreathing then
      return false, 'Oxygen is active but breathing support is still inadequate. Reassess and consider assisted ventilation.'
    end
    care.breathing = true
    care.ventilation = choice == 'ventilation'
    return true, care.ventilation and 'Assisted ventilation started. Trending oxygen and breathing.' or 'Oxygen support started. Trending oxygen and breathing.'
  elseif action == 'limb' then
    if choice == 'support' then
      return false, 'Temporary support applied for movement. Definitive field stabilization is still pending.'
    end
    care.limb = true
    return true, 'Limb stabilized. Circulation rechecked and findings logged.'
  end
  return true
end

function M.handoff(patient, choice, clock)
  local destination = choice == 'trauma' and 'Trauma center' or 'Local emergency department'
  return {destination = destination, time = clock, priority = patient.priority, readings = patient.vitals,
    findings = patient.findings, treatment = patient.fieldCare, internalInjury = patient.internal,
    routingNote = choice ~= 'trauma' and (patient.internal or patient.priority == 'Immediate') and
      'Receiving staff alerted to the possible need for onward trauma transfer.' or nil}
end

return M
