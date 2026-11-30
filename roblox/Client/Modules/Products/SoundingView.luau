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
	wetBulb = Color3.fromRGB(34, 211, 238),
	cape = Color3.fromRGB(239, 68, 68),
	cin = Color3.fromRGB(59, 130, 246),
	mean = Color3.fromRGB(196, 181, 253),
	lmMark = Color3.fromRGB(148, 163, 184),
	ring = Color3.fromRGB(27, 38, 52),
	ring20 = Color3.fromRGB(42, 56, 74),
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

-- A filled polygon as horizontal strips every `step` px (even-odd), for the CAPE and CIN areas and the inflow.
local function fillPolygon(parent: Instance, pts: { { number } }, w: number, h: number, colour: Color3, transparency: number, step: number?)
	local dy = step or 2
	local top, bottom = math.huge, -math.huge
	for _, q in pts do
		top, bottom = math.min(top, q[2]), math.max(bottom, q[2])
	end
	top, bottom = math.max(0, top), math.min(h, bottom)
	local y = math.floor(top / dy) * dy + dy / 2
	while y < bottom do
		local xs = {}
		for i = 1, #pts do
			local a, b = pts[i], pts[i % #pts + 1]
			if (a[2] <= y and b[2] > y) or (b[2] <= y and a[2] > y) then
				table.insert(xs, a[1] + (y - a[2]) / (b[2] - a[2]) * (b[1] - a[1]))
			end
		end
		table.sort(xs)
		for k = 1, #xs - 1, 2 do
			local x1, x2 = math.max(0, xs[k]), math.min(w, xs[k + 1])
			if x2 - x1 >= 0.5 then
				local f = Instance.new("Frame")
				f.Position = UDim2.fromOffset(x1, y - dy / 2)
				f.Size = UDim2.fromOffset(x2 - x1, dy)
				f.BackgroundColor3 = colour
				f.BackgroundTransparency = transparency
				f.BorderSizePixel = 0
				f.ZIndex = 1
				f.Parent = parent
			end
		end
		y += dy
	end
end

local function smallLabel(parent: Instance, text: string, x: number, y: number, colour: Color3, props: { [string]: any }?): TextLabel
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.AutomaticSize = Enum.AutomaticSize.X
	l.Size = UDim2.fromOffset(0, 14)
	l.Position = UDim2.fromOffset(x, y)
	l.Font = Ui.FONT_MEDIUM
	l.TextSize = 11
	l.TextColor3 = colour
	l.TextXAlignment = Enum.TextXAlignment.Left
	l.Text = text
	l.ZIndex = 6
	for k, v in props or {} do
		(l :: any)[k] = v
	end
	l.Parent = parent
	return l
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

-- A wind barb at (x, y), as the website draws one (js/sounding.js drawBarb): the staff points the way the wind comes
-- from, the feathers on its clockwise side; a pennant 50 kt, a barb 10, a half barb 5.
local function barb(parent: Instance, x: number, y: number, dir: number, kt: number, w: number, h: number)
	local colour = Color3.fromRGB(203, 213, 225)
	local left = math.floor(kt / 5 + 0.5) * 5
	if left < 5 then
		local circle = {}
		for a = 0, 360, 45 do
			table.insert(circle, { x + 3 * math.cos(math.rad(a)), y + 3 * math.sin(math.rad(a)) })
		end
		polyline(parent, circle, w, h, colour, 1.3, 0, 3)
		return
	end
	local d = math.rad(dir)
	local sx, sy, px, py = math.sin(d), -math.cos(d), math.cos(d), math.sin(d)
	local length = 22
	segment(parent, x, y, x + sx * length, y + sy * length, w, h, colour, 1.5, 0, 3)
	local at = length
	while left >= 50 do
		local tri = { { x + sx * at, y + sy * at }, { x + sx * (at - 2.5) + px * 8, y + sy * (at - 2.5) + py * 8 }, { x + sx * (at - 5), y + sy * (at - 5) } }
		fillPolygon(parent, tri, w, h, colour, 0, 1)
		polyline(parent, { tri[1], tri[2], tri[3] }, w, h, colour, 1.2, 0, 3)
		left -= 50
		at -= 6
	end
	while left >= 10 do
		segment(parent, x + sx * at, y + sy * at, x + sx * (at + 2) + px * 8, y + sy * (at + 2) + py * 8, w, h, colour, 1.4, 0, 3)
		left -= 10
		at -= 3.5
	end
	if left >= 5 then
		if at == length then
			at -= 3.5
		end
		segment(parent, x + sx * at, y + sy * at, x + sx * (at + 1) + px * 4, y + sy * (at + 1) + py * 4, w, h, colour, 1.4, 0, 3)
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
	-- the mixed-layer parcel's CAPE (red) and CIN (blue) between it and the temperature, as the website shades them
	local parcelAt: { [number]: number } = {}
	for _, q in s.parcel or {} do
		if type(q[2]) == "number" then
			parcelAt[math.round(q[1] * 10)] = q[2]
		end
	end
	local lfcP, elP = s.lfcP, s.elP
	if type(lfcP) == "number" then
		local ls = s.levels
		for i = 1, #ls - 1 do
			local e1, e2 = ls[i], ls[i + 1]
			local q1, q2 = parcelAt[math.round(e1[1] * 10)], parcelAt[math.round(e2[1] * 10)]
			if q1 and q2 then
				local mid = math.sqrt(e1[1] * e2[1])
				local positive = (q1 - e1[3] + q2 - e2[3]) > 0
				local shown = if positive then mid <= lfcP + 1 and (type(elP) ~= "number" or mid >= elP - 1) else mid > lfcP
				if shown then
					local ax, ay = SkewT.point(e1[3], e1[1], W, H)
					local bx, by = SkewT.point(q1, e1[1], W, H)
					local cx, cy = SkewT.point(q2, e2[1], W, H)
					local dx, dy = SkewT.point(e2[3], e2[1], W, H)
					fillPolygon(plot, { { ax, ay }, { bx, by }, { cx, cy }, { dx, dy } }, W, H, if positive then COLOURS.cape else COLOURS.cin, if positive then 0.74 else 0.8, 2)
				end
			end
		end
	end
	-- the wet-bulb temperature (thin cyan), up to where the dew point stops
	polyline(plot, trace(s.wetBulb), W, H, COLOURS.wetBulb, 1.2, 0, 3)
	-- the legend
	local at = 70
	for _, item in { { "T", COLOURS.temp }, { "Td", COLOURS.dew }, { "Tw", COLOURS.wetBulb }, { "parcel", COLOURS.parcelMl } } do
		local l = smallLabel(plot, item[1], at, 4, item[2])
		at += math.max(14, #item[1] * 7) + 10
		l.ZIndex = 7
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
	-- (never closer than a barb's length, as the website's: near the ground 50 hPa is about that)
	local lastY = math.huge
	for i, l in s.levels or {} do
		local p = l[1]
		local every = math.abs(p / 50 - math.round(p / 50)) < 1e-3 and p >= 150 and (s.levels[1][1] - p) >= 20
		local by = H - SkewT.up(p, H)
		if (i == 1 or every) and type(l[5]) == "number" and type(l[6]) == "number" and lastY - by >= 24 then
			barb(holder, bx, by, l[5], l[6], holderW, holderH)
			lastY = by
		end
	end
end

-- The hodograph as the website draws it (js/sounding.js drawHodograph): zoomed to the wind and the storm motions
-- (never closer than a 70 kt span), rings every 10 kt about calm, the 0-1 km inflow to the right mover, the wind
-- coloured by height to 12 km with a dot each kilometre, and RM, LM and MW marked; the legend under it.
local HODO_BANDS = {
	{ 0, 3000, COLOURS.h03, "0-3 km" },
	{ 3000, 6000, COLOURS.h36, "3-6" },
	{ 6000, 9000, COLOURS.h69, "6-9" },
	{ 9000, 12000, COLOURS.h912, "9-12" },
}
local function drawHodograph(holder: Frame, s: any, size: number)
	local S = size
	local plot = plotBox(holder, size, 1)
	local pts = s.hodo or {}
	local m = s.motion or {}
	local function uv(v: any): { number }?
		return if type(v) == "table" and type(v[1]) == "number" then v else nil
	end
	local rm, lm, mw = uv(m.right), uv(m.left), uv(m.mean)
	local uLow, uHigh, vLow, vHigh = math.huge, -math.huge, math.huge, -math.huge
	local function take(u: number, v: number)
		uLow, uHigh, vLow, vHigh = math.min(uLow, u), math.max(uHigh, u), math.min(vLow, v), math.max(vHigh, v)
	end
	for _, q in pts do
		take(q[2], q[3])
	end
	for _, q in { rm, lm, mw } do
		if q then
			take(q[1], q[2])
		end
	end
	if uLow == math.huge then
		take(0, 0)
	end
	local margin = 14
	uLow, uHigh, vLow, vHigh = uLow - margin, uHigh + margin, vLow - margin, vHigh + margin
	local inset = 8
	local scale = math.min((S - 2 * inset) / math.max(70, uHigh - uLow), (S - 2 * inset) / math.max(70, vHigh - vLow))
	local function X(u: number): number
		return S / 2 + (u - (uLow + uHigh) / 2) * scale
	end
	local function Y(v: number): number
		return S / 2 - (v - (vLow + vHigh) / 2) * scale
	end
	-- rings about calm (only those that cross the view), every 20 kt labelled toward the middle
	local cu, cv = (uLow + uHigh) / 2, (vLow + vHigh) / 2
	local toward = math.atan2(cv, cu)
	local farthest = 0
	for _, c in { { uLow, vLow }, { uLow, vHigh }, { uHigh, vLow }, { uHigh, vHigh } } do
		farthest = math.max(farthest, math.sqrt(c[1] ^ 2 + c[2] ^ 2))
	end
	local nearest = if uLow <= 0 and uHigh >= 0 and vLow <= 0 and vHigh >= 0 then 0 else math.max(0, math.min(math.abs(uLow), math.abs(uHigh), math.abs(vLow), math.abs(vHigh)) - 1)
	for speed = 10, 220, 10 do
		if speed >= nearest - 10 and speed <= farthest + 10 then
			local circle = {}
			for a = 0, 360, 8 do
				table.insert(circle, { X(speed * math.cos(math.rad(a))), Y(speed * math.sin(math.rad(a))) })
			end
			polyline(plot, circle, S, S, if speed % 20 == 0 then COLOURS.ring20 else COLOURS.ring, 1, 0, 1)
			if speed % 20 == 0 then
				local lx, ly = X(speed * math.cos(toward + 0.5)), Y(speed * math.sin(toward + 0.5))
				if lx > 8 and lx < S - 8 and ly > 8 and ly < S - 8 then
					axisLabel(plot, tostring(speed), lx, ly, Enum.TextXAlignment.Center)
				end
			end
		end
	end
	segment(plot, X(0), 0, X(0), S, S, S, COLOURS.ring20, 1, 0, 1)
	segment(plot, 0, Y(0), S, Y(0), S, S, COLOURS.ring20, 1, 0, 1)
	-- the inflow through the lowest kilometre, relative to the right mover
	local lowest = {}
	for _, q in pts do
		if q[1] <= 1000 then
			table.insert(lowest, { X(q[2]), Y(q[3]) })
		end
	end
	if rm and #lowest > 1 then
		local poly = { { X(rm[1]), Y(rm[2]) } }
		for _, q in lowest do
			table.insert(poly, q)
		end
		fillPolygon(plot, poly, S, S, COLOURS.wetBulb, 0.86, 2)
		polyline(plot, { lowest[1], { X(rm[1]), Y(rm[2]) }, lowest[#lowest] }, S, S, COLOURS.wetBulb, 1, 0.4, 3)
	end
	-- the wind by height
	for _, band in HODO_BANDS do
		local part = {}
		for _, q in pts do
			if q[1] >= band[1] and q[1] <= band[2] then
				table.insert(part, { X(q[2]), Y(q[3]) })
			end
		end
		polyline(plot, part, S, S, band[3], 3, 0, 4)
	end
	-- a dot each kilometre; the usual ones numbered
	local named = { [0] = "SFC", [1] = "1", [3] = "3", [6] = "6", [9] = "9", [12] = "12" }
	for _, q in pts do
		if q[1] % 1000 == 0 then
			local km = q[1] // 1000
			local big = named[km] ~= nil
			local d = Instance.new("Frame")
			d.AnchorPoint = Vector2.new(0.5, 0.5)
			d.Position = UDim2.fromOffset(X(q[2]), Y(q[3]))
			d.Size = UDim2.fromOffset(if big then 7 else 4, if big then 7 else 4)
			d.BackgroundColor3 = Color3.fromRGB(248, 250, 252)
			d.BorderSizePixel = 0
			d.ZIndex = 5
			local c = Instance.new("UICorner")
			c.CornerRadius = UDim.new(1, 0)
			c.Parent = d
			d.Parent = plot
			if big then
				smallLabel(plot, named[km], X(q[2]) + 6, Y(q[3]) - 12, Color3.fromRGB(248, 250, 252), { Font = Ui.FONT_BOLD })
			end
		end
	end
	-- the storm motions
	local function marker(q: { number }?, label: string, colour: Color3, square: boolean)
		if not q then
			return
		end
		local x, y = X(q[1]), Y(q[2])
		local d = Instance.new("Frame")
		d.AnchorPoint = Vector2.new(0.5, 0.5)
		d.Position = UDim2.fromOffset(x, y)
		d.Size = UDim2.fromOffset(12, 12)
		d.BackgroundTransparency = 1
		d.ZIndex = 6
		local st = Instance.new("UIStroke")
		st.Color = colour
		st.Thickness = 1.8
		st.Parent = d
		if not square then
			local c = Instance.new("UICorner")
			c.CornerRadius = UDim.new(1, 0)
			c.Parent = d
			segment(plot, x - 3, y, x + 3, y, S, S, colour, 1.5, 0, 6)
			segment(plot, x, y - 3, x, y + 3, S, S, colour, 1.5, 0, 6)
		end
		d.Parent = plot
		smallLabel(plot, label, x + 9, y - 7, colour, { Font = Ui.FONT_BOLD, TextSize = 12 })
	end
	marker(rm, "RM", Color3.fromRGB(248, 250, 252), false)
	marker(lm, "LM", COLOURS.lmMark, false)
	marker(mw, "MW", COLOURS.mean, true)
	-- the legend under it
	local at = 0
	for _, band in HODO_BANDS do
		smallLabel(holder, band[4], at, S + 6, band[3])
		at += #band[4] * 7 + 12
	end
	smallLabel(holder, `RM {windFrom(rm)}   LM {windFrom(lm)}   MW {windFrom(mw)}`, 0, S + 22, Ui.TEXT2)
	local key = s.key or {}
	local more = s.more or {}
	smallLabel(holder, `Helicity 0-1 km {num(key.srh01)} · 0-3 km {num(key.srh03)} m²/s² · critical angle {num(more.criticalAngle)}° · rings every 10 kt`, 0, S + 38, Ui.MUTED)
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
	grid.CellSize = UDim2.new(0.2, -6, 0, 80)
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
		-- (the word for how much on a line of its own, so a narrow tile never cuts it off)
		line(name, 5, 12, Ui.MUTED)
		line(value, 20, 22, Ui.TEXT, true)
		line(unit, 45, 11, Ui.MUTED)
		line(note, 60, 11, if hot then Ui.ACCENT else Ui.TEXT2)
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

-- Text padded to a width in characters (string.format's %6s counts bytes: "—", "−" and "≤" are 3 bytes each, which
-- pulled every column after them out of line).
local function padLeft(text: string, width: number): string
	local n = utf8.len(text) or #text
	return string.rep(" ", math.max(0, width - n)) .. text
end
local function padRight(text: string, width: number): string
	local n = utf8.len(text) or #text
	return text .. string.rep(" ", math.max(0, width - n))
end
local function columns(cells: { string }, widths: { number }): string
	local out = {}
	for i, cell in cells do
		table.insert(out, if i == 1 then padRight(cell, widths[1]) else padLeft(cell, widths[i]))
	end
	return table.concat(out, " ")
end

-- The website's tables (soundingPanel soundingTables): the parcels, the wind, the thermodynamics, the composites.
local function table_(parent: Instance, s: any)
	local key, m, more, parcels = s.key or {}, s.motion or {}, s.more or {}, s.parcels or {}
	local function height(v: any, cape: any): string
		return if not (type(cape) == "number" and cape > 0) then "none" else num(v)
	end
	local PARCEL = { 13, 6, 7, 6, 5, 6, 6 }
	local function parcelRow(name: string, q: any): string
		q = q or {}
		return columns({ name, num(q[1]), cinText(q[2]), num(q[3]), num(q[4], 1), height(q[5], q[1]), height(q[6], q[1]) }, PARCEL)
	end
	local function vtpTerms(): string
		local cape, lapse = key.cape03 or more.cape03, key.lapse03
		if type(cape) ~= "number" or type(lapse) ~= "number" then
			return "—"
		end
		return string.format("%.2f × %.2f", math.min(2, math.max(0, cape) / 50), math.max(0, lapse) / 6.5)
	end
	local LAYER = { 13, 6, 9 }
	local function pair(name: string, value: string): string
		return padRight(name, 18) .. value
	end
	local blocks = {
		{
			columns({ "Parcel", "CAPE", "CIN", "LCL m", "LI", "LFC m", "EL m" }, PARCEL),
			parcelRow("Surface", parcels.sb),
			parcelRow("Mixed layer", parcels.ml),
			parcelRow("Most unstable", parcels.mu),
		},
		{
			columns({ "Layer", "SRH", "Shear kt" }, LAYER),
			columns({ "0-1 km", num(key.srh01), num(key.shear01) }, LAYER),
			columns({ "0-3 km", num(key.srh03), num(key.shear03) }, LAYER),
			columns({ "0-6 km", "", num(key.shear06) }, LAYER),
			columns({ "0-8 km", "", num(more.shear08) }, LAYER),
			pair("Right mover", windFrom(m.right)),
			pair("Left mover", windFrom(m.left)),
			pair("Mean wind", windFrom(m.mean)),
			pair("Storm-rel. 4-6 km", `{num(more.srw46)} kt`),
			pair("Critical angle", `{num(more.criticalAngle)}°`),
		},
		{
			pair("Precip. water", `{num(key.pwIn, 2)} in`),
			pair("3CAPE", `{num(more.cape03)} J/kg`),
			pair("DCAPE", `{num(more.dcape)} J/kg`),
			pair("Lapse 0-3 km", `{num(key.lapse03, 1)} °C/km`),
			pair("Lapse 3-6 km", `{num(more.lapse36, 1)} °C/km`),
			pair("Lapse 700-500", `{num(key.lapse75, 1)} °C/km`),
			pair("Freezing level", `{num(key.freezingM)} m`),
			pair("Wet-bulb zero", `{num(more.wetBulbZeroM)} m`),
		},
		{
			pair("Supercell (SCP)", num(key.scp, 1)),
			pair("Tornado (STP)", num(key.stp, 1)),
			pair("Violent (VTP)", num(key.vtp, 1)),
			pair("VTP = STP ×", vtpTerms()),
			pair("Hail (SHIP)", num(more.ship, 1)),
			pair("Wind damage", num(more.windDamage, 1)),
		},
	}
	for _, lines in blocks do
		local l = Ui.text(parent, table.concat(lines, "\n"), { size = 12, mono = true, colour = Ui.TEXT2 })
		l.TextWrapped = false
	end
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
	s.IgnoreGuiInset = false -- (below Roblox's top bar, so its buttons don't cover the title)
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

-- What an older engine's sounding leaves out, worked out from its levels the way the engine does
-- (server/GameSoundings.js): the wind every 250 m to 12 km, the wet-bulb trace, the parcel's LFC and EL pressures
-- and the parcel table from the key numbers.
local function complete(s: any): any
	local ls = s.levels or {}
	local function pressureAt(z: number?): number?
		if type(z) ~= "number" then
			return nil
		end
		for i = 2, #ls do
			if ls[i][2] >= z then
				local a, b = ls[i - 1], ls[i]
				local k = (z - a[2]) / math.max(1, b[2] - a[2])
				return a[1] * (b[1] / a[1]) ^ k
			end
		end
		return nil
	end
	if type(s.hodo) ~= "table" or #s.hodo == 0 then
		local winds = {}
		for _, l in ls do
			if type(l[5]) == "number" and type(l[6]) == "number" then
				local r = math.rad(l[5])
				table.insert(winds, { l[2], -l[6] * math.sin(r), -l[6] * math.cos(r) })
			end
		end
		local hodo = {}
		if #winds > 1 then
			local top = math.min(12000, winds[#winds][1])
			local z = 0
			while z <= top + 1 do
				local u, v = winds[#winds][2], winds[#winds][3]
				for i = 2, #winds do
					local a, b = winds[i - 1], winds[i]
					if z <= b[1] then
						local k = math.clamp((z - a[1]) / math.max(1, b[1] - a[1]), 0, 1)
						u, v = a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k
						break
					end
				end
				table.insert(hodo, { z, u, v })
				z += 250
			end
		end
		s.hodo = hodo
	end
	if type(s.wetBulb) ~= "table" then
		local out = {}
		for _, l in ls do
			local t, td = l[3], l[4]
			if type(t) == "number" and type(td) == "number" then
				local function es(x: number): number
					return 6.112 * math.exp(17.67 * x / (x + 243.5))
				end
				local rh = math.clamp(100 * es(td) / es(t), 0, 100)
				local tw = t * math.atan(0.151977 * math.sqrt(rh + 8.313659)) + math.atan(t + rh) - math.atan(rh - 1.676331) + 0.00391838 * rh ^ 1.5 * math.atan(0.023101 * rh) - 4.686035
				table.insert(out, { l[1], math.min(t, math.max(td, tw)) })
			end
		end
		s.wetBulb = out
	end
	local key = s.key or {}
	s.key = key
	if s.lfcP == nil then
		s.lfcP = pressureAt(key.lfcM)
	end
	if s.elP == nil then
		s.elP = pressureAt(key.elM)
	end
	if type(s.parcels) ~= "table" then
		s.parcels = {
			sb = { key.sbcape },
			ml = { key.mlcape, key.mlcin, key.lclM, nil, key.lfcM, key.elM },
			mu = { key.mucape },
		}
	end
	s.more = s.more or {}
	return s
end

local function render(s: any)
	local scroll = body :: ScrollingFrame
	Ui.clear(scroll)
	local cam = Workspace.CurrentCamera
	local view = if cam then cam.ViewportSize else Vector2.new(1280, 720)
	local box = (screen :: ScreenGui):FindFirstChild("Box") :: Frame
	local wide = view.X >= 900
	local boxW = math.min(view.X - 24, 1120)
	local boxH = math.min(view.Y - 58 - 24, 720) -- (58: Roblox's top bar)
	box.Size = UDim2.fromOffset(boxW, boxH)
	local skewSize = if wide then math.clamp(boxH - 110, 260, 560) else math.clamp(boxW - 120, 200, 520)
	local sideW = if wide then boxW - 24 - (skewSize + 34 + BARB_COLUMN + 8 + 20) else boxW - 30
	local hodoSize = math.clamp(sideW - 10, 220, 380)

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
	hodo.Size = UDim2.new(1, 0, 0, hodoSize + 56)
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
	local ok, err = pcall(render, complete(product))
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
