--!strict
--[[
	(2026-11-30) The High Risk hub's server (the experience's start place, Shared/Places HUB): sends a player on to
	the Sandbox (the shared live world: an ordinary public server, so players meet) or the Sounding Lab (a reserved
	server of their own: the lab's storms are per player, so it runs solo).

	The hub is not on the game's boilerplate (it has no Network module), so it keeps one plain RemoteEvent:
	  HubTravel  client -> server  (destination: "sandbox" | "lab")
	             server -> client  (message: string) when a teleport could not start
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TeleportService = game:GetService("TeleportService")

local Places = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("Places")) :: any

local travel = Instance.new("RemoteEvent")
travel.Name = "HubTravel"
travel.Parent = ReplicatedStorage

local COOLDOWN = 4 -- s per player: a teleport takes a few seconds to start
local last: { [Player]: number } = {}

travel.OnServerEvent:Connect(function(player: Player, destination: any)
	local now = os.clock()
	if last[player] and now - last[player] < COOLDOWN then
		return
	end
	last[player] = now
	local placeId = if destination == "sandbox" then Places.SANDBOX elseif destination == "lab" then Places.LAB else nil
	if not placeId then
		return
	end
	if RunService:IsStudio() then
		travel:FireClient(player, "Teleports only work in a live server (not in Studio).")
		return
	end
	local options = Instance.new("TeleportOptions")
	options.ShouldReserveServer = destination == "lab"
	local ok, err = pcall(function()
		TeleportService:TeleportAsync(placeId, { player }, options)
	end)
	if not ok then
		warn("[Hub] teleport to " .. tostring(destination) .. " failed: " .. tostring(err))
		travel:FireClient(player, "Couldn't start the teleport. Try again in a moment.")
	end
end)

TeleportService.TeleportInitFailed:Connect(function(player: Player, result: Enum.TeleportResult, message: string)
	warn("[Hub] teleport failed for " .. player.Name .. ": " .. result.Name .. " " .. message)
	travel:FireClient(player, "The teleport failed (" .. result.Name .. "). Try again.")
	last[player] = nil
end)

Players.PlayerRemoving:Connect(function(player: Player)
	last[player] = nil
end)
