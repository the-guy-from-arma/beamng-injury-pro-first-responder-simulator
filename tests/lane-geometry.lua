local Vector = {}
Vector.__index = Vector
function vec3(x, y, z) return setmetatable({x = x, y = y, z = z}, Vector) end
function Vector.__add(a, b) return vec3(a.x + b.x, a.y + b.y, a.z + b.z) end
function Vector.__sub(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
function Vector.__mul(a, scale) return vec3(a.x * scale, a.y * scale, a.z * scale) end
function Vector:dot(b) return self.x * b.x + self.y * b.y + self.z * b.z end
function Vector:length() return math.sqrt(self:dot(self)) end
function Vector:normalized() return self:length() > 0 and self * (1 / self:length()) or self end
function Vector:cross(b)
  return vec3(self.y * b.z - self.z * b.y, self.z * b.x - self.x * b.z, self.x * b.y - self.y * b.x)
end

function overlapsOBB_OBB(centerA, ax, ay, az, centerB, bx, by, bz)
  local delta = centerA - centerB
  for _, axis in ipairs({ax, ay, az, bx, by, bz}) do
    local radius = 0
    for _, edge in ipairs({ax, ay, az, bx, by, bz}) do radius = radius + math.abs(axis:dot(edge)) end
    if math.abs(axis:dot(delta)) > radius then return false end
  end
  return true
end

local nodes, edges, graph = {}, {}, {}
local east, north, up = vec3(1, 0, 0), vec3(0, 1, 0), vec3(0, 0, 1)
local function node(id, x, y, z, radius)
  nodes[id] = {pos = vec3(x, y, z), radius = radius, links = {}, normal = up}
  graph[id] = {}
end
local function edge(first, last, layout)
  local link = {inNode = first, outNode = last, lanes = layout, drivability = 1}
  -- BeamNG's finalized map stores each edge only on its outNode. Its public graph is bidirectional.
  nodes[last].links[first] = link
  graph[first][last], graph[last][first] = link, link
  edges[#edges + 1] = link
  return link
end

map = {getMap = function() return {nodes = nodes} end, getGraphpath = function() return {graph = graph} end,
  findClosestRoad = function(point, radius)
  local best, distance = nil, radius
  for _, link in ipairs(edges) do
    local startPos, endPos = nodes[link.inNode].pos, nodes[link.outNode].pos
    local span = endPos - startPos
    local t = math.max(0, math.min(1, span:dot(point - startPos) / span:dot(span)))
    local d = (point - (startPos + span * t)):length()
    if d < distance then best, distance = link, d end
  end
  if best then return best.outNode, best.inNode, distance end
end}

local function wreck(x, y, z, heading, length, width)
  local axis = {[0] = heading, [1] = heading:cross(up), [2] = up}
  return {getActive = function() return true end, getSpawnWorldOOBB = function()
    return {getCenter = function() return vec3(x, y, z) end, getAxis = function(_, index) return axis[index] end,
      getHalfExtents = function() return vec3(length * .5, width * .5, .7) end}
  end}
end

local function close(a, b)
  assert(math.abs(a - b) < .001, tostring(a) .. ' expected ' .. tostring(b))
end

node('west', -110, 0, 0, 8)
node('a', 0, 0, 0, 8)
node('b', 60, 0, 0, 8)
node('east', 110, 0, 0, 8)
edge('west', 'a', '--++')
local current = edge('a', 'b', '--++')
edge('b', 'east', '--++')
node('upperA', -100, 0, 8, 8)
node('upperB', 100, 0, 8, 8)
edge('upperA', 'upperB', '++++')

local geometry = dofile('src/crashLaneGeometry.lua')
local site = vec3(30, 0, 0)
local model = assert(geometry.detect(site, {wreck(30, -6, .7, east, 4, 2), wreck(30, 6, 8.7, east, 4, 2)}))
assert(not model.oneWay and #model.lanes == 4 and model.blockedCount == 1 and model.openCount == 3)
assert(model.lanes[1].direction == -1 and not model.lanes[1].blocked)
assert(model.lanes[3].direction == 1 and not model.lanes[3].blocked)
local lane = model.lanes[4]
assert(lane.blocked and lane.forward:dot(east) > .99)
close(lane.width, 4)
close(lane.center.x, 28)
close(lane.center.y, -6)
close(geometry.matchApproach(lane, vec3(-30, -6, 1), east, 150), 58)
close(geometry.matchApproach(lane, vec3(32, -6, 1), east), -4)
assert(not geometry.matchApproach(lane, vec3(35, -6, 1), east))
assert(not geometry.matchApproach(lane, vec3(-30, -6, 1), east, 40))
assert(not geometry.matchApproach(lane, vec3(20, -2, 1), east), 'An open lane cannot inherit the closure')
assert(not geometry.matchApproach(lane, vec3(20, -6, 1), east * -1), 'Opposing traffic is not approaching the closure')
assert(not geometry.matchApproach(lane, vec3(20, -6, 8), east), 'The road above the tunnel stays open')
local cone, forward, right, width = geometry.pointUpstream(lane, 40)
close(cone.x, -12)
close(cone.y, -6)
close(cone.z, 0)
close(width, 4)
assert(forward:dot(east) > .99 and right:dot(north) < -.99)
local openLane = assert(geometry.adjacentOpenLane(lane, model.lanes, {[lane.id] = true}))
assert(openLane == model.lanes[3])
assert(not geometry.adjacentOpenLane(lane, model.lanes, {[openLane.id] = true}), 'Manually closed lanes are unavailable')
local waypoint, heading, mergeWidth, displacement = geometry.mergeWaypoint(lane, openLane, 30, 10)
close(waypoint.x, 8)
close(waypoint.y, -2)
close(mergeWidth, 4)
close(displacement, -4)
assert(heading:dot(east) > .99)
local clearanceOrigin = assert(geometry.mergeWaypoint(lane, openLane, 30, 0))
close(clearanceOrigin.x, -2)
close(clearanceOrigin.y, -2)
assert(not geometry.mergeWaypoint(lane, openLane, 20, 20), 'Finish merging before the obstruction')
assert(not geometry.mergeWaypoint(lane, model.lanes[2], 30, 10), 'Do not merge into opposing traffic')

model = assert(geometry.detect(site, {wreck(30, -4, .7, north, 5, 2)}))
assert(model.blockedCount == 2 and model.lanes[3].blocked and model.lanes[4].blocked)
assert(not geometry.adjacentOpenLane(model.lanes[3], model.lanes), 'Blocked and opposing lanes cannot receive a merge')
model = assert(geometry.detect(site, {wreck(30, -2, .7, east, 4, 2)}))
lane = model.lanes[3]
openLane = assert(geometry.adjacentOpenLane(lane, model.lanes))
assert(openLane == model.lanes[4])
waypoint, heading, mergeWidth, displacement = geometry.mergeWaypoint(lane, openLane, 30, 10)
close(waypoint.y, -6)
close(displacement, 4)
model = assert(geometry.detect(site, {wreck(30, 10, .7, east, 4, 2)}))
assert(model.blockedCount == 0 and model.openCount == 4, 'A nearby off-road wreck does not block lanes')
model = assert(geometry.detect(site, {wreck(30, 6, .7, east * -1, 4, 2)}))
lane = model.lanes[1]
assert(lane.blocked and lane.forward:dot(east) < -.99)
close(geometry.matchApproach(lane, vec3(80, 6, 1), east * -1), 48)
close(geometry.pointUpstream(lane, 40).x, 72)
openLane = assert(geometry.adjacentOpenLane(lane, model.lanes))
waypoint, heading, mergeWidth, displacement = geometry.mergeWaypoint(lane, openLane, 36, 16)
close(waypoint.x, 52)
close(waypoint.y, 2)
close(displacement, -4)
assert(heading:dot(east) < -.99)

node('fork', -100, 6, 0, 8)
edge('fork', 'a', '--++')
model = assert(geometry.detect(site, {wreck(30, -6, .7, east, 4, 2)}))
lane = model.lanes[4]
assert(not geometry.pointUpstream(lane, 40), 'Do not place a cone upstream across an ambiguous fork')
assert(not geometry.matchApproach(lane, vec3(-40, -6, 1), east), 'Do not stop traffic across an ambiguous fork')
assert(not geometry.mergeWaypoint(lane, model.lanes[3], 40, 22), 'Merges cannot start on an ambiguous branch')

current.lanes = '+0++'
model = assert(geometry.detect(site, {}))
assert(model.oneWay and model.openCount == 3 and model.lanes[2].number == 3, 'Non-driving space is not counted as a lane')
assert(not geometry.adjacentOpenLane(model.lanes[1], model.lanes), 'Do not cross a median or other non-driving space')
assert(not geometry.detect(vec3(30, 13, 0), {}), 'Off-road scenes have no known lane layout')
assert(not geometry.detect(vec3(120, 0, 0), {}), 'A position past the end of a road is not on a lane')
current.lanes = nil
assert(not geometry.detect(site, {}), 'Missing native lane data is unknown')
print('PASS native lane geometry, opposing traffic, elevation, branches, cone placement and adjacent lane merges.')
