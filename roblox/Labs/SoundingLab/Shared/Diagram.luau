--!strict
--[[
	(2026-11-28) The Sounding Lab's diagram geometry: where a temperature and pressure fall on the Skew-T, the
	background lines (dry and moist adiabats, mixing-ratio lines) and clipping a segment to the plot - all
	pure, so the client only draws.

	Skew-T: log-pressure up the plot from P_BOTTOM to P_TOP, temperature T_LEFT..T_LEFT + T_SPAN across the
	1000 hPa line, isotherms leaning SKEW C per tenfold fall in pressure: the website's axes (js/sounding.js
	drawSounding; 2026-11-30, was 90 C across and 45 degrees), shared with the game's Shared/SkewT.luau.
	Coordinates are in pixels from the plot's top-left; w, h the plot's size.

	Pure Luau: tested with lune.
]]

local Sounding = require(if script then script.Parent.Parent.Tornado.Sounding else "../Tornado/Sounding") :: any

local Diagram = {}

Diagram.P_BOTTOM = 1050
Diagram.P_TOP = 100
Diagram.T_LEFT = -50 -- C at the left edge on the 1000 hPa line
Diagram.T_SPAN = 100 -- C across the plot
Diagram.SKEW = 60 -- C the isotherms lean right per tenfold fall in pressure

local K0 = 273.15
local RD = 287.04
local CP = 1005.7
local LV = 2.501e6
local EPS = 0.622
local LOG_SPAN = math.log(Diagram.P_BOTTOM / Diagram.P_TOP)

-- Pixels above the plot's bottom edge for pressure p.
function Diagram.up(p: number, h: number): number
	return h * math.log(Diagram.P_BOTTOM / p) / LOG_SPAN
end

-- (x, y) in pixels for temperature t (C) at pressure p (hPa): the website's skew (js/sounding.js drawSounding).
function Diagram.point(t: number, p: number, w: number, h: number): (number, number)
	return ((t - Diagram.T_LEFT) + Diagram.SKEW * math.log10(1000 / p)) / Diagram.T_SPAN * w, h - Diagram.up(p, h)
end

-- The temperature (C) at pixel x on pressure p's line.
function Diagram.temperature(x: number, p: number, w: number, _h: number): number
	return x / w * Diagram.T_SPAN + Diagram.T_LEFT - Diagram.SKEW * math.log10(1000 / p)
end

-- The pressure (hPa) at pixel y.
function Diagram.pressure(y: number, h: number): number
	return Diagram.P_BOTTOM / math.exp((h - y) / h * LOG_SPAN)
end

-- A dry adiabat: {p, T C} from P_BOTTOM up to P_TOP for potential temperature theta (K).
function Diagram.dryAdiabat(theta: number): { { number } }
	local out = {}
	local p = Diagram.P_BOTTOM
	while p >= Diagram.P_TOP do
		table.insert(out, { p, theta * (p / 1000) ^ (RD / CP) - K0 })
		p -= 25
	end
	return out
end

-- A pseudo-adiabat through temperature t (C) at 1000 hPa, up to 200 hPa (and down to P_BOTTOM).
function Diagram.moistAdiabat(t1000: number): { { number } }
	local function slope(t: number, p: number): number -- dT/dp (K/hPa)
		local rs = Sounding.mixingRatio(Sounding.satVapour(t), p)
		return (RD * t + LV * rs) / (p * (CP + LV * LV * rs * EPS / (RD * t * t)))
	end
	local up: { { number } } = {}
	local t, p = t1000 + K0, 1000
	while p >= 200 do
		table.insert(up, { p, t - K0 })
		local dp = -10
		local k1 = slope(t, p)
		local k2 = slope(t + 0.5 * dp * k1, p + 0.5 * dp)
		t += dp * k2
		p += dp
	end
	local down: { { number } } = {}
	t, p = t1000 + K0, 1000
	while p < Diagram.P_BOTTOM do
		local dp = 10
		local k1 = slope(t, p)
		local k2 = slope(t + 0.5 * dp * k1, p + 0.5 * dp)
		t += dp * k2
		p += dp
		table.insert(down, 1, { p, t - K0 })
	end
	for _, pt in up do
		table.insert(down, pt)
	end
	return down
end

-- A saturation mixing-ratio line for w g/kg, from P_BOTTOM to 600 hPa.
function Diagram.mixingLine(w: number): { { number } }
	local out = {}
	local p = Diagram.P_BOTTOM
	while p >= 600 do
		table.insert(out, { p, Sounding.dewPoint(w / 1000, p) - K0 })
		p -= 50
	end
	return out
end

-- A segment clipped to the box [0, w] x [0, h] (Liang-Barsky), or nil when it lies outside.
function Diagram.clip(x1: number, y1: number, x2: number, y2: number, w: number, h: number): (number?, number?, number?, number?)
	local dx, dy = x2 - x1, y2 - y1
	local t0, t1 = 0, 1
	local checks = { { -dx, x1 }, { dx, w - x1 }, { -dy, y1 }, { dy, h - y1 } }
	for _, c in checks do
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

return Diagram
