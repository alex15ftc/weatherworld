--!strict
--[[
	(2026-11-28) The Sounding Lab's server side: takes a sounding a player built (SoundingLabSpawn) and hands it
	to the storm lab (Windfield.server's PlanFromSounding), which plans its next storm in it with Planner.storm -
	and keeps using it for every storm after, until a player sends nil ("Use random").

	The rows are checked here before the storm lab sees them: numbers only, pressure falling, enough levels and
	reaching high enough (Analysis.sanitize and the same limits as Parse).

	(2026-11-30) Import by code (SoundingLabImport, a RemoteFunction): a player types the code the website's
	"Send to the game" made; this server asks the engine for it (GET /api/game/v1/sounding?code=, with the
	weather_feed_key secret as the game's other feeds use it) and hands the file's text back for Parse.text. Codes
	last 30 minutes on the engine (server/ShareCodes.js).
]]

local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Analysis = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("SoundingLab"):WaitForChild("Analysis")) :: any

local function remote(name: string): RemoteEvent
	local r = ReplicatedStorage:FindFirstChild(name)
	if not r then
		r = Instance.new("RemoteEvent")
		r.Name = name
		r.Parent = ReplicatedStorage
	end
	return r :: RemoteEvent
end
local spawnRemote = remote("SoundingLabSpawn")
local statusRemote = remote("SoundingLabStatus")
local settingRemote = remote("SoundingLabSetting") -- (2026-11-30) the lab settings a player sets for the server
local importRemote = ReplicatedStorage:FindFirstChild("SoundingLabImport") :: RemoteFunction?
if not importRemote then
	local r = Instance.new("RemoteFunction")
	r.Name = "SoundingLabImport"
	r.Parent = ReplicatedStorage
	importRemote = r
end

local folder = workspace:WaitForChild("TornadoWindfield")

-- (2026-11-30, the owner) In the Lab place there is no player character and no spawn: the camera only ever
-- watches the tornado, from the storm lab's observer camera (Windfield.client: Observer on, held on by
-- ObserverLocked; F still flies it free). Characters are off before anyone joins (a solo server's player joins
-- after this runs).
do
	local placesModule = ReplicatedStorage:WaitForChild("Shared"):FindFirstChild("Places")
	local ok, Places = pcall(require, placesModule :: any)
	if ok and Places and Places.here() == "lab" then
		game:GetService("Players").CharacterAutoLoads = false
		for _, d in workspace:GetDescendants() do
			if d:IsA("SpawnLocation") then
				d:Destroy()
			end
		end
		folder:SetAttribute("Observer", true)
		folder:SetAttribute("ObserverLocked", true)
		-- (no storm until the player spawns one, and one storm each time: Windfield.server's WaitForSpawn)
		folder:SetAttribute("WaitForSpawn", true)
	end
end
local hook = folder:WaitForChild("PlanFromSounding", 30) :: BindableFunction?
if not hook then
	warn("[SoundingLab] Workspace.TornadoWindfield.PlanFromSounding not found: is Windfield.server running?")
end

local COOLDOWN = 3 -- s between spawns, per player
local last: { [Player]: number } = {}

local function clean(raw: any): ({ { number } }?, string?)
	if type(raw) ~= "table" or #raw < 8 or #raw > 300 then
		return nil, "The sounding needs 8 to 300 levels."
	end
	local rows = {}
	for _, r in raw do
		if type(r) ~= "table" then
			return nil, "Bad level."
		end
		local row = {}
		for k = 1, 5 do
			local x = r[k]
			if type(x) ~= "number" or x ~= x or math.abs(x) == math.huge then
				return nil, "Bad number in a level."
			end
			row[k] = x
		end
		table.insert(rows, row)
	end
	rows = Analysis.sanitize(rows)
	if #rows < 8 then
		return nil, "Too few usable levels."
	end
	if rows[#rows][1] > 300 then
		return nil, "The sounding must reach 300 hPa or higher."
	end
	return rows, nil
end

spawnRemote.OnServerEvent:Connect(function(player: Player, raw: any, efRaw: any)
	local now = os.clock()
	if last[player] and now - last[player] < COOLDOWN then
		statusRemote:FireClient(player, "Wait a moment before spawning again.")
		return
	end
	last[player] = now
	if not hook then
		statusRemote:FireClient(player, "The storm lab isn't running in this place.")
		return
	end
	local ef = if type(efRaw) == "number" and efRaw == efRaw then math.clamp(math.floor(efRaw), -1, 5) else -1
	local rows: { { number } }? = nil
	if raw ~= nil then
		local why
		rows, why = clean(raw)
		if not rows then
			statusRemote:FireClient(player, "Not sent: " .. (why or "bad sounding"))
			return
		end
	end
	local ok, plan = pcall(function()
		return (hook :: BindableFunction):Invoke(rows, ef)
	end)
	if not ok then
		warn("[SoundingLab] planning failed: " .. tostring(plan))
		statusRemote:FireClient(player, "The storm lab couldn't plan a storm in that sounding:\n" .. tostring(plan))
		return
	end
	local oneEach = folder:GetAttribute("WaitForSpawn") == true
	if not rows then
		statusRemote:FireClient(
			player,
			if oneEach
				then "A storm in one of the storm lab's own random soundings is on its way."
				else "Back to the storm lab's own random soundings."
		)
		return
	end
	local text = "Storm spawned in your sounding."
	if type(plan) == "table" then
		local each = plan.cycles or { plan }
		local parts = {}
		for n, c in each do
			table.insert(parts, string.format("#%d EF%d: %s", n, c.ef or 0, table.concat(c.sequence or {}, " > ")))
		end
		text = string.format(
			"<b>Storm spawned</b> by %s: %d tornado%s under a %.0f m cloud base.\n%s\n\n%s",
			player.DisplayName,
			#each,
			if #each == 1 then "" else "es",
			plan.lcl or 0,
			table.concat(parts, "\n"),
			if oneEach
				then "One storm each time you press Spawn; the lab stays clear when it is over."
				else "The storm lab keeps using this sounding for each new storm until someone presses Use random."
		)
	end
	print("[SoundingLab] " .. text:gsub("<[^>]+>", ""))
	statusRemote:FireAllClients(text)
end)

game:GetService("Players").PlayerRemoving:Connect(function(p: Player)
	last[p] = nil
end)

-- (2026-11-30) The time of day (the storm lab's TimeOfDay, local solar hours 0-24; -1 the storm's own sun). The
-- Lab's servers are solo, so the one player there sets it for their own sky.
settingRemote.OnServerEvent:Connect(function(_player: Player, name: any, value: any)
	if name == "TimeOfDay" and type(value) == "number" and value == value then
		folder:SetAttribute("TimeOfDay", if value < 0 then -1 else math.clamp(value, 0, 24))
	elseif name == "ClearStorm" then
		-- (Clear lab: the storm lab ends its storm, wipes the path and rebuilds the towns - Windfield.server)
		folder:SetAttribute("ClearStorm", ((folder:GetAttribute("ClearStorm") :: number?) or 0) + 1)
		statusRemote:FireAllClients("The lab was cleared: no storm until the next Spawn.")
	elseif name == "ClearPath" then
		-- (the storm lab's damage path, PathField: counted up, it wipes it)
		folder:SetAttribute("ClearPath", ((folder:GetAttribute("ClearPath") :: number?) or 0) + 1)
	end
end)

-- ─── import by share code ────────────────────────────────────────────────────
-- (the engine's address: Shared/World/Config.luau WEATHER_FEED_URL in the game)
local FEED_URL = "https://highrisk.up.railway.app"
local ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
local IMPORT_COOLDOWN = 2 -- s, per player
local lastImport: { [Player]: number } = {}
local feedKey: any = nil
pcall(function()
	feedKey = HttpService:GetSecret("weather_feed_key")
end)

local function codeOf(raw: any): string?
	if type(raw) ~= "string" or #raw > 20 then
		return nil
	end
	local code = raw:upper():gsub("[%s%-]", "")
	if #code ~= 6 then
		return nil
	end
	for i = 1, 6 do
		if not ALPHABET:find(code:sub(i, i), 1, true) then
			return nil
		end
	end
	return code
end

-- Returns (the sounding file's JSON text, nil) or (nil, why not).
local function importCode(player: Player, raw: any): (string?, string?)
	local now = os.clock()
	if lastImport[player] and now - lastImport[player] < IMPORT_COOLDOWN then
		return nil, "Wait a moment before trying another code."
	end
	lastImport[player] = now
	local code = codeOf(raw)
	if not code then
		return nil, "A code is 6 letters and numbers, like K7QX4M."
	end
	local ok, response = pcall(HttpService.RequestAsync, HttpService, {
		Url = FEED_URL .. "/api/game/v1/sounding?code=" .. code,
		Method = "GET",
		Headers = if feedKey then { ["x-api-key"] = feedKey } else nil,
	})
	if not ok then
		warn("[SoundingLab] import: " .. tostring(response))
		return nil, "Couldn't reach the weather server. Try again in a moment."
	end
	if response.StatusCode == 404 then
		return nil, "No sounding has that code. Codes last 30 minutes; make a new one on the website."
	end
	if not response.Success then
		return nil, string.format("The weather server said %d.", response.StatusCode)
	end
	if #response.Body > 64 * 1024 then
		return nil, "That sounding is too large."
	end
	return response.Body, nil
end

(importRemote :: RemoteFunction).OnServerInvoke = function(player: Player, raw: any)
	local ok, text, why = pcall(importCode, player, raw)
	if not ok then
		warn("[SoundingLab] import failed: " .. tostring(text))
		return nil, "Import failed."
	end
	return text, why
end
game:GetService("Players").PlayerRemoving:Connect(function(p: Player)
	lastImport[p] = nil
end)
