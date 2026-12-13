local M = {dependencies = {'crashLaneGeometry', 'crashLaneControl', 'crashSceneCommand'}}
local compass = {'Northbound', 'Northeastbound', 'Eastbound', 'Southeastbound',
  'Southbound', 'Southwestbound', 'Westbound', 'Northwestbound'}

local function directionLabel(forward)
  local angle = math.atan2(forward.x, forward.y)
  return compass[math.floor(angle / (math.pi / 4) + .5) % 8 + 1]
end

function M.new(scene)
  return {auto = true, manual = {}, marks = {}, nextSurvey = 0,
    control = extensions.crashLaneControl.new(scene.tag)}
end

local function survey(plan, incident, vehicle, now)
  local position = vehicle:getPosition()
  -- Use the wreck's resting position if it travels across lanes after impact.
  if not plan.anchor or not plan.settled then
    plan.anchor = vec3(position)
    plan.settled = vehicle:getVelocity():length() <= 2
  end
  local wrecks = {vehicle}
  local excluded = {[incident.vehicleId] = true}
  for id, member in pairs(incident.vehicles or {}) do
    if not member.primary then
      id = tonumber(id)
      local wreck = id and getObjectByID(id)
      if wreck and wreck:getActive() then wrecks[#wrecks + 1] = wreck end
      if id then excluded[id] = true end
    end
  end
  for _, member in pairs(incident.fleet.vehicles or {}) do
    if member.id then excluded[member.id] = true end
  end
  for id in pairs(incident.fleet.protectedVehicles or {}) do excluded[id] = true end
  plan.layout = extensions.crashLaneGeometry.detect(plan.anchor, wrecks)
  plan.excluded = excluded
  plan.nextSurvey = now + .6
end

local function isClosed(plan, lane)
  local manual = plan.manual[lane.id]
  if manual ~= nil then return manual end
  return plan.auto and plan.policeLabel ~= nil and lane.blocked == true
end

local function activeLanes(plan)
  local closed = {}
  for _, lane in ipairs(plan.layout and plan.layout.lanes or {}) do
    if isClosed(plan, lane) then closed[#closed + 1] = lane end
  end
  return closed
end

local function trafficFlow(plan, closed)
  local layout = plan.layout and plan.layout.lanes
  if not layout or #closed == 0 then return end
  local closedIds, available, keys = {}, {}, {}
  for _, lane in ipairs(closed) do
    closedIds[lane.id] = true
    keys[#keys + 1] = lane.id
  end
  for _, lane in ipairs(layout) do
    if not closedIds[lane.id] and not lane.blocked then available[lane.direction] = true end
  end
  local key = table.concat(keys, '|')
  local detourCache = plan.flow and plan.flow.key == key and plan.flow.detourCache or {}
  local flow = {key = key, closed = closed, merges = {}, diversions = {}, detourCache = detourCache}
  for _, lane in ipairs(closed) do
    if available[lane.direction] then
      flow.merges[lane.id] = extensions.crashLaneGeometry.adjacentOpenLane(lane, layout, closedIds)
    else
      flow.diversions[lane.id] = true
    end
  end
  return flow
end

local function setMarkers(plan, scene, closed)
  local wanted = {}
  if plan.policeLabel then
    for _, lane in ipairs(closed) do
      wanted[lane.id] = true
      local mark = plan.marks[lane.id]
      local pos, along, right, width = extensions.crashLaneGeometry.pointUpstream(lane, 26)
      if mark and (not pos or pos:distance(mark.pos) > 5) then
        extensions.crashSceneCommand.removeLaneMarkers(scene, mark.props)
        plan.marks[lane.id] = nil
      end
      if not plan.marks[lane.id] and pos and along and right and width then
        local props = extensions.crashSceneCommand.placeLaneMarkers(scene, pos, along, right, width)
        if #props > 0 then plan.marks[lane.id] = {pos = pos, props = props} end
      end
    end
  end
  for id, mark in pairs(plan.marks) do
    if not wanted[id] then
      extensions.crashSceneCommand.removeLaneMarkers(scene, mark.props)
      plan.marks[id] = nil
    end
  end
end

function M.step(plan, incident, vehicle, now, dt, policeLabel)
  local policeChanged = plan.policeLabel ~= policeLabel
  plan.policeLabel = policeLabel
  local resurvey = now >= plan.nextSurvey
  if resurvey then survey(plan, incident, vehicle, now) end
  if resurvey or policeChanged or plan.markerDirty then
    plan.closed = activeLanes(plan)
    setMarkers(plan, incident.scene, plan.closed)
    for _, lane in ipairs(plan.closed) do
      lane.stopOffset = plan.marks[lane.id] and 32 or nil
    end
    plan.flow = trafficFlow(plan, plan.closed)
    plan.markerDirty = false
  end
  plan.counts = extensions.crashLaneControl.update(plan.control, plan.closed, dt, plan.excluded, function (id)
    extensions.crashSceneCommand.releaseTraffic(incident.scene, id)
  end, plan.flow)
end

function M.snapshot(plan)
  local result = {available = false, roadLabel = 'Crash road', auto = plan.auto, policeReady = plan.policeLabel ~= nil,
    policeLabel = plan.policeLabel, directions = {}, stopping = 0, held = 0, merging = 0, detouring = 0}
  if not plan.layout or #plan.layout.lanes == 0 then
    result.reason = 'BeamNG could not identify travel lanes at this crash. Use Game Master to place traffic equipment.'
    return result
  end
  result.available = true
  result.roadLabel = plan.layout.roadLabel or result.roadLabel
  local counts = plan.counts or {}
  local groups = {}
  result.stopping, result.held = counts.stopping or 0, counts.held or 0
  result.merging, result.detouring = counts.merging or 0, counts.detouring or 0
  local blocked = 0
  for _, lane in ipairs(plan.layout.lanes) do
    local key = tostring(lane.direction)
    if not groups[key] then
      groups[key] = {key = key, label = directionLabel(lane.forward), reverse = lane.direction < 0, lanes = {}}
      result.directions[#result.directions + 1] = groups[key]
    end
    local closed = isClosed(plan, lane)
    local count = counts.byLane and counts.byLane[lane.id] or {}
    local lanes = groups[key].lanes
    lanes[#lanes + 1] = {id = lane.id, label = 'Lane ' .. lane.number, closed = closed, blocked = lane.blocked,
      held = count.held or 0, stopping = count.stopping or 0,
      merging = count.merging or 0, detouring = count.detouring or 0}
    if lane.blocked then blocked = blocked + 1 end
    result.hasClosed = result.hasClosed or closed
    result.hasOpen = result.hasOpen or not closed
  end
  result.phase = not result.hasOpen and 'Full closure'
    or result.hasClosed and 'Partial closure'
    or blocked == #plan.layout.lanes and 'All lanes obstructed'
    or blocked > 0 and 'Obstruction detected'
    or 'All lanes open'
  return result
end

function M.command(plan, incident, vehicle, now, policeLabel, data)
  if now >= plan.nextSurvey then survey(plan, incident, vehicle, now) end
  if data.action == 'automatic' and type(data.enabled) == 'boolean' then
    if data.enabled and not plan.auto then plan.manual = {} end
    plan.auto = data.enabled
  elseif (data.action == 'lane' or data.action == 'all') and type(data.closed) == 'boolean' then
    local found = false
    for _, lane in ipairs(plan.layout and plan.layout.lanes or {}) do
      if data.action == 'all' or lane.id == data.laneId then
        plan.manual[lane.id] = data.closed
        found = true
      end
    end
    if not found then return 'Travel lanes could not be confirmed at this location.' end
  else
    return 'Unknown traffic control command.'
  end
  plan.markerDirty = true
  M.step(plan, incident, vehicle, now, 0, policeLabel)
  return true
end

function M.release(plan)
  extensions.crashLaneControl.clear(plan.control)
  plan.counts = nil
  plan.flow = nil
end

return M
