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
for _, z in Controls.WIND_HEIGHTS do
	local name = if z == 0 then "Surface" else string.format("%d km", z // 1000)
	table.insert(list, { key = "dir" .. z, label = name .. " from", unit = "°", min = 0, max = 360, step = 5, group = "Wind" })
	table.insert(list, { key = "kt" .. z, label = name .. " speed", unit = "kt", min = 0, max = 160, step = 1, group = "Wind" })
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

return Controls
