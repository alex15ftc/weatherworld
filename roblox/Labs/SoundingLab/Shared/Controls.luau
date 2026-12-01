--!strict
--[[
	(2026-11-28) The Sounding Lab's controls: the values a player sets with sliders or types in, and the
	sounding they make (Presets.build's Spec). Each value has a range and step; the client draws a slider and a
	number box for each, grouped as here.

	Winds are set at fixed heights (WIND_HEIGHTS: surface, 1, 3, 6, 9 and 12 km), a direction it blows from and a
	speed in knots each; the hodograph's dots are the same values.

	Pure Luau: tested with lune.
]]

local Presets = require(if script then script.Parent.Presets else "./Presets") :: any

local Controls = {}

export type Control = {
	key: string,
	label: string,
	unit: string,
	min: number,
	max: number,
	step: number,
	group: string,
}

Controls.WIND_HEIGHTS = { 0, 1000, 3000, 6000, 9000, 12000 }

local list: { Control } = {
	{ key = "p0", label = "Pressure", unit = "hPa", min = 800, max = 1040, step = 1, group = "Surface" },
	{ key = "t0", label = "Temperature", unit = "°C", min = -5, max = 45, step = 0.5, group = "Surface" },
	{ key = "td0", label = "Dew point", unit = "°C", min = -20, max = 30, step = 0.5, group = "Surface" },
	{ key = "mixed", label = "Mixed layer", unit = "m", min = 0, max = 4000, step = 50, group = "Boundary layer" },
	{ key = "cap", label = "Cap strength", unit = "K", min = 0, max = 10, step = 0.5, group = "Boundary layer" },
	{ key = "lapse", label = "Lapse rate", unit = "K/km", min = 4, max = 9.5, step = 0.1, group = "Aloft" },
	{ key = "eml", label = "…up to", unit = "km", min = 2, max = 12, step = 0.1, group = "Aloft" },
	{ key = "upper", label = "Upper lapse", unit = "K/km", min = 4, max = 9.5, step = 0.1, group = "Aloft" },
	{ key = "tropopause", label = "Tropopause", unit = "km", min = 8, max = 17, step = 0.1, group = "Aloft" },
	{ key = "moist", label = "Moist depth", unit = "m", min = 0, max = 6000, step = 50, group = "Moisture aloft" },
	{ key = "dry", label = "Drying rate", unit = "K/km", min = 0, max = 15, step = 0.5, group = "Moisture aloft" },
}
-- (2026-11-30, the owner: maxing every speed made 148 mph storms.) A storm moves with the 0-6 km mean wind plus a
-- turn to the right (Planner.motion, Bunkers), so that was the physics; the profile was not. Each height's
-- slider now stops near the strongest winds observed there: ~60 kt at the surface, a ~100 kt low-level jet,
-- ~150 kt at 6 km and jet streaks of ~200+ kt at 9-12 km.
Controls.WIND_MAX = { [0] = 60, [1000] = 100, [3000] = 120, [6000] = 150, [9000] = 200, [12000] = 220 }
for _, z in Controls.WIND_HEIGHTS do
	local name = if z == 0 then "Surface" else string.format("%d km", z // 1000)
	table.insert(list, { key = "dir" .. z, label = name .. " from", unit = "°", min = 0, max = 360, step = 5, group = "Wind" })
	table.insert(list, { key = "kt" .. z, label = name .. " speed", unit = "kt", min = 0, max = Controls.WIND_MAX[z], step = 1, group = "Wind" })
end
Controls.list = list

-- The starting values: a Plains tornado outbreak (moist air under steep lapse rates, a low base, a strong
-- low-level jet veering with height).
Controls.DEFAULT = {
	p0 = 970,
	t0 = 28,
	td0 = 21,
	mixed = 900,
	cap = 1,
	lapse = 8,
	eml = 6,
	upper = 6.5,
	tropopause = 12.5,
	moist = 1200,
	dry = 6,
	dir0 = 150,
	kt0 = 18,
	dir1000 = 185,
	kt1000 = 48,
	dir3000 = 215,
	kt3000 = 50,
	dir6000 = 235,
	kt6000 = 62,
	dir9000 = 245,
	kt9000 = 80,
	dir12000 = 250,
	kt12000 = 95,
}

function Controls.get(key: string): Control?
	for _, c in list do
		if c.key == key then
			return c
		end
	end
	return nil
end

-- A value held to its control's range and step.
function Controls.clamp(key: string, x: number): number
	local c = Controls.get(key)
	if not c then
		return x
	end
	local v = math.clamp(x, c.min, c.max)
	v = c.min + math.floor((v - c.min) / c.step + 0.5) * c.step
	return math.clamp(math.floor(v * 1000 + 0.5) / 1000, c.min, c.max)
end

function Controls.spec(values: { [string]: number }): any
	local v = values
	local wind = {}
	for _, z in Controls.WIND_HEIGHTS do
		table.insert(wind, { z, v["dir" .. z], v["kt" .. z] })
	end
	return {
		p0 = v.p0,
		t0 = v.t0,
		td0 = math.min(v.td0, v.t0),
		mixed = v.mixed,
		cap = v.cap,
		lapse = v.lapse,
		eml = math.max(v.eml * 1000, v.mixed + 300),
		upper = v.upper,
		tropopause = math.max(v.tropopause * 1000, v.eml * 1000 + 500, v.mixed + 1500),
		moist = v.moist,
		dry = v.dry,
		wind = wind,
	}
end

function Controls.rows(values: { [string]: number }): { { number } }
	return Presets.build(Controls.spec(values))
end

-- ─── the controls for a given sounding ───────────────────────────────────────
-- (2026-11-30, the owner: an applied sounding - imported, or the one the storm lab picked for a random or EF
-- storm - should put the sliders where it is.) The surface values are read straight off its first level and
-- the winds off it at each control height. The rest (mixed layer, cap, lapse rates, EML top, tropopause, moist
-- depth, drying) are the controls whose profile (Controls.rows) comes closest to it: a coordinate search on
-- each control's own steps, least squares on T and Td at the sounding's levels (Td weighted half: it is the
-- noisier of the two, and the controls' moisture is only a two-number shape). The sounding itself is not
-- changed; the sliders show its closest controls' profile.

local RD = 287.04
local G = 9.81
local K0 = 273.15
local FIT_KEYS = { "mixed", "cap", "lapse", "eml", "upper", "tropopause", "moist", "dry" }

-- Heights (m AGL) of the rows' levels by the hypsometric equation (virtual temperature ignored: a metre or two).
local function heights(rows: { { number } }): { number }
	local z = { 0 }
	for i = 2, #rows do
		local a, b = rows[i - 1], rows[i]
		local tm = 0.5 * (a[2] + b[2]) + K0
		z[i] = z[i - 1] + RD * tm / G * math.log(a[1] / b[1])
	end
	return z
end

-- A row's {T, Td} at pressure p, linear in log p (nil outside the rows).
local function atP(rows: { { number } }, p: number): (number?, number?)
	for i = 2, #rows do
		local a, b = rows[i - 1], rows[i]
		if p <= a[1] and p >= b[1] then
			local k = math.log(a[1] / p) / math.max(1e-9, math.log(a[1] / b[1]))
			return a[2] + k * (b[2] - a[2]), a[3] + k * (b[3] - a[3])
		end
	end
	return nil, nil
end

-- The winds at the control heights: the knots of the piecewise-linear profile (in u and v, as Presets.build
-- draws it between them) that fits the levels best - least squares, a small linear system.
local function fitWinds(rows: { { number } }, z: { number }, v: { [string]: number })
	local H = Controls.WIND_HEIGHTS
	local n = #H
	-- each level's weights on the knots
	local function weights(h: number): { number }
		local w = table.create(n, 0)
		if h <= H[1] then
			w[1] = 1
		elseif h >= H[n] then
			w[n] = 1
		else
			for j = 2, n do
				if h <= H[j] then
					local k = (h - H[j - 1]) / (H[j] - H[j - 1])
					w[j - 1], w[j] = 1 - k, k
					break
				end
			end
		end
		return w
	end
	local A = {}
	for i = 1, n do
		A[i] = table.create(n + 2, 0)
	end
	for i, r in rows do
		if z[i] <= H[n] + 2000 then
			local w = weights(z[i])
			for a = 1, n do
				if w[a] ~= 0 then
					for b = 1, n do
						A[a][b] += w[a] * w[b]
					end
					A[a][n + 1] += w[a] * r[4]
					A[a][n + 2] += w[a] * r[5]
				end
			end
		end
	end
	-- (a knot no level reaches keeps its neighbour's value: a small pull to it)
	for a = 1, n do
		A[a][a] += 1e-3
		local nb = if a > 1 then a - 1 else a + 1
		A[a][nb] -= 1e-3
	end
	-- Gaussian elimination with partial pivoting, two right-hand sides
	for c = 1, n do
		local piv = c
		for r = c + 1, n do
			if math.abs(A[r][c]) > math.abs(A[piv][c]) then
				piv = r
			end
		end
		A[c], A[piv] = A[piv], A[c]
		local d = A[c][c]
		if math.abs(d) < 1e-12 then
			return false
		end
		for r = 1, n do
			if r ~= c then
				local f = A[r][c] / d
				if f ~= 0 then
					for k = c, n + 2 do
						A[r][k] -= f * A[c][k]
					end
				end
			end
		end
	end
	for j = 1, n do
		local u, w = A[j][n + 1] / A[j][j], A[j][n + 2] / A[j][j]
		local kt = math.sqrt(u * u + w * w) / 0.514444
		local dir = if kt < 0.5 then 0 else math.deg(math.atan2(-u, -w)) % 360
		v["dir" .. H[j]] = Controls.clamp("dir" .. H[j], dir % 360)
		v["kt" .. H[j]] = Controls.clamp("kt" .. H[j], kt)
	end
	return true
end

-- First guesses for the thermodynamic controls, read off the sounding (the search below starts from these and
-- from the defaults, and keeps the better).
local function guess(rows: { { number } }, z: { number }, base: { [string]: number }): { [string]: number }
	local v = table.clone(base)
	local function theta(r: { number }): number
		return (r[2] + K0) * (1000 / r[1]) ^ 0.2857
	end
	local th0 = theta(rows[1])
	local mixed = 0
	for i = 2, #rows do
		if theta(rows[i]) > th0 + 0.5 then
			break
		end
		mixed = z[i]
	end
	v.mixed = Controls.clamp("mixed", mixed)
	local function tAt(h: number): number
		for i = 2, #rows do
			if h <= z[i] then
				local k = (h - z[i - 1]) / math.max(1e-6, z[i] - z[i - 1])
				return rows[i - 1][2] + k * (rows[i][2] - rows[i - 1][2])
			end
		end
		return rows[#rows][2]
	end
	local tMix = tAt(v.mixed)
	v.cap = Controls.clamp("cap", tAt(v.mixed + 300) - tMix)
	-- the tropopause: the lowest height above 6 km over which it stops cooling (< 2 K/km for 1.5 km)
	local trop = 12500
	for i = 1, #rows do
		if z[i] > 6000 and z[i] < 17000 then
			if (tAt(z[i]) - tAt(z[i] + 1500)) / 1.5 < 2 then
				trop = z[i]
				break
			end
		end
	end
	v.tropopause = Controls.clamp("tropopause", trop / 1000)
	local eml = math.clamp(math.min(6000, trop - 2000), v.mixed + 800, 12000)
	v.eml = Controls.clamp("eml", eml / 1000)
	local lo = v.mixed + 300
	v.lapse = Controls.clamp("lapse", (tAt(lo) - tAt(eml)) / math.max(0.5, (eml - lo) / 1000))
	v.upper = Controls.clamp("upper", (tAt(eml) - tAt(trop)) / math.max(0.5, (trop - eml) / 1000))
	-- moisture above the mixed layer: how deep it stays near the controls' moist depression, then how fast it dries
	local moist, dry = 0, base.dry
	for i = 1, #rows do
		local above = z[i] - v.mixed
		if above > 0 then
			local dep = rows[i][2] - rows[i][3]
			if dep > 1.5 + 1.5 * above / 1000 + 2 then
				break
			end
			moist = above
		end
	end
	local function depAt(h: number): number
		for i = 2, #rows do
			if h <= z[i] then
				local k = (h - z[i - 1]) / math.max(1e-6, z[i] - z[i - 1])
				local a, b = rows[i - 1], rows[i]
				return (a[2] - a[3]) + k * ((b[2] - b[3]) - (a[2] - a[3]))
			end
		end
		return rows[#rows][2] - rows[#rows][3]
	end
	local top = v.mixed + moist
	dry = (depAt(top + 2000) - depAt(top)) / 2
	v.moist = Controls.clamp("moist", moist)
	v.dry = Controls.clamp("dry", dry)
	return v
end

function Controls.fit(rows: { { number } }): { [string]: number }
	local v = table.clone(Controls.DEFAULT)
	if #rows < 2 then
		return v
	end
	v.p0 = Controls.clamp("p0", rows[1][1])
	v.t0 = Controls.clamp("t0", rows[1][2])
	v.td0 = Controls.clamp("td0", math.min(rows[1][3], rows[1][2]))
	local z = heights(rows)
	fitWinds(rows, z, v)
	-- the rest: the closest controls' profile (levels from the surface to 100 hPa)
	local target = {}
	for _, r in rows do
		if r[1] >= 100 then
			table.insert(target, r)
		end
	end
	local function cost(values: { [string]: number }): number
		local ok, built = pcall(Controls.rows, values)
		if not ok then
			return math.huge
		end
		local sum, n = 0, 0
		for _, r in target do
			local t, td = atP(built, r[1])
			if t and td then
				sum += (t - r[2]) ^ 2 + 0.5 * (td - r[3]) ^ 2
				n += 1
			end
		end
		return if n > 0 then sum / n else math.huge
	end
	local function search(start: { [string]: number }): ({ [string]: number }, number)
		local s = table.clone(start)
		local best = cost(s)
		for _ = 1, 10 do
			local moved = false
			for _, key in FIT_KEYS do
				local c = Controls.get(key) :: Control
				for _, mult in { 16, 4, 1 } do
					for _, sign in { 1, -1 } do
						-- keep going while it helps
						while true do
							local was = s[key]
							local try = Controls.clamp(key, was + sign * mult * c.step)
							if try == was then
								break
							end
							s[key] = try
							local e = cost(s)
							if e < best - 1e-6 then
								best = e
								moved = true
							else
								s[key] = was
								break
							end
						end
					end
				end
			end
			if not moved then
				break
			end
		end
		return s, best
	end
	local a, ea = search(v)
	local b, eb = search(guess(rows, z, v))
	return if eb < ea then b else a
end

return Controls
