-- Register contacts from BeamNG's vehicle tracking even when a traffic vehicle
-- does not run the Injury Pro vehicle extension.
local M = {}
local playerId
local history = {}
local empty = {}

function M.reset()
  playerId = nil
  history = {}
end

function M.forget(id)
  history[id] = nil
end

function M.update(id, tracked, dt, onContact)
  if id ~= playerId then
    M.reset()
    playerId = id
  end
  if not id or not tracked then return end
  local player = tracked[id]
  local playerContacts = player and player.objectCollisions or empty
  for otherId, touching in pairs(playerContacts) do
    if otherId ~= id and touching == 1 and not history[otherId] then history[otherId] = {} end
  end
  for otherId, entry in pairs(tracked) do
    if otherId ~= id and not history[otherId] and (entry.vel or entry.objectCollisions and entry.objectCollisions[id] == 1) then
      history[otherId] = {}
    end
  end
  for otherId, sample in pairs(history) do
    local entry = tracked[otherId]
    local touching = playerContacts[otherId] == 1
      or entry and entry.objectCollisions and entry.objectCollisions[id] == 1
    if touching and not sample.touching and not sample.contact then
      sample.contact = {elapsed = 0, x = sample.x, y = sample.y, z = sample.z}
    end
    local velocity = entry and entry.vel
    local contact = sample.contact
    if contact then
      contact.elapsed = contact.elapsed + dt
      if contact.x and velocity then
        local x, y, z = velocity.x - contact.x, velocity.y - contact.y, velocity.z - contact.z
        local deltaV = math.sqrt(x*x + y*y + z*z)
        contact.deltaV = math.min(100, math.max(contact.deltaV or 0, deltaV))
      end
      -- Give the vehicle recorder a chance to supply the higher-resolution sample.
      if contact.elapsed >= 0.55 then
        sample.contact = nil
        onContact(otherId, contact.deltaV)
      end
    end
    sample.touching = touching
    if velocity then sample.x, sample.y, sample.z = velocity.x, velocity.y, velocity.z
    else sample.x, sample.y, sample.z = nil, nil, nil end
    if not entry and not touching and not sample.contact then history[otherId] = nil end
  end
end

return M
