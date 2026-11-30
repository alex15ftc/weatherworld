--!strict
--[[
	(2026-11-28) The Sounding Lab's preset environments. Each is built from a few numbers a forecaster would
	describe it by - the surface air, how deep the mixed layer is, a cap, the lapse rate aloft, the moisture
	above the mixed layer and a wind profile - rather than typed in level by level, so they are easy to tune.

	Levels every 25 hPa from the surface to 100 hPa (as Planner's made soundings), heights by the hypsometric
	equation. Rows: {p hPa, T C, Td C, u, v m/s}, surface first - the storm lab's format.

	These are idealised types, not copies of real days: a real sounding can be pasted in (Parse).

	Pure Luau: tested with lune.
]]

local Sounding = require(if script then script.Parent.Parent.Tornado.Sounding else "../Tornado/Sounding") :: any

local Presets = {}

local RD = 287.04
local G = 9.81
local K0 = 273.15
local KT = 0.514444

export type Wind = { number } -- {z m AGL, direction from (deg), speed kt}
export type Spec = {
	p0: number, -- surface pressure, hPa
	t0: number, -- surface temperature, C
	td0: number, -- surface dew point, C
	mixed: number, -- m: top of the well-mixed (dry adiabatic, constant mixing ratio) layer
	cap: number?, -- K: an inversion on top of the mixed layer (the cap), over CAP_DEPTH
	lapse: number, -- K/km above the mixed layer to `eml` (an elevated mixed layer: ~8-9)
	eml: number?, -- m: where that lapse rate gives way to `upper` (default 6,000)
	upper: number?, -- K/km from there to the tropopause (default 6.5)
	moist: number?, -- m above the mixed layer that stays moist (dew point depression growing slowly)
	dry: number?, -- K/km the dew point depression grows above that (default 6)
	tropopause: number?, -- m (default 12,500)
	wind: { Wind }, -- the hodograph, low to high
}

export type Preset = { name: string, blurb: string, spec: Spec }

local CAP_DEPTH = 300 -- m

local function windAt(ws: { Wind }, z: number): (number, number)
	local function uv(w: Wind): (number, number)
		local s, r = w[3] * KT, math.rad(w[2])
		return -s * math.sin(r), -s * math.cos(r)
	end
	if z <= ws[1][1] then
		return uv(ws[1])
	end
	for i = 2, #ws do
		if z <= ws[i][1] then
			local a, b = ws[i - 1], ws[i]
			local k = (z - a[1]) / math.max(1e-6, b[1] - a[1])
			local au, av = uv(a)
			local bu, bv = uv(b)
			return au + k * (bu - au), av + k * (bv - av)
		end
	end
	return uv(ws[#ws])
end

function Presets.build(s: Spec): { { number } }
	local ps = { s.p0 }
	local p = math.floor(s.p0 / 25) * 25
	if p >= s.p0 - 5 then
		p -= 25
	end
	while p >= 100 do
		table.insert(ps, p)
		p -= 25
	end
	local trop = s.tropopause or 12500
	local cap = s.cap or 0
	local tMix = s.t0 - 9.8e-3 * s.mixed
	local tCap = tMix + cap
	local eml = math.max(s.eml or 6000, s.mixed + CAP_DEPTH)
	local upper = s.upper or 6.5
	local tEml = tCap - s.lapse * (eml - s.mixed - CAP_DEPTH) / 1000
	local tTrop = tEml - upper * (trop - eml) / 1000
	local function tempAt(z: number): number
		if z <= s.mixed then
			return s.t0 - 9.8e-3 * z
		elseif z <= s.mixed + CAP_DEPTH then
			return tMix + cap * (z - s.mixed) / CAP_DEPTH
		elseif z <= eml then
			return tCap - s.lapse * (z - s.mixed - CAP_DEPTH) / 1000
		elseif z <= trop then
			return tEml - upper * (z - eml) / 1000
		end
		return tTrop + 1.0 * (z - trop) / 1000 -- (a stable stratosphere)
	end
	local q0 = Sounding.mixingRatio(Sounding.satVapour(s.td0 + K0), s.p0)
	local moist = s.moist or 1500
	local dry = s.dry or 6
	local rows = table.create(#ps)
	local z = 0
	for i, pi in ps do
		if i > 1 then
			local prev = ps[i - 1]
			local t1 = tempAt(z) + K0
			local dz = RD * t1 / G * math.log(prev / pi)
			for _ = 1, 3 do
				dz = RD * (0.5 * (t1 + tempAt(z + dz) + K0)) / G * math.log(prev / pi)
			end
			z += dz
		end
		local t = tempAt(z)
		local td
		if z <= s.mixed then
			td = math.min(t, Sounding.dewPoint(q0, pi) - K0)
		else
			local above = z - s.mixed
			local dep = 1.5 + 1.5 * math.min(above, moist) / 1000 + dry * math.max(0, above - moist) / 1000
			-- (the cap's top is dry: the elevated mixed layer's air)
			if cap > 0 and above <= CAP_DEPTH * 1.5 then
				dep += cap * 2
			end
			td = math.min(Sounding.dewPoint(q0, pi) - K0, t - math.min(35, dep))
		end
		local u, v = windAt(s.wind, z)
		table.insert(rows, { pi, math.floor(t * 10 + 0.5) / 10, math.floor(td * 10 + 0.5) / 10, u, v })
	end
	return rows
end

Presets.list = {
	{
		name = "Tornado outbreak",
		blurb = "Moist, warm surface air under steep lapse rates, a low cloud base and a strong low-level jet turning with height: the classic Plains outbreak.",
		spec = {
			p0 = 970,
			t0 = 28,
			td0 = 21,
			mixed = 900,
			cap = 1,
			lapse = 8,
			moist = 1200,
			wind = {
				{ 0, 150, 18 },
				{ 500, 170, 38 },
				{ 1000, 185, 48 },
				{ 3000, 215, 50 },
				{ 6000, 235, 62 },
				{ 9000, 245, 80 },
				{ 12000, 250, 95 },
			},
		},
	},
	{
		name = "High shear, low CAPE",
		blurb = "A cool-season Southeast setup: modest instability but very strong, turning winds. Fast-moving, low-topped supercells and lines.",
		spec = {
			p0 = 1000,
			t0 = 21,
			td0 = 18,
			mixed = 500,
			lapse = 6,
			moist = 2500,
			dry = 4,
			wind = {
				{ 0, 170, 25 },
				{ 1000, 205, 55 },
				{ 3000, 225, 65 },
				{ 6000, 240, 80 },
				{ 10000, 245, 110 },
			},
		},
	},
	{
		name = "High-based dryline",
		blurb = "Hot, deeply mixed air with a high cloud base: big instability and moderate shear. Photogenic, low-precipitation supercells; tornadoes are less likely.",
		spec = {
			p0 = 900,
			t0 = 34,
			td0 = 13,
			mixed = 2600,
			lapse = 8.5,
			eml = 7000,
			moist = 800,
			wind = {
				{ 0, 170, 15 },
				{ 1000, 185, 20 },
				{ 3000, 225, 30 },
				{ 6000, 250, 48 },
				{ 10000, 255, 70 },
			},
		},
	},
	{
		name = "Derecho",
		blurb = "Very unstable, moist air with strong, nearly straight westerly flow: storms merge into a bowing line with damaging wind.",
		spec = {
			p0 = 980,
			t0 = 33,
			td0 = 23,
			mixed = 1300,
			lapse = 7.5,
			moist = 1500,
			wind = {
				{ 0, 250, 15 },
				{ 1000, 270, 32 },
				{ 3000, 285, 45 },
				{ 6000, 290, 52 },
				{ 10000, 290, 60 },
			},
		},
	},
	{
		name = "Summer pulse storms",
		blurb = "Hot and humid with weak winds: storms pop up, rain out and die within an hour.",
		spec = {
			p0 = 1010,
			t0 = 32,
			td0 = 23,
			mixed = 1200,
			lapse = 6.3,
			moist = 2500,
			dry = 3,
			wind = {
				{ 0, 200, 5 },
				{ 3000, 230, 10 },
				{ 6000, 260, 14 },
				{ 10000, 270, 20 },
			},
		},
	},
	{
		name = "Capped (bust day)",
		blurb = "The outbreak's ingredients under a strong cap: huge CAPE that the air can't reach. Nothing happens unless something breaks the cap.",
		spec = {
			p0 = 970,
			t0 = 29,
			td0 = 21,
			mixed = 1100,
			cap = 6,
			lapse = 8.5,
			moist = 300,
			wind = {
				{ 0, 160, 15 },
				{ 1000, 190, 40 },
				{ 3000, 220, 45 },
				{ 6000, 240, 60 },
				{ 12000, 250, 90 },
			},
		},
	},
} :: { Preset }

function Presets.rows(name: string): { { number } }?
	for _, pr in Presets.list do
		if pr.name == name then
			return Presets.build(pr.spec)
		end
	end
	return nil
end

return Presets
