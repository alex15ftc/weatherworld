--!strict
-- The places of the High Risk experience. It is published to two Roblox experiences, each with its own three
-- places; the module takes the set of the experience it runs in (game.GameId), so travel stays inside it:
--   HUB      the start place ("High Risk"): UI only, where every player lands and picks where to go
--   SANDBOX  the live weather world (default.project.json): "Open World" in the community's experience
--   LAB      the Sounding Lab with the storm lab (soundinglab.project.json): "Storm Lab" there; solo servers
-- A player is sent between them by TeleportService. In Studio a teleport cannot leave the place, so `go` says so
-- instead of failing quietly.

local RunService = game:GetService("RunService")
local TeleportService = game:GetService("TeleportService")

local Places = {}

-- universe -> its places
Places.EXPERIENCES = {
	-- the development experience ("plains")
	[10770990096] = { HUB = 93313860341633, SANDBOX = 88212262030704, LAB = 123709072243125 },
	-- the High Risk Community's experience (2026-11-30)
	[10780098182] = { HUB = 123995246687028, SANDBOX = 137354483236758, LAB = 73495838038059 },
}

-- (outside both - a local file in Studio - the development experience's ids, as before)
Places.UNIVERSE = if Places.EXPERIENCES[game.GameId] then game.GameId else 10770990096
local set = Places.EXPERIENCES[Places.UNIVERSE]
Places.HUB = set.HUB
Places.SANDBOX = set.SANDBOX
Places.LAB = set.LAB

-- Which place this is ("hub", "sandbox", "lab", or nil for a place outside the experience).
function Places.here(): string?
	local id = game.PlaceId
	return if id == Places.HUB then "hub" elseif id == Places.SANDBOX then "sandbox" elseif id == Places.LAB then "lab" else nil
end

-- From a LocalScript: sends the local player to a place. Returns nil, or why it could not.
function Places.go(placeId: number): string?
	if RunService:IsStudio() then
		return "Teleports only work in a live server (not in Studio)."
	end
	local ok, err = pcall(function()
		TeleportService:Teleport(placeId)
	end)
	return if ok then nil else tostring(err)
end

return Places
