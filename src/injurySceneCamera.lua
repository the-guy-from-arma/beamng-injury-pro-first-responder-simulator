local camera = {}
camera.__index = camera

function camera:setPosition(pos)
  self.pos:set(pos)
end

function camera:setRotation(rot)
  self.rot = rot
end

function camera:setFOV(fov)
  self.fov = fov
end

function camera:update(data)
  data.res.pos:set(self.pos)
  data.res.rot = self.rot
  data.res.fov = self.fov
  return true
end

return function(config)
  local instance = config or {}
  instance.isGlobal, instance.hidden = true, true
  instance.pos, instance.rot, instance.fov = vec3(), quat(), 57
  return setmetatable(instance, camera)
end
