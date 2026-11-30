--!strict
--[[
	(2026-11-30) Skew-T geometry for the game's sounding view (Client/Modules/Products/SoundingView.luau): where a
	temperature and pressure fall on the plot, the background lines (dry and moist adiabats, mixing-ratio lines) and
	clipping a segment to the plot. The same plot as the Sounding Lab's (Labs/SoundingLab/Shared/Diagram.luau, which
	takes its moist physics from the storm lab's Tornado/Sounding): log-pressure up from P_BOTTOM to P_TOP,
	temperature T_LEFT..T_LEFT + T_SPAN across the bottom, isotherms leaning 45 degrees on a square plot. Pixels
	from the plot's top-left; w, h its size. Pure Luau.
]]

local SkewT = {}

SkewT.P_BOTTOM = 1050
SkewT.P_TOP = 100
SkewT.T_LEFT = -40
SkewT.T_SPAN = 90

local K0 = 273.15
local RD = 287.04
local CP = 1005.7
local LV = 2.501e6
local EPS = 0.622
local LOG_SPAN = math.log(SkewT.P_BOTTOM / SkewT.P_TOP)

-- Saturation vapour pressure (Pa) at t (K), Bolton (1980).
function SkewT.satVapour(t: number): number
	return 611.2 * math.exp(17.67 * (t - K0) / (t - 29.65))
end
-- Mixing ratio (kg/kg) of vapour pressure e (Pa) at p (hPa).
function SkewT.mixingRatio(e: number, p: number): number
	return EPS * e / math.max(1, p * 100 - e)
end
-- Dew point (K) of mixing ratio q (kg/kg) at p (hPa).
function SkewT.dewPoint(q: number, p: number): number
	local e = q * p * 100 / (EPS + q)
	local l = math.log(math.max(1e-6, e) / 611.2)
	return K0 + 243.5 * l / (17.67 - l)
end

-- Pixels above the plot's bottom edge for pressure p.
function SkewT.up(p: number, h: number): number
	return h * math.log(SkewT.P_BOTTOM / p) / LOG_SPAN
end

-- (x, y) in pixels for temperature t (C) at pressure p (hPa).
function SkewT.point(t: number, p: number, w: number, h: number): (number, number)
	local up = SkewT.up(p, h)
	return (t - SkewT.T_LEFT) / SkewT.T_SPAN * w + up * (w / h), h - up
end

-- A dry adiabat: {p, T C} from P_BOTTOM up to P_TOP for potential temperature theta (K).
function SkewT.dryAdiabat(theta: number, step: number?): { { number } }
	local out = {}
	local p = SkewT.P_BOTTOM
	while p >= SkewT.P_TOP do
		table.insert(out, { p, theta * (p / 1000) ^ (RD / CP) - K0 })
		p -= step or 50
	end
	return out
end

-- A pseudo-adiabat through t1000 (C) at 1000 hPa, from P_BOTTOM up to 200 hPa, every `every` hPa.
function SkewT.moistAdiabat(t1000: number, every: number?): { { number } }
	local function slope(t: number, p: number): number -- dT/dp (K/hPa)
		local rs = SkewT.mixingRatio(SkewT.satVapour(t), p)
		return (RD * t + LV * rs) / (p * (CP + LV * LV * rs * EPS / (RD * t * t)))
	end
	local function step(t: number, p: number, dp: number): number
		local k1 = slope(t, p)
		return t + dp * slope(t + 0.5 * dp * k1, p + 0.5 * dp)
	end
	local keep = every or 50
	local out: { { number } } = {}
	local t, p = t1000 + K0, 1000
	-- (down to the plot's bottom first)
	local down: { { number } } = {}
	while p < SkewT.P_BOTTOM do
		t = step(t, p, 10)
		p += 10
		table.insert(down, 1, { p, t - K0 })
	end
	for _, pt in down do
		table.insert(out, pt)
	end
	t, p = t1000 + K0, 1000
	while p >= 200 do
		if p % keep == 0 then
			table.insert(out, { p, t - K0 })
		end
		t = step(t, p, -10)
		p -= 10
	end
	return out
end

-- A saturation mixing-ratio line for w g/kg, from P_BOTTOM to 600 hPa.
function SkewT.mixingLine(w: number): { { number } }
	local out = {}
	local p = SkewT.P_BOTTOM
	while p >= 600 do
		table.insert(out, { p, SkewT.dewPoint(w / 1000, p) - K0 })
		p -= 75
	end
	return out
end

-- A segment clipped to the box [0, w] x [0, h] (Liang-Barsky), or nil when it lies outside.
function SkewT.clip(x1: number, y1: number, x2: number, y2: number, w: number, h: number): (number?, number?, number?, number?)
	local dx, dy = x2 - x1, y2 - y1
	local t0, t1 = 0, 1
	for _, c in { { -dx, x1 }, { dx, w - x1 }, { -dy, y1 }, { dy, h - y1 } } do
		local pp, q = c[1], c[2]
		if pp == 0 then
			if q < 0 then
				return nil, nil, nil, nil
			end
		else
			local r = q / pp
			if pp < 0 then
				if r > t1 then
					return nil, nil, nil, nil
				end
				t0 = math.max(t0, r)
			else
				if r < t0 then
					return nil, nil, nil, nil
				end
				t1 = math.min(t1, r)
			end
		end
	end
	return x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy
end

return SkewT
