local coords = {}
local vector = {}
vector.__index = vector
function vector.__sub(a, b)
  return setmetatable({x = a.x - b.x, y = a.y - b.y, z = a.z - b.z}, vector)
end
function vector:dot(other) return self.x*other.x + self.y*other.y + self.z*other.z end

local function point(x, y, z)
  return setmetatable({x = x, y = y, z = z or 0}, vector)
end

for id, xy in pairs({
  a = {0, 0}, b = {35, 0}, c = {95, 0}, d = {150, 0}, e = {190, 0},
  exit = {35, 43}, side = {150, 43}, north = {35, 158}, beyond = {35, 204},
  private = {80, 33}, wrong = {50, -30},
}) do
  coords[id] = point(xy[1], xy[2])
end

local closure = {id = 'eastbound:1', center = point(80, 0), station = 80, width = 4, path = {}}
local function section(first, last)
  closure.path[#closure.path + 1] = {from = first, to = last, forward = point(1, 0),
    station = coords[first].x, startPos = coords[first], length = coords[last].x - coords[first].x,
    up = point(0, 0, 1)}
end
section('b', 'c')
section('a', 'b')
section('c', 'd')
section('d', 'e')

local graph
local function road(first, last, options)
  options = options or {}
  graph[first], graph[last] = graph[first] or {}, graph[last] or {}
  local edge = {inNode = first, lanes = options.lanes or '+-', drivability = options.drivability or 1,
    gated = options.gated or 0, oneWay = options.oneWay or false, inPos = coords[first], outPos = coords[last]}
  graph[first][last], graph[last][first] = edge, edge
end

local function layout(diversion)
  graph = {}
  road('a', 'b')
  road('b', 'c')
  road('c', 'd')
  road('d', 'e')
  road('b', 'exit')
  road('exit', 'side')
  road('side', 'd')
  -- These would shorten the bypass if private or wrong-way roads were allowed.
  road('b', 'private', {gated = 10000})
  road('private', 'd')
  road('wrong', 'b', {lanes = '+', oneWay = true})
  road('wrong', 'd')
  if diversion then
    road('exit', 'north')
    road('north', 'beyond')
  end
end

map = {getGraphpath = function() return {graph = graph, positions = coords} end,
  findClosestRoad = function(pos)
    if pos.x <= 35 then return 'a', 'b' end
    return 'b', 'c'
  end}
local planner = dofile('src/crashTrafficDetour.lua')
local function find(pos, heading)
  return planner.find(closure, pos or point(10, 0), heading or point(1, 0), 10, {closure})
end

layout(false)
local bypass = assert(find())
assert(bypass.kind == 'rejoin' and bypass.junction == 'b' and bypass.destination == 'e')
assert(bypass.position == coords.e)
assert(table.concat(bypass.waypoints, ',') == 'a,b,exit,side,d,e')
assert(bypass.length == 266, 'Compute travel distance from the car, not from the start of its road link')
assert(not find(point(30, 0)), 'The vehicle needs room ahead to take the branch')
assert(not find(point(10, 0), point(-1, 0)), 'Do not reroute the opposing direction')
assert(not find(point(10, 0, 8)), 'Do not use the graph for a different level of the road')
assert(not find(point(65, 0)), 'Do not turn around by reversing on the blocked approach')

layout(false)
graph.side.d, graph.d.side = nil, nil
assert(not find(), 'A mapped dead-end branch does not provide a detour')

layout(true)
graph.side.d, graph.d.side = nil, nil
local outbound = assert(find())
assert(outbound.kind == 'diversion' and outbound.destination == 'beyond')
assert(table.concat(outbound.waypoints, ',') == 'a,b,exit,north,beyond')

layout(false)
graph.exit.b.lanes, graph.exit.b.inNode, graph.exit.b.oneWay = '+', 'exit', true
assert(not find(), 'A one-way inbound branch must not become an outbound route')

layout(false)
local secondClosure = {id = 'crossroad', center = point(120, 43), station = 0, width = 4, path = {}}
assert(not planner.find(closure, point(10, 0), point(1, 0), 10, {closure, secondClosure}),
  'Do not send vehicles through another closure on the bypass')

layout(false)
local cache = {}
assert(planner.find(closure, point(10, 0), point(1, 0), 10, {closure}, cache))
local surveyedPlan = cache.lanes[closure.id]
assert(planner.find(closure, point(12, 0), point(1, 0), 10, {closure}, cache))
assert(cache.lanes[closure.id] == surveyedPlan, 'Reuse a route search after an equivalent scene survey')
graph.exit.side.gated = 10000
assert(not planner.find(closure, point(10, 0), point(1, 0), 10, {closure}, cache),
  'Check a cached bypass against newly gated roads')

print('PASS legal explicit detours, downstream rejoin, outbound fallback, and closure exclusion.')
