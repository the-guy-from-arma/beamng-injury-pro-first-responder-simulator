local M = {}
local maxApproach = 200
local maxDetour = 1600
local maxSearchNodes = 260
local clearance = 36
local departureDistance = 135
local branchCache = setmetatable({}, {__mode = 'k'})

local function connects(section, first, last)
  return section.from == first and section.to == last or section.from == last and section.to == first
end

local function markEdge(edges, first, last)
  edges[first] = edges[first] or {}
  edges[last] = edges[last] or {}
  edges[first][last], edges[last][first] = true, true
end

local function blockedEdge(edges, first, last)
  return edges[first] and edges[first][last]
end

local function horizontalDirection(a, b)
  local x, y = b.x - a.x, b.y - a.y
  local length = math.sqrt(x*x + y*y)
  if length < .1 then return end
  return x / length, y / length
end

local function approachSection(path, position, heading, first, last)
  for index, section in ipairs(path) do
    if connects(section, first, last) and section.forward:dot(heading) >= .7 then
      local delta = position - section.startPos
      local along = section.forward:dot(delta)
      if along >= 0 and along <= section.length and math.abs(section.up:dot(delta)) <= 2.4 then
        return index, section.station + along
      end
    end
  end
end

local function distanceSquared(a, b)
  local x, y = b.x - a.x, b.y - a.y
  return x*x + y*y
end

local function intersectsClosure(a, b, lane)
  local center = lane.center
  local x, y = b.x - a.x, b.y - a.y
  local length = x*x + y*y
  if length < .1 then return false end
  local t = math.max(0, math.min(1, ((center.x - a.x)*x + (center.y - a.y)*y) / length))
  local dx, dy = center.x - (a.x + t*x), center.y - (a.y + t*y)
  return dx*dx + dy*dy < math.max(7, (lane.width or 4) * 1.2)^2
    and math.abs(center.z - (a.z + (b.z - a.z)*t)) < 3
end

local function legalEdge(plan, first, last)
  local edge = plan.graph[first] and plan.graph[first][last]
  if not edge or blockedEdge(plan.forbidden, first, last) or (edge.drivability or 0) < .25
      or edge.gated and edge.gated ~= 0 or type(edge.lanes) ~= 'string'
      or edge.lanes:find('[^+%-0]') then return end
  local forward = edge.inNode == first
  if not forward and (edge.inNode ~= last or edge.oneWay) then return end
  if not edge.lanes:find(forward and '+' or '-', 1, true) then return end
  local a = forward and (edge.inPos or plan.positions[first]) or (edge.outPos or plan.positions[first])
  local b = forward and (edge.outPos or plan.positions[last]) or (edge.inPos or plan.positions[last])
  if not a or not b then return end
  local x, y = horizontalDirection(a, b)
  if not x then return end
  for _, lane in ipairs(plan.closures) do
    if intersectsClosure(a, b, lane) then return end
  end
  return x, y, math.sqrt(distanceSquared(a, b) + (b.z - a.z)^2)
end

local function availableEdge(plan, first, last)
  plan.edges[first] = plan.edges[first] or {}
  local entry = plan.edges[first][last]
  if entry == nil then
    local x, y, length = legalEdge(plan, first, last)
    entry = x and {x = x, y = y, length = length} or false
    plan.edges[first][last] = entry
  end
  return entry
end

local function newPlan(graph, lane, closures, positions)
  local plan = {graph = graph, positions = positions, closures = {},
    route = {}, forbidden = {}, downstream = {}, edges = {}, detours = {}}
  for _, closed in ipairs(closures) do
    plan.closures[#plan.closures + 1] = {center = closed.center, width = closed.width}
    for _, section in ipairs(closed.path) do
      local stop = closed.station - math.max(12, closed.stopOffset or 0)
      if section.station < closed.station + clearance and section.station + section.length > stop then
        markEdge(plan.forbidden, section.from, section.to)
      end
    end
  end
  for _, section in ipairs(lane.path) do
    plan.route[#plan.route + 1] = section
    if section.station + section.length >= lane.station + clearance then
      plan.downstream[section.to] = section.forward
    end
  end
  table.sort(plan.route, function(a, b) return a.station < b.station end)
  return plan
end

local function nextRoad(plan, node, previous, previousDir, requiredDirection, center, avoid)
  local result, alignment
  for nextNode in pairs(plan.graph[node] or {}) do
    if nextNode ~= previous and not avoid[nextNode] then
      local edge = availableEdge(plan, node, nextNode)
      local continuation = edge and (not requiredDirection
        or edge.x * requiredDirection.x + edge.y * requiredDirection.y >= .82)
      local nextPosition = plan.positions[nextNode]
      if continuation and nextPosition and (not center
          or distanceSquared(nextPosition, center) > distanceSquared(plan.positions[node], center)) then
        local dot = edge.x * previousDir.x + edge.y * previousDir.y
        if dot > -.5 and (not alignment or dot > alignment) then result, alignment = nextNode, dot end
      end
    end
  end
  return result
end

local function traceRoute(junction, distances, node, last, kind)
  local reverse = {last}
  while node do
    if node == last then return end
    reverse[#reverse + 1] = node
    if node == junction then
      local path = {}
      for index = #reverse, 1, -1 do path[#path + 1] = reverse[index] end
      return {nodes = path, kind = kind}
    end
    node = distances[node].previous
  end
end

local function findBranch(plan, section, nextSection, lane, approachNodes)
  local junction = section.to
  if not plan.graph[junction] or not plan.positions[junction] then return end
  local distances = {}
  local pending = {}
  local diversion

  for node in pairs(plan.graph[junction]) do
    if node ~= section.from and node ~= (nextSection and nextSection.to) and not approachNodes[node] then
      local edge = availableEdge(plan, junction, node)
      if edge and edge.x * section.forward.x + edge.y * section.forward.y > -.5 then
        distances[node] = {previous = junction, cost = edge.length, edge = edge}
        pending[#pending + 1] = node
      end
    end
  end

  for _ = 1, maxSearchNodes do
    if #pending == 0 then break end
    local closest = 1
    for index = 2, #pending do
      if distances[pending[index]].cost < distances[pending[closest]].cost then closest = index end
    end
    local node = pending[closest]
    pending[closest] = pending[#pending]
    pending[#pending] = nil
    local sample = distances[node]
    if sample.cost > maxDetour then break end
    local requiredDirection = plan.downstream[node]
    if requiredDirection then
      local following = nextRoad(plan, node, sample.previous, sample.edge, requiredDirection, nil, approachNodes)
      local route = following and traceRoute(junction, distances, node, following, 'rejoin')
      if route then return route end
    elseif not diversion and distanceSquared(plan.positions[node], lane.center) >= departureDistance^2 then
      local following = nextRoad(plan, node, sample.previous, sample.edge, nil, lane.center, approachNodes)
      if following then
        diversion = traceRoute(junction, distances, node, following, 'diversion')
      end
    end

    for child in pairs(plan.graph[node] or {}) do
      if child ~= junction and child ~= sample.previous and not approachNodes[child] then
        local edge = availableEdge(plan, node, child)
        if edge then
          local dot = edge.x * sample.edge.x + edge.y * sample.edge.y
          local cost = sample.cost + edge.length + 9 * (1 - dot)
          local existing = distances[child]
          if dot > -.5 and cost <= maxDetour and (not existing or cost < existing.cost) then
            if not existing then pending[#pending + 1] = child end
            distances[child] = {previous = node, cost = cost, edge = edge}
          end
        end
      end
    end
  end
  return diversion
end

local function revision(closures)
  local keys = {}
  for index, lane in ipairs(closures) do
    keys[index] = string.format('%s:%.3f:%.1f:%.3f:%.3f:%.3f', lane.id, lane.station, lane.stopOffset or 0,
      lane.center.x, lane.center.y, lane.center.z)
  end
  return table.concat(keys, '|')
end

local function verifiedLength(plan, waypoints, initialDistance)
  local length = -initialDistance
  for index = 2, #waypoints do
    -- Validate against the current graph, even if the branch was memoized
    -- before a gate or a private-road flag changed.
    local _, _, segment = legalEdge(plan, waypoints[index - 1], waypoints[index])
    if not segment then return end
    length = length + segment
  end
  return length
end

function M.find(lane, position, heading, speed, closedLanes, cache)
  if not lane or not position or not heading or not map then return end
  local native = map.getGraphpath and map.getGraphpath()
  if not native or not native.graph or not native.positions then return end
  local first, last = map.findClosestRoad(position, 25)
  if not first or not last then return end

  local closures = closedLanes or {lane}
  local scope = closedLanes or lane
  local memory = cache or branchCache[scope]
  if not memory then
    memory = {}
    branchCache[scope] = memory
  end
  local roadMap = map.getMap and map.getMap()
  local graphSerial = roadMap and roadMap.buildSerial
  local generation = revision(closures)
  if memory.graph ~= native.graph or memory.graphSerial ~= graphSerial or memory.generation ~= generation then
    memory.graph, memory.graphSerial, memory.generation = native.graph, graphSerial, generation
    memory.lanes = {}
  end
  local plan = memory.lanes[lane.id]
  if not plan then
    plan = newPlan(native.graph, lane, closures, native.positions)
    memory.lanes[lane.id] = plan
  end
  local start, station = approachSection(plan.route, position, heading, first, last)
  if not start or lane.station - station > maxApproach then return end

  local stop = lane.station - math.max(12, lane.stopOffset or 0)
  local minDistance = math.max(10, (speed or 0) * 1.25)
  local approachNodes = {}
  local prefix = {plan.route[start].from}
  -- Exclude the original approach from every alternative, even at junctions
  -- farther ahead. This keeps the route from looping back into its own queue.
  for _, section in ipairs(plan.route) do
    if section.station < stop then approachNodes[section.from] = true end
  end
  local diversion
  for index = start, #plan.route do
    local section = plan.route[index]
    local junctionStation = section.station + section.length
    if junctionStation > stop - 5 or not availableEdge(plan, section.from, section.to) then break end
    prefix[#prefix + 1] = section.to
    if junctionStation >= station + minDistance then
      local branch = plan.detours[section.to]
      if branch == nil then
        branch = findBranch(plan, section, plan.route[index + 1], lane, approachNodes) or false
        plan.detours[section.to] = branch
      end
      if branch then
        local waypoints = {}
        for _, id in ipairs(prefix) do waypoints[#waypoints + 1] = id end
        for offset = 2, #branch.nodes do waypoints[#waypoints + 1] = branch.nodes[offset] end
        local destination = waypoints[#waypoints]
        local length = verifiedLength(plan, waypoints, station - plan.route[start].station)
        if length and length > 0 then
          local result = {waypoints = waypoints, junction = section.to, destination = destination,
            position = native.positions[destination], kind = branch.kind, length = length}
          if branch.kind == 'rejoin' then return result end
          diversion = diversion or result
        else
          -- The next approaching vehicle can retry routing around the change.
          memory.lanes[lane.id] = nil
        end
      end
    end
  end
  return diversion
end

return M
