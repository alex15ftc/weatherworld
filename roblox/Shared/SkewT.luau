--!strict
--[[
	(2026-11-30) Skew-T geometry for the game's sounding view (Client/Modules/Products/SoundingView.luau): where a
	temperature and pressure fall on the plot, the background lines (dry and moist adiabats, mixing-ratio lines) and
	clipping a segment to the plot. The website's axes (js/sounding.js drawSounding): log-pressure up to P_TOP,
	T_LEFT..T_LEFT + T_SPAN across the 1000 hPa line, isotherms leaning SKEW C per tenfold fall in pressure; the
	plot reaches down to P_BOTTOM so a surface above 1000 hPa shows. The Sounding Lab's Diagram.luau draws on the
	same axes. Pixels from the plot's top-left; w, h its size. Pure Luau.
]]

local SkewT = {}

SkewT.P_BOTTOM = 1050
SkewT.P_TOP = 100
SkewT.T_LEFT = -50 -- C at the left edge on the 1000 hPa line
SkewT.T_SPAN = 100 -- C across the plot
SkewT.SKEW = 60 -- C the isotherms lean right per tenfold fall in pressure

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

-- (x, y) in pixels for temperature t (C) at pressure p (hPa): the website's skew (js/sounding.js drawSounding).
function SkewT.point(t: number, p: number, w: number, h: number): (number, number)
	return ((t - SkewT.T_LEFT) + SkewT.SKEW * math.log10(1000 / p)) / SkewT.T_SPAN * w, h - SkewT.up(p, h)
end

-- The temperature (C) at pixel x on pressure p's line.
function SkewT.temperature(x: number, p: number, w: number, _h: number): number
	return x / w * SkewT.T_SPAN + SkewT.T_LEFT - SkewT.SKEW * math.log10(1000 / p)
end

-- The pressure (hPa) at pixel y.
function SkewT.pressure(y: number, h: number): number
	return SkewT.P_BOTTOM / math.exp((h - y) / h * LOG_SPAN)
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
