--!strict
-- The places of the High Risk experience (Roblox universe 10770990096, "plains"):
--   HUB      the start place ("High Risk"): UI only, where every player lands and picks where to go
--   SANDBOX  the live weather world (default.project.json)
--   LAB      the Sounding Lab (soundinglab.project.json): solo servers
-- A player is sent between them by TeleportService. In Studio a teleport cannot leave the place, so `go` says so
-- instead of failing quietly.

local RunService = game:GetService("RunService")
local TeleportService = game:GetService("TeleportService")

local Places = {}

Places.UNIVERSE = 10770990096
Places.HUB = 93313860341633
Places.SANDBOX = 88212262030704
Places.LAB = 123709072243125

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
