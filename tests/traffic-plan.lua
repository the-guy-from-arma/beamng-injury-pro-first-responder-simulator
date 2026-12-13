local calls, nextMarker = {}, 100
local laneOne = {id = 'east:1', number = 1, direction = 1, forward = {x = 1, y = 0}, blocked = true}
local laneTwo = {id = 'east:2', number = 2, direction = 1, forward = {x = 1, y = 0}, blocked = false}
local laneThree = {id = 'west:1', number = 3, direction = -1, forward = {x = -1, y = 0}, blocked = false}
local position = {distance = function() return 0 end}
local model = {lanes = {laneOne, laneTwo, laneThree}}
function vec3(value) return value end
function getObjectByID(id)
  assert(id == 11)
  return {getActive = function() return true end}
end
extensions = {
  crashLaneGeometry = {
    detect = function(anchor, wrecks)
      assert(anchor == position and #wrecks == 2, 'Player and confirmed involved vehicle are surveyed')
      return model
    end,
    pointUpstream = function(_, distance)
      assert(distance == 26)
      return position, {}, {}, 3.5
    end,
    adjacentOpenLane = function(lane, lanes, closed)
      assert(lane == laneOne and lanes == model.lanes and closed[laneOne.id] and not closed[laneTwo.id])
      return laneTwo
    end
  },
  crashLaneControl = {
    new = function(tag) return {tag = tag} end,
    update = function(_, lanes, _, excluded, _, flow)
      assert(excluded[10] and excluded[11] and excluded[12] and excluded[13],
        'Player, involved vehicles, and responders are not controlled')
      calls.lanes = {}
      calls.flow = flow
      for _, lane in ipairs(lanes) do calls.lanes[#calls.lanes + 1] = lane.id end
      return {held = #lanes, stopping = 0, byLane = {}}
    end,
    clear = function() calls.cleared = true end
  },
  crashSceneCommand = {
    placeLaneMarkers = function()
      nextMarker = nextMarker + 1
      return {nextMarker}
    end,
    removeLaneMarkers = function(_, ids)
      calls.removed = ids
    end
  }
}
local traffic = dofile('src/crashTrafficPlan.lua')
local vehicle = {getPosition = function() return position end,
  getVelocity = function() return {length = function() return 0 end} end}
local incident = {vehicleId = 10, scene = {tag = 'fixture'}, vehicles = {[10] = {primary = true}, [11] = {}},
  fleet = {vehicles = {police = {id = 12}}, protectedVehicles = {[13] = true}}}
local plan = traffic.new(incident.scene)
traffic.step(plan, incident, vehicle, 1, .1)
local view = traffic.snapshot(plan)
assert(view.available and not view.hasClosed and #view.directions == 2)
assert(view.directions[1].lanes[1].blocked and view.directions[2].label == 'Westbound')
assert(#calls.lanes == 0 and next(plan.marks) == nil, 'Police must stage before automatically closing travel lanes')
traffic.step(plan, incident, vehicle, 2, .1, 'Police 1')
assert(#calls.lanes == 1 and calls.lanes[1] == 'east:1' and plan.marks['east:1'])
assert(calls.flow.merges[laneOne.id] == laneTwo and not next(calls.flow.diversions))
assert(traffic.snapshot(plan).held == 1)
assert(traffic.command(plan, incident, vehicle, 2, 'Police 1', {action = 'lane', laneId = 'east:1', closed = false}))
assert(#calls.lanes == 0 and calls.removed and not next(plan.marks), 'Manual opening releases automatically closed traffic and removes markers')
assert(traffic.command(plan, incident, vehicle, 3, 'Police 1', {action = 'all', closed = true}))
view = traffic.snapshot(plan)
assert(#calls.lanes == 3 and view.phase == 'Full closure' and not view.hasOpen and view.hasClosed)
assert(not next(calls.flow.merges) and calls.flow.diversions[laneOne.id] and calls.flow.diversions[laneThree.id])
assert(traffic.command(plan, incident, vehicle, 3, 'Police 1', {action = 'all', closed = false}))
assert(not traffic.snapshot(plan).hasClosed and #calls.lanes == 0)
assert(type(traffic.command(plan, incident, vehicle, 3, 'Police 1', {action = 'lane', laneId = 'unknown', closed = true})) == 'string')
traffic.release(plan)
assert(calls.cleared)
model = nil
traffic.step(plan, incident, vehicle, 4, .1, 'Police 1')
assert(not traffic.snapshot(plan).available and #calls.lanes == 0)
print('Traffic plan passed incident survey, police closures and markers, manual reopen, all lanes, and unmapped-road checks.')
