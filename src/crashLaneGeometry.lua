local M = {}
local sceneRadius, approachRange = 45, 200
local floorClearance, laneHeight = .25, 2.35
local roadSearch = 32

local function readSection(nodes, adjacency, first, last)
  local a, b = nodes[first], nodes[last]
  if not a or not b then return end
  local link = adjacency and adjacency[first] and adjacency[first][last]
    or a.links and a.links[last] or b.links and b.links[first]
  if not link or (link.drivability or 0) < .25 or type(link.lanes) ~= 'string'
    or not link.lanes:find('[+%-]') or link.lanes:find('[^+%-0]') then return end
  if link.inNode == last then
    first, last, a, b = last, first, b, a
  elseif link.inNode ~= first then
    return
  end
  local startPos, endPos = link.inPos or a.pos, link.outPos or b.pos
  local fromRadius, toRadius = link.inRadius or a.radius, link.outRadius or b.radius
  if not startPos or not endPos or not fromRadius or not toRadius or fromRadius <= 0 or toRadius <= 0 then return end
  local span = endPos - startPos
  local length = span:length()
  if length < .5 then return end
  local forward = span * (1 / length)
  local right = forward:cross(a.normal or vec3(0, 0, 1)):normalized()
  if right:length() < .5 then return end
  return {key = tostring(first) .. '>' .. tostring(last), from = first, to = last,
    startPos = startPos, endPos = endPos, length = length, forward = forward, right = right,
    up = right:cross(forward), fromRadius = fromRadius, toRadius = toRadius, layout = link.lanes}
end

local function reverseSection(section)
  return {key = section.key, from = section.to, to = section.from, startPos = section.endPos,
    endPos = section.startPos, length = section.length, forward = section.forward * -1,
    right = section.right * -1, up = section.up, fromRadius = section.toRadius, toRadius = section.fromRadius,
    layout = section.layout:reverse():gsub('[+%-]', {['+'] = '-', ['-'] = '+'})}
end

local function radiusAt(section, meters)
  return section.fromRadius + (section.toRadius - section.fromRadius) * meters / section.length
end

local function laneAt(section, number, meters)
  local count = #section.layout
  local width = radiusAt(section, meters) * 2 / count
  local offset = (number - (count + 1) * .5) * width
  return offset, width
end

local function worldLane(section, number, meters)
  local offset, width = laneAt(section, number, meters)
  return section.startPos + section.forward * meters + section.right * offset, width
end

local function closestRoad(position)
  if not map or not map.findClosestRoad then return end
  return map.findClosestRoad(position, roadSearch)
end

local function sectionMatches(section, position)
  local first, last = closestRoad(position)
  return (first == section.from and last == section.to) or (first == section.to and last == section.from)
end

local function continuation(nodes, adjacency, previous, upstream)
  local junction = upstream and previous.from or previous.to
  local oldNode = upstream and previous.to or previous.from
  local result
  -- The map node holds only links that enter it. Graphpath keeps both ends of each edge.
  local neighbors = adjacency and adjacency[junction]
  if not neighbors then return end
  for nextNode in pairs(neighbors) do
    if nextNode ~= oldNode then
      local candidate = readSection(nodes, adjacency, junction, nextNode)
      if candidate then
        if candidate.from ~= (upstream and nextNode or junction) then candidate = reverseSection(candidate) end
        if candidate.layout == previous.layout and candidate.forward:dot(previous.forward) >= .94 then
          -- At a fork, we cannot tell which branch continues the wreck's lane.
          if result then return end
          result = candidate
        end
      end
    end
  end
  return result
end

local function lanePath(nodes, adjacency, root)
  local path = {root}
  local seen = {[root.key] = true}
  root.station = 0
  for _, upstream in ipairs({true, false}) do
    local section = root
    local limit = upstream and approachRange or sceneRadius
    local traversed = 0
    while traversed < limit do
      local nextSection = continuation(nodes, adjacency, section, upstream)
      if not nextSection or seen[nextSection.key] then break end
      seen[nextSection.key] = true
      nextSection.station = upstream and section.station - nextSection.length or section.station + section.length
      path[#path + 1] = nextSection
      traversed = traversed + nextSection.length
      section = nextSection
    end
  end
  return path
end

local function wreckBounds(wrecks)
  local result = {}
  for _, vehicle in ipairs(wrecks or {}) do
    if not vehicle.getActive or vehicle:getActive() then
      local box = vehicle.getSpawnWorldOOBB and vehicle:getSpawnWorldOOBB()
      if not box then return end
      local size = box:getHalfExtents()
      if not size or size.x <= 0 or size.y <= 0 or size.z <= 0 then return end
      result[#result + 1] = {center = box:getCenter(), a = box:getAxis(0) * size.x,
        b = box:getAxis(1) * size.y, c = box:getAxis(2) * size.z}
    end
  end
  return result
end

local function wreckStop(section, number, bounds, sceneStation)
  local stop
  for _, box in ipairs(bounds) do
    local forward = section.forward
    local span = math.abs(forward:dot(box.a)) + math.abs(forward:dot(box.b)) + math.abs(forward:dot(box.c))
    local along = forward:dot(box.center - section.startPos)
    local low = math.max(0, along - span, sceneStation - sceneRadius - section.station)
    local high = math.min(section.length, along + span, sceneStation + sceneRadius - section.station)
    if high - low > .05 then
      local center, width = worldLane(section, number, (low + high) * .5)
      local halfHeight = (laneHeight + floorClearance) * .5
      center = center + section.up * (halfHeight - floorClearance)
      -- Use the rotated vehicle footprint. A little boundary tolerance avoids closing a lane for an edge touch.
      if overlapsOBB_OBB(center, section.right * math.max(.1, width * .5 - .12), forward * ((high - low) * .5),
        section.up * halfHeight, box.center, box.a, box.b, box.c) then
        local station = section.station + low
        stop = stop and math.min(stop, station) or station
      end
    end
  end
  return stop
end

local function locate(lane, station)
  for _, section in ipairs(lane.path) do
    local meters = station - section.station
    if meters >= 0 and meters <= section.length then
      local position, width = worldLane(section, lane.travelIndex, meters)
      return position, section, width
    end
  end
end

function M.detect(position, wrecks)
  if not position or not map or not map.getMap or not overlapsOBB_OBB then return end
  local roadMap = map.getMap()
  local nodes = roadMap and roadMap.nodes
  local graph = map.getGraphpath and map.getGraphpath()
  local adjacency = graph and graph.graph
  local first, last = closestRoad(position)
  if not nodes or not first or not last then return end
  local section = readSection(nodes, adjacency, first, last)
  if not section then return end
  local delta = position - section.startPos
  local projection = section.forward:dot(delta)
  if projection < -.8 or projection > section.length + .8 then return end
  local along = math.max(0, math.min(section.length, projection))
  if math.abs(section.right:dot(delta)) > radiusAt(section, along) + .8
    or math.abs(section.up:dot(delta)) > 3.5 then return end
  local bounds = wreckBounds(wrecks)
  if not bounds then return end
  local model = {roadKey = section.key, oneWay = not (section.layout:find('+', 1, true)
    and section.layout:find('-', 1, true)), lanes = {}, blockedCount = 0, openCount = 0}
  local paths = {}
  local reverse = reverseSection(section)
  for number = 1, #section.layout do
    local code = section.layout:sub(number, number)
    if code ~= '0' then
      local direction = code == '+' and 1 or -1
      local root = direction == 1 and section or reverse
      paths[direction] = paths[direction] or lanePath(nodes, adjacency, root)
      local path = paths[direction]
      local travelIndex = direction == 1 and number or #section.layout + 1 - number
      local sceneStation = direction == 1 and along or section.length - along
      local stop
      for _, part in ipairs(path) do
        local station = wreckStop(part, travelIndex, bounds, sceneStation)
        if station then stop = stop and math.min(stop, station) or station end
      end
      local lane = {id = model.roadKey .. ':' .. number, number = number, direction = direction,
        roadKey = model.roadKey, blocked = stop ~= nil, station = stop or sceneStation,
        travelIndex = travelIndex, path = path}
      local contactSection
      lane.center, contactSection, lane.width = locate(lane, lane.station)
      lane.forward = contactSection.forward
      model.lanes[#model.lanes + 1] = lane
      if lane.blocked then model.blockedCount = model.blockedCount + 1
      else model.openCount = model.openCount + 1 end
    end
  end
  return model
end

function M.pointUpstream(lane, meters)
  if not lane or not meters or meters < 0 or meters > approachRange then return end
  local position, section, width = locate(lane, lane.station - meters)
  if position and sectionMatches(section, position) then return position, section.forward, section.right, width end
end

local function adjacentForMerge(fromLane, toLane)
  return fromLane and toLane and fromLane.roadKey == toLane.roadKey and fromLane.direction == toLane.direction
    and fromLane.path == toLane.path and math.abs(fromLane.number - toLane.number) == 1 and not toLane.blocked
end

function M.adjacentOpenLane(fromLane, lanes, closedIds)
  local target
  for _, lane in ipairs(lanes or {}) do
    if adjacentForMerge(fromLane, lane) and not (closedIds and closedIds[lane.id])
      and (not target or lane.travelIndex < target.travelIndex) then
      target = lane
    end
  end
  return target
end

function M.mergeWaypoint(fromLane, toLane, remaining, advance)
  if not adjacentForMerge(fromLane, toLane) or type(remaining) ~= 'number' or type(advance) ~= 'number'
    or not (advance >= 0 and advance < remaining and remaining <= approachRange) then return end
  local startStation = fromLane.station - remaining
  local start, startSection = locate(fromLane, startStation)
  if not start or not sectionMatches(startSection, start) then return end
  local targetStation = startStation + advance
  local target, targetSection, width = locate(toLane, targetStation)
  if not target or not sectionMatches(targetSection, target) then return end
  local sourceAtTarget = worldLane(targetSection, fromLane.travelIndex, targetStation - targetSection.station)
  return target, targetSection.forward, width, targetSection.right:dot(target - sourceAtTarget)
end

function M.matchApproach(lane, position, direction, range)
  if not lane or not position or not direction then return end
  local first, last = closestRoad(position)
  if not first or not last then return end
  for _, section in ipairs(lane.path) do
    if ((first == section.from and last == section.to) or (first == section.to and last == section.from))
      and section.forward:dot(direction) >= .7 then
      local delta = position - section.startPos
      local meters = section.forward:dot(delta)
      local remaining = lane.station - section.station - meters
      if meters < 0 or meters > section.length or remaining < -6 or remaining > math.min(range or approachRange, approachRange)
        or math.abs(section.up:dot(delta)) > 2.4 then return end
      local offset, width = laneAt(section, lane.travelIndex, meters)
      local lateral = section.right:dot(delta) - offset
      if lateral >= -width * .5 and lateral < width * .5 then return remaining end
    end
  end
end

return M
