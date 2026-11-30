--!strict
--[[
	(2026-11-30) A sounding over the weather screen, as the website opens one (js/pages/soundingPanel.js): the
	Skew-T on the left, the hodograph beside it and the key numbers under it; on a narrow screen they stack and
	scroll. The products are server/GameSoundings.js's:

	  sounding.upper                     the weather balloons (6-hourly, 00/06/12/18Z): id, name, place, releases
	  sounding.upper.<site>.r<hour>      a balloon's sounding of a release
	  sounding.short.<init>.f<h>.<x>.<y> the short range run's sounding at a map point (whole map miles)

	Opened from the radar (a radar's nearest balloon) and from the Models page (a click on the short range map).
	Lines are frames (a few hundred: drawn once a sounding). Storm Glass (Ui.luau); the plot keeps the weather's
	own colours.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local Products = script.Parent
local ProductClient = require(Products.ProductClient)
local Ui = require(Products.Ui)
local SkewT = require(ReplicatedStorage.Shared.SkewT)

local SoundingView = {}

local COLOURS = {
	plot = Color3.fromRGB(11, 18, 32),
	iso = Color3.fromRGB(46, 60, 86),
	zero = Color3.fromRGB(70, 140, 220),
	dry = Color3.fromRGB(150, 100, 55),
	moist = Color3.fromRGB(60, 130, 80),
	mix = Color3.fromRGB(60, 120, 130),
	temp = Color3.fromRGB(235, 70, 60),
	dew = Color3.fromRGB(60, 200, 90),
	parcel = Color3.fromRGB(251, 191, 36), -- the most unstable parcel (amber, as the website's)
	parcelMl = Color3.fromRGB(241, 245, 249), -- the mixed-layer parcel (white)
	h03 = Color3.fromRGB(235, 70, 60),
	h36 = Color3.fromRGB(70, 200, 90),
	h69 = Color3.fromRGB(230, 210, 70),
	h912 = Color3.fromRGB(80, 200, 230),
	rm = Color3.fromRGB(255, 120, 110),
	lm = Color3.fromRGB(120, 160, 255),
}
-- The website's hazard colours (soundingPanel HAZARD_COLOURS) and words.
local HAZARD: { [string]: { any } } = {
	["PDS TOR"] = { Color3.fromRGB(255, 77, 255), "Particularly dangerous tornado setup" },
	TOR = { Color3.fromRGB(255, 77, 77), "Tornado setup" },
	["MRGL TOR"] = { Color3.fromRGB(255, 138, 138), "Marginal tornado setup" },
	SVR = { Color3.fromRGB(250, 204, 21), "Severe storm setup" },
	["MRGL SVR"] = { Color3.fromRGB(56, 189, 248), "Marginal severe setup" },
	NONE = { Color3.fromRGB(148, 163, 184), "No severe setup" },
}

local function heightColour(z: number): Color3
	return if z <= 3000 then COLOURS.h03 elseif z <= 6000 then COLOURS.h36 elseif z <= 9000 then COLOURS.h69 else COLOURS.h912
end

local function num(v: any, digits: number?): string
	if type(v) ~= "number" or v ~= v then
		return "—"
	end
	return string.format(`%.{digits or 0}f`, v)
end
local function cinText(v: any): string
	if type(v) ~= "number" then
		return "—"
	end
	return if v <= -499.5 then "≤ −500" elseif v > -0.5 then "0" else `−{math.round(math.abs(v))}`
end
local function windFrom(uv: any): string
	if type(uv) ~= "table" or type(uv[1]) ~= "number" then
		return "—"
	end
	local u, v = uv[1], uv[2]
	return string.format("%03d°/%d kt", math.round((math.deg(math.atan2(-u, -v)) + 360) % 360) % 360, math.round(math.sqrt(u * u + v * v)))
end

-- ─── drawing ─────────────────────────────────────────────────────────────────
local function segment(parent: Instance, x1: number, y1: number, x2: number, y2: number, w: number, h: number, colour: Color3, thick: number, transparency: number?, z: number?)
	local a1, b1, a2, b2 = SkewT.clip(x1, y1, x2, y2, w, h)
	if not a1 then
		return
	end
	local dx, dy = (a2 :: number) - a1, (b2 :: number) - (b1 :: number)
	local len = math.sqrt(dx * dx + dy * dy)
	if len < 0.01 then
		return
	end
	local f = Instance.new("Frame")
	f.AnchorPoint = Vector2.new(0.5, 0.5)
	f.Position = UDim2.fromOffset((a1 + (a2 :: number)) / 2, ((b1 :: number) + (b2 :: number)) / 2)
	f.Size = UDim2.fromOffset(len + thick * 0.5, thick)
	f.Rotation = math.deg(math.atan2(dy, dx))
	f.BackgroundColor3 = colour
	f.BackgroundTransparency = transparency or 0
	f.BorderSizePixel = 0
	f.ZIndex = z or 2
	f.Parent = parent
end

local function polyline(parent: Instance, pts: { { number } }, w: number, h: number, colour: Color3, thick: number, transparency: number?, z: number?, dashed: boolean?)
	for i = 2, #pts do
		if not dashed or i % 2 == 0 then
			segment(parent, pts[i - 1][1], pts[i - 1][2], pts[i][1], pts[i][2], w, h, colour, thick, transparency, z)
		end
	end
end

local function axisLabel(parent: Instance, text: string, x: number, y: number, align: Enum.TextXAlignment)
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Size = UDim2.fromOffset(40, 14)
	l.AnchorPoint = Vector2.new(if align == Enum.TextXAlignment.Right then 1 elseif align == Enum.TextXAlignment.Center then 0.5 else 0, 0.5)
	l.Position = UDim2.fromOffset(x, y)
	l.Font = Ui.FONT_MONO
	l.TextSize = 11
	l.TextColor3 = Ui.MUTED
	l.TextXAlignment = align
	l.Text = text
	l.ZIndex = 3
	l.Parent = parent
end

local function plotBox(parent: Instance, size: number, order: number): Frame
	local box = Instance.new("Frame")
	box.LayoutOrder = order
	box.Size = UDim2.fromOffset(size, size)
	box.BackgroundColor3 = COLOURS.plot
	box.BorderSizePixel = 0
	box.ClipsDescendants = true
	local stroke = Instance.new("UIStroke")
	stroke.Color = Ui.EDGE_SOFT
	stroke.Parent = box
	box.Parent = parent
	return box
end

-- A wind barb at (x, y): the staff points the way the wind comes from; a pennant 50 kt, a barb 10, a half barb 5.
local function barb(parent: Instance, x: number, y: number, dir: number, kt: number, w: number, h: number)
	local colour = Ui.TEXT2
	if kt < 2.5 then
		segment(parent, x - 3, y, x + 3, y, w, h, colour, 2, 0, 3)
		return
	end
	local a = math.rad(dir)
	local ux, uy = math.sin(a), -math.cos(a) -- toward where it comes from (screen y down)
	local len = 26
	local tx, ty = x + ux * len, y + uy * len
	segment(parent, x, y, tx, ty, w, h, colour, 1.5, 0, 3)
	-- feathers on the staff's clockwise side, from the tip in
	local fx, fy = uy, -ux
	local left = math.floor(kt / 5 + 0.5) * 5
	local at = 0
	while left >= 50 do
		local bx, by = tx - ux * at, ty - uy * at
		local cx, cy = tx - ux * (at + 6), ty - uy * (at + 6)
		segment(parent, bx, by, bx + fx * 11, by + fy * 11, w, h, colour, 1.5, 0, 3)
		segment(parent, bx + fx * 11, by + fy * 11, cx, cy, w, h, colour, 1.5, 0, 3)
		at += 8
		left -= 50
	end
	while left >= 10 do
		local bx, by = tx - ux * at, ty - uy * at
		segment(parent, bx, by, bx + fx * 11 + ux * 3, by + fy * 11 + uy * 3, w, h, colour, 1.5, 0, 3)
		at += 4
		left -= 10
	end
	if left >= 5 then
		at = math.max(at, 4)
		local bx, by = tx - ux * at, ty - uy * at
		segment(parent, bx, by, bx + fx * 6 + ux * 1.5, by + fy * 6 + uy * 1.5, w, h, colour, 1.5, 0, 3)
	end
end

local BARB_COLUMN = 44 -- px right of the plot for the barbs

local function drawSkewT(holder: Frame, s: any, size: number)
	local W, H = size, size
	local plot = plotBox(holder, size, 1)
	plot.Position = UDim2.fromOffset(34, 0)
	-- the background, as the website draws it
	local function curve(list: { { number } }): { { number } }
		local out = {}
		for _, pt in list do
			local x, y = SkewT.point(pt[2], pt[1], W, H)
			table.insert(out, { x, y })
		end
		return out
	end
	for theta = 250, 470, 10 do
		polyline(plot, curve(SkewT.dryAdiabat(theta, 50)), W, H, COLOURS.dry, 1, 0.6, 1)
	end
	for t = -20, 36, 4 do
		polyline(plot, curve(SkewT.moistAdiabat(t, 50)), W, H, COLOURS.moist, 1, 0.6, 1)
	end
	for _, wv in { 2, 4, 8, 12, 16, 20 } do
		polyline(plot, curve(SkewT.mixingLine(wv)), W, H, COLOURS.mix, 1, 0.5, 1, true)
	end
	for t = -130, 50, 10 do
		local x1, y1 = SkewT.point(t, SkewT.P_BOTTOM, W, H)
		local x2, y2 = SkewT.point(t, SkewT.P_TOP, W, H)
		segment(plot, x1, y1, x2, y2, W, H, COLOURS.iso, 1, 0.2, 1)
		if t >= -40 and t <= 40 and t % 20 == 0 then
			local lx = SkewT.point(t, 1000, W, H)
			axisLabel(holder, tostring(t), 34 + lx, H + 9, Enum.TextXAlignment.Center)
		end
	end
	-- the 0 and -20 C isotherms picked out (dashed)
	for _, t in { 0, -20 } do
		local pts = {}
		for k = 0, 24 do
			local p = SkewT.P_BOTTOM * (SkewT.P_TOP / SkewT.P_BOTTOM) ^ (k / 24)
			local x, y = SkewT.point(t, p, W, H)
			table.insert(pts, { x, y })
		end
		polyline(plot, pts, W, H, COLOURS.zero, 1.5, 0.15, 2, true)
	end
	for _, p in { 1000, 850, 700, 500, 400, 300, 250, 200, 150, 100 } do
		local y = H - SkewT.up(p, H)
		segment(plot, 0, y, W, y, W, H, COLOURS.iso, 1, 0.1, 1)
		axisLabel(holder, tostring(p), 30, math.max(7, y), Enum.TextXAlignment.Right)
	end
	-- where pressure p is, from the levels (heights above the ground)
	local function pressureAt(z: number?): number?
		if type(z) ~= "number" then
			return nil
		end
		local ls = s.levels
		for i = 2, #ls do
			if ls[i][2] >= z then
				local a, b = ls[i - 1], ls[i]
				local k = (z - a[2]) / math.max(1, b[2] - a[2])
				return a[1] * (b[1] / a[1]) ^ k
			end
		end
		return nil
	end
	-- heights above the ground down the left, as the website's
	for _, km in { 1, 3, 6, 9, 12, 15 } do
		local p = pressureAt(km * 1000)
		if p and p >= SkewT.P_TOP then
			local y = H - SkewT.up(p, H)
			segment(plot, 0, y, 9, y, W, H, COLOURS.temp, 1.5, 0, 5)
			local l = Instance.new("TextLabel")
			l.BackgroundTransparency = 1
			l.Position = UDim2.fromOffset(12, y - 7)
			l.Size = UDim2.fromOffset(40, 14)
			l.Font = Ui.FONT_MONO
			l.TextSize = 10
			l.TextColor3 = COLOURS.temp
			l.TextXAlignment = Enum.TextXAlignment.Left
			l.Text = `{km} km`
			l.ZIndex = 5
			l.Parent = plot
		end
	end
	-- the parcels (dashed: mixed layer white, most unstable amber when it has more), then dew point and temperature
	local function trace(list: any): { { number } }
		local out = {}
		for _, l in list or {} do
			if type(l[2]) == "number" then
				local x, y = SkewT.point(l[2], l[1], W, H)
				table.insert(out, { x, y })
			end
		end
		return out
	end
	if (s.key.mucape or 0) > (s.key.mlcape or 0) + 100 then
		polyline(plot, trace(s.muParcel), W, H, COLOURS.parcel, 1.5, 0.1, 3, true)
	end
	polyline(plot, trace(s.parcel), W, H, COLOURS.parcelMl, 1.8, 0, 3, true)
	local temp, dew = {}, {}
	for _, l in s.levels or {} do
		local x, y = SkewT.point(l[3], l[1], W, H)
		table.insert(temp, { x, y })
		if type(l[4]) == "number" then
			local dx, dy = SkewT.point(l[4], l[1], W, H)
			table.insert(dew, { dx, dy })
		end
	end
	polyline(plot, dew, W, H, COLOURS.dew, 3, 0, 4)
	polyline(plot, temp, W, H, COLOURS.temp, 3, 0, 4)
	-- the parcel's levels on the right
	for _, mark in { { "LCL", s.key.lclM }, { "LFC", s.key.lfcM }, { "EL", s.key.elM } } do
		local p = pressureAt(mark[2])
		if p and (mark[1] == "LCL" or (s.key.mlcape or 0) > 0) then
			local y = H - SkewT.up(p, H)
			segment(plot, W - 26, y, W, y, W, H, COLOURS.parcelMl, 2, 0, 5)
			local l = Instance.new("TextLabel")
			l.BackgroundTransparency = 1
			l.AnchorPoint = Vector2.new(1, 0)
			l.Position = UDim2.fromOffset(W - 30, y - 7)
			l.Size = UDim2.fromOffset(32, 14)
			l.Font = Ui.FONT_MONO
			l.TextSize = 10
			l.TextColor3 = COLOURS.parcelMl
			l.TextXAlignment = Enum.TextXAlignment.Right
			l.Text = mark[1]
			l.ZIndex = 5
			l.Parent = plot
		end
	end
	-- wind barbs at the ground and every 50 hPa, beside the plot
	local bx = 34 + W + BARB_COLUMN / 2 + 4
	local holderW, holderH = 34 + W + BARB_COLUMN + 8, H + 22
	for i, l in s.levels or {} do
		local p = l[1]
		local every = math.abs(p / 50 - math.round(p / 50)) < 1e-3 and p >= 150 and (s.levels[1][1] - p) >= 20
		if (i == 1 or every) and type(l[5]) == "number" and type(l[6]) == "number" then
			barb(holder, bx, H - SkewT.up(p, H), l[5], l[6], holderW, holderH)
		end
	end
end

local function drawHodograph(holder: Frame, s: any, size: number)
	local S = size
	local plot = plotBox(holder, size, 1)
	-- the range: the wind up to 10 km, in steps of 20 kt
	local maxKt = 40
	local pts: { { number } } = {}
	for _, l in s.levels or {} do
		if l[2] <= 10000 and type(l[6]) == "number" then
			maxKt = math.max(maxKt, l[6] * 1.1)
		end
	end
	local range = math.ceil(maxKt / 20) * 20
	local k = (S / 2 - 6) / range
	local function xy(u: number, v: number): (number, number)
		return S / 2 + u * k, S / 2 - v * k
	end
	segment(plot, 0, S / 2, S, S / 2, S, S, COLOURS.iso, 1, 0.1, 1)
	segment(plot, S / 2, 0, S / 2, S, S, S, COLOURS.iso, 1, 0.1, 1)
	local step = if range > 80 then 40 else 20
	for ring = step, range, step do
		local circle = {}
		for a = 0, 360, 10 do
			local x, y = xy(ring * math.cos(math.rad(a)), ring * math.sin(math.rad(a)))
			table.insert(circle, { x, y })
		end
		polyline(plot, circle, S, S, COLOURS.iso, 1, 0.15, 1)
		local lx, ly = xy(ring * 0.7071, -ring * 0.7071)
		axisLabel(plot, tostring(ring), lx + 2, ly + 6, Enum.TextXAlignment.Left)
	end
	axisLabel(plot, "kt", 6, 10, Enum.TextXAlignment.Left)
	-- the wind, 0-10 km, coloured by height
	local prev: { number }? = nil
	for _, l in s.levels or {} do
		if l[2] > 10000 then
			break
		end
		if type(l[5]) == "number" and type(l[6]) == "number" then
			local r = math.rad(l[5])
			local x, y = xy(-l[6] * math.sin(r), -l[6] * math.cos(r))
			if prev then
				segment(plot, prev[1], prev[2], x, y, S, S, heightColour(l[2]), 3, 0, 4)
			end
			prev = { x, y }
			table.insert(pts, { x, y })
		end
	end
	-- the storm motions
	for _, m in { { s.motion and s.motion.right, COLOURS.rm, "RM" }, { s.motion and s.motion.left, COLOURS.lm, "LM" } } do
		local uv = m[1]
		if type(uv) == "table" and type(uv[1]) == "number" then
			local x, y = xy(uv[1], uv[2])
			local d = Instance.new("Frame")
			d.AnchorPoint = Vector2.new(0.5, 0.5)
			d.Position = UDim2.fromOffset(x, y)
			d.Size = UDim2.fromOffset(9, 9)
			d.BackgroundColor3 = m[2]
			d.BorderSizePixel = 0
			d.ZIndex = 6
			local c = Instance.new("UICorner")
			c.CornerRadius = UDim.new(1, 0)
			c.Parent = d
			d.Parent = plot
			local l = Instance.new("TextLabel")
			l.BackgroundTransparency = 1
			l.Position = UDim2.fromOffset(x + 7, y - 7)
			l.Size = UDim2.fromOffset(24, 14)
			l.Font = Ui.FONT_MONO
			l.TextSize = 10
			l.TextColor3 = m[2]
			l.TextXAlignment = Enum.TextXAlignment.Left
			l.Text = m[3]
			l.ZIndex = 6
			l.Parent = plot
		end
	end
end

-- The key numbers as the website's tiles: what each is, its value, and a word for how much.
local function keyTiles(parent: Instance, s: any)
	local key = s.key or {}
	local row = Instance.new("Frame")
	row.LayoutOrder = Ui.order()
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	local grid = Instance.new("UIGridLayout")
	grid.CellSize = UDim2.new(0.2, -6, 0, 66)
	grid.CellPadding = UDim2.fromOffset(6, 6)
	grid.SortOrder = Enum.SortOrder.LayoutOrder
	grid.Parent = row
	row.Parent = parent
	local words = { "low", "some", "high", "extreme" }
	local function level(v: any, steps: { number }): number
		local at = 0
		for i, step in steps do
			if type(v) == "number" and v >= step then
				at = i
			end
		end
		return at
	end
	local function tile(i: number, name: string, value: string, unit: string, note: string, hot: boolean)
		local t = Instance.new("Frame")
		t.LayoutOrder = i
		t.BackgroundColor3 = if hot then Ui.ACCENT_SOFT else Ui.PAGE
		t.BorderSizePixel = 0
		local c = Instance.new("UICorner")
		c.CornerRadius = UDim.new(0, 10)
		c.Parent = t
		local st = Instance.new("UIStroke")
		st.Color = if hot then Ui.ACCENT else Ui.LINE
		st.Parent = t
		local function line(text: string, y: number, size: number, colour: Color3, mono: boolean?)
			local l = Instance.new("TextLabel")
			l.BackgroundTransparency = 1
			l.Position = UDim2.fromOffset(8, y)
			l.Size = UDim2.new(1, -12, 0, size + 2)
			l.Font = if mono then Ui.FONT_MONO else Ui.FONT_MEDIUM
			l.TextSize = size
			l.TextColor3 = colour
			l.TextXAlignment = Enum.TextXAlignment.Left
			l.TextTruncate = Enum.TextTruncate.AtEnd
			l.Text = text
			l.Parent = t
		end
		line(if note ~= "" then `{name} · {note}` else name, 5, 12, Ui.MUTED)
		line(value, 21, 22, Ui.TEXT, true)
		line(unit, 47, 11, Ui.MUTED)
		t.Parent = row
	end
	local cape, cin = key.mlcape, key.mlcin
	local capeAt = level(cape, { 0, 1000, 2500, 4000 })
	tile(1, "Fuel", num(cape), "MLCAPE J/kg", words[math.max(1, capeAt)], capeAt >= 3)
	tile(2, "Cap", cinText(cin), "MLCIN J/kg", if type(cin) ~= "number" then "" elseif cin > -25 then "weak" elseif cin > -100 then "moderate" else "strong", false)
	local shearAt = level(key.shear06, { 0, 30, 40, 60 })
	tile(3, "Shear", num(key.shear06), "0-6 km kt", words[math.max(1, shearAt)], shearAt >= 3)
	local spinAt = level(key.srh01, { 0, 100, 200, 400 })
	tile(4, "Spin", num(key.srh01), "0-1 km SRH", words[math.max(1, spinAt)], spinAt >= 3)
	local torAt = level(key.stp, { 0, 1, 3, 6 })
	tile(5, "Tornado", num(key.stp, 1), "STP", words[math.max(1, torAt)], torAt >= 3)
end

local function table_(parent: Instance, s: any)
	local key, m = s.key or {}, s.motion or {}
	local lines = {
		string.format("%-14s %6s %6s %6s", "", "MLCAPE", "SBCAPE", "MUCAPE"),
		string.format("%-14s %6s %6s %6s", "CAPE J/kg", num(key.mlcape), num(key.sbcape), num(key.mucape)),
		string.format("%-14s %6s   LFC %5s   EL %5s", "Cloud base m", num(key.lclM), num(key.lfcM), num(key.elM)),
		"",
		string.format("%-14s %6s %6s %6s", "", "0-1km", "0-3km", "0-6km"),
		string.format("%-14s %6s %6s %6s", "Shear kt", num(key.shear01), num(key.shear03), num(key.shear06)),
		string.format("%-14s %6s %6s", "SRH m²/s²", num(key.srh01), num(key.srh03)),
		`Right mover    {windFrom(m.right)}   Left {windFrom(m.left)}`,
		`Mean wind      {windFrom(m.mean)}`,
		"",
		string.format("STP %s   SCP %s   VTP %s", num(key.stp, 1), num(key.scp, 1), num(key.vtp, 1)),
		string.format("Lapse 0-3 km %s °C/km   700-500 %s °C/km", num(key.lapse03, 1), num(key.lapse75, 1)),
		string.format("Precip. water %s in   Freezing %s m", num(key.pwIn, 2), num(key.freezingM)),
	}
	local l = Ui.text(parent, table.concat(lines, "\n"), { size = 13, mono = true, colour = Ui.TEXT2 })
	l.TextWrapped = false
end

-- ─── the window ──────────────────────────────────────────────────────────────
local screen: ScreenGui? = nil
local body: ScrollingFrame? = nil
local titleLabel: TextLabel? = nil
local subtitleLabel: TextLabel? = nil
local opened = 0 -- which open() is showing (a slower fetch does not replace a newer one)

local function close()
	if screen then
		(screen :: ScreenGui).Enabled = false
	end
end

local function build()
	if screen then
		return
	end
	local player = Players.LocalPlayer :: Player
	local s = Instance.new("ScreenGui")
	s.Name = "Sounding"
	s.ResetOnSpawn = false
	s.IgnoreGuiInset = true
	s.DisplayOrder = 110 -- (over the weather screen: ProductsController's is 100)
	s.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	local back = Instance.new("TextButton")
	back.Text = ""
	back.AutoButtonColor = false
	back.Size = UDim2.fromScale(1, 1)
	back.BackgroundColor3 = Ui.PAGE
	back.BackgroundTransparency = 0.35
	back.Parent = s
	back.MouseButton1Click:Connect(close)
	local box = Instance.new("Frame")
	box.Name = "Box"
	box.AnchorPoint = Vector2.new(0.5, 0.5)
	box.Position = UDim2.fromScale(0.5, 0.5)
	box.BackgroundColor3 = Ui.PANEL
	box.Active = true
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, 16)
	c.Parent = box
	local st = Instance.new("UIStroke")
	st.Color = Ui.EDGE_SOFT
	st.Parent = box
	box.Parent = s
	-- header
	local t = Instance.new("TextLabel")
	t.BackgroundTransparency = 1
	t.Position = UDim2.fromOffset(18, 12)
	t.Size = UDim2.new(1, -140, 0, 24)
	t.Font = Ui.FONT_BOLD
	t.TextSize = 20
	t.TextColor3 = Ui.TEXT
	t.TextXAlignment = Enum.TextXAlignment.Left
	t.TextTruncate = Enum.TextTruncate.AtEnd
	t.Parent = box
	local sub = Instance.new("TextLabel")
	sub.BackgroundTransparency = 1
	sub.Position = UDim2.fromOffset(18, 36)
	sub.Size = UDim2.new(1, -140, 0, 18)
	sub.Font = Ui.FONT
	sub.TextSize = 13
	sub.TextColor3 = Ui.MUTED
	sub.TextXAlignment = Enum.TextXAlignment.Left
	sub.TextTruncate = Enum.TextTruncate.AtEnd
	sub.Parent = box
	local closeButton = Instance.new("TextButton")
	closeButton.AnchorPoint = Vector2.new(1, 0)
	closeButton.Position = UDim2.new(1, -14, 0, 12)
	closeButton.Size = UDim2.fromOffset(96, Ui.MIN_BUTTON)
	closeButton.BackgroundColor3 = Ui.PAGE
	closeButton.Font = Ui.FONT_MEDIUM
	closeButton.TextSize = 15
	closeButton.TextColor3 = Ui.TEXT
	closeButton.Text = "Close"
	local cc = Instance.new("UICorner")
	cc.CornerRadius = UDim.new(0, 10)
	cc.Parent = closeButton
	local cs = Instance.new("UIStroke")
	cs.Color = Ui.LINE
	cs.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	cs.Parent = closeButton
	closeButton.Parent = box
	closeButton.MouseButton1Click:Connect(close)
	local scroll = Instance.new("ScrollingFrame")
	scroll.Position = UDim2.fromOffset(14, 64)
	scroll.Size = UDim2.new(1, -24, 1, -74)
	scroll.BackgroundTransparency = 1
	scroll.BorderSizePixel = 0
	scroll.ScrollBarThickness = 5
	scroll.CanvasSize = UDim2.new()
	scroll.AutomaticCanvasSize = Enum.AutomaticSize.Y
	scroll.ScrollingDirection = Enum.ScrollingDirection.Y
	scroll.Parent = box
	screen, body, titleLabel, subtitleLabel = s, scroll, t, sub
	s.Parent = player:WaitForChild("PlayerGui")
end

local function clockText(hour: any): string
	return if type(hour) == "number" then Ui.clock(hour) else "—"
end

local function render(s: any)
	local scroll = body :: ScrollingFrame
	Ui.clear(scroll)
	local cam = Workspace.CurrentCamera
	local view = if cam then cam.ViewportSize else Vector2.new(1280, 720)
	local box = (screen :: ScreenGui):FindFirstChild("Box") :: Frame
	local wide = view.X >= 900
	local boxW = math.min(view.X - 24, 1120)
	local boxH = math.min(view.Y - 24, 680)
	box.Size = UDim2.fromOffset(boxW, boxH)
	local skewSize = if wide then math.clamp(boxH - 110, 260, 560) else math.clamp(boxW - 120, 200, 520)
	local hodoSize = if wide then math.clamp(boxW - skewSize - 90, 200, 300) else math.clamp(boxW - 40, 200, 320)

	local layout = Instance.new("UIListLayout")
	layout.FillDirection = if wide then Enum.FillDirection.Horizontal else Enum.FillDirection.Vertical
	layout.Padding = UDim.new(0, 16)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = scroll

	local skew = Instance.new("Frame")
	skew.LayoutOrder = 1
	skew.BackgroundTransparency = 1
	skew.Size = UDim2.fromOffset(skewSize + 34 + BARB_COLUMN + 8, skewSize + 22)
	skew.Parent = scroll
	drawSkewT(skew, s, skewSize)

	local side = Instance.new("Frame")
	side.LayoutOrder = 2
	side.BackgroundTransparency = 1
	side.Size = if wide then UDim2.new(1, -(skewSize + 34 + BARB_COLUMN + 8 + 20), 0, 0) else UDim2.new(1, -6, 0, 0)
	side.AutomaticSize = Enum.AutomaticSize.Y
	side.Parent = scroll
	local col = Instance.new("UIListLayout")
	col.Padding = UDim.new(0, 10)
	col.SortOrder = Enum.SortOrder.LayoutOrder
	col.Parent = side

	local hazard = HAZARD[s.hazard or "NONE"] or HAZARD.NONE
	Ui.tag(side, hazard[2], hazard[1], true)
	local hodo = Instance.new("Frame")
	hodo.LayoutOrder = Ui.order()
	hodo.BackgroundTransparency = 1
	hodo.Size = UDim2.fromOffset(hodoSize, hodoSize)
	hodo.Parent = side
	drawHodograph(hodo, s, hodoSize)
	keyTiles(side, s)
	table_(side, s)
	Ui.text(side, "Simulated weather from the High Risk game, not a real observation.", { size = 12, colour = Ui.MUTED })
end

-- Opens a sounding product (yields while it is fetched). title/subtitle: shown until the product's own arrive.
function SoundingView.open(id: string, title: string?)
	build()
	opened += 1
	local mine = opened
	local s = screen :: ScreenGui
	s.Enabled = true
	Ui.clear(body :: ScrollingFrame);
	(titleLabel :: TextLabel).Text = title or "Sounding";
	(subtitleLabel :: TextLabel).Text = "Loading…"
	local product = ProductClient.get(id)
	if mine ~= opened then
		return
	end
	if type(product) ~= "table" or product.kind ~= "sounding" or type(product.levels) ~= "table" or #product.levels < 2 then
		(subtitleLabel :: TextLabel).Text = "No sounding there yet (the weather server may still be working it out). Try again in a moment."
		return
	end
	(titleLabel :: TextLabel).Text = product.title or title or "Sounding"
	local surface = product.surface
	local parts = {}
	if surface then
		table.insert(parts, `{num(surface.temperatureF)}°F / {num(surface.dewpointF)}°F at the ground`)
	end
	if product.source == "short range model" then
		table.insert(parts, `short range model, {clockText(product.initHourUtc)} run, F{string.format("%03d", product.forecastHour or 0)}`)
	else
		table.insert(parts, "weather balloon")
	end
	table.insert(parts, `valid {clockText(product.validHourUtc)}`);
	(subtitleLabel :: TextLabel).Text = table.concat(parts, " · ")
	local ok, err = pcall(render, product)
	if not ok then
		warn("[SoundingView] " .. tostring(err))
	end
end

-- ─── the balloons ────────────────────────────────────────────────────────────
local balloons: any = nil
local fetchingBalloons = false
local function fetchBalloons()
	if fetchingBalloons then
		return
	end
	fetchingBalloons = true
	local index = ProductClient.get("sounding.upper")
	if type(index) == "table" then
		balloons = index
	end
	fetchingBalloons = false
end
ProductClient.onChanged(function(id: string)
	if id == "sounding.upper" then
		task.spawn(fetchBalloons)
	end
end)
task.defer(fetchBalloons)

-- The nearest balloon site to a map point (miles): { id, name, x, y }, its distance, the newest release hour.
-- nil until the index is in (asking for it starts the fetch).
function SoundingView.nearestBalloon(mx: number, my: number): (any, number?, number?)
	if not balloons then
		task.spawn(fetchBalloons)
		return nil, nil, nil
	end
	local best, bestD = nil, math.huge
	for _, site in balloons.sites or {} do
		local d = math.sqrt((site.x - mx) ^ 2 + (site.y - my) ^ 2)
		if d < bestD then
			best, bestD = site, d
		end
	end
	local release = balloons.releases and balloons.releases[1]
	if not best or type(release) ~= "number" then
		return nil, nil, nil
	end
	return best, bestD, release
end

-- Opens the newest sounding of the balloon nearest a map point (yields).
function SoundingView.openNearestBalloon(mx: number, my: number)
	if not balloons then
		build();
		(screen :: ScreenGui).Enabled = true;
		(titleLabel :: TextLabel).Text = "Weather balloon";
		(subtitleLabel :: TextLabel).Text = "Loading…"
		fetchBalloons()
	end
	local site, _, release = SoundingView.nearestBalloon(mx, my)
	if not site then
		build();
		(screen :: ScreenGui).Enabled = true;
		(subtitleLabel :: TextLabel).Text = "No balloon has gone up on this world yet: they go up at 00, 06, 12 and 18Z."
		return
	end
	SoundingView.open(`sounding.upper.{site.id}.r{release}`, `{site.name} weather balloon`)
end

-- The short range run's sounding at a map point (miles) at a forecast hour (yields).
function SoundingView.openModelPoint(init: number, hour: number, mx: number, my: number)
	local x, y = math.floor(mx), math.floor(my)
	SoundingView.open(`sounding.short.{init}.f{hour}.{x}.{y}`, `{x} mi east, {y} mi south`)
end

SoundingView.close = close

return SoundingView
