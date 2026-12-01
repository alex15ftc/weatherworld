--!strict
--[[
	(2026-11-28) The Sounding Lab's analysis: everything a forecaster reads off a Skew-T and hodograph, worked
	out with the storm lab's own physics so the numbers shown are the ones the storm is built from.

	A sounding is the storm lab's rows: { {p hPa, T C, Td C, u m/s east, v m/s north}, ... }, surface first.

	  Thermodynamics  Tornado/Sounding: heights by the hypsometric equation, Bolton's LCL, and the updraft's
	                  parcel (Sounding.ascent) for the surface-based and mixed-layer parcels. The most-unstable
	                  parcel starts above the ground, which Sounding.ascent can't do, so `lift` here repeats its
	                  steps (dry adiabat to the LCL, then the pseudo-adiabat, against the virtual temperature)
	                  from any height - with z0 = 0 it gives Sounding.ascent's numbers (tests/soundinglab.spec).
	  Kinematics      Tornado/Planner: the Bunkers right-mover (Planner.motion) and storm-relative helicity
	                  (Planner.helicity), exactly as the planned storms use them.
	  Composites      fixed-layer STP (Thompson et al. 2012) and an approximate SCP (0-3 km SRH and 0-6 km shear
	                  in place of the effective layer).

	Storm mode and the tornado hint are rules of thumb on those numbers (labelled as such in the UI), not physics.

	Pure Luau (no Roblox APIs): tested with lune.
]]

local Sounding = require(if script then script.Parent.Parent.Tornado.Sounding else "../Tornado/Sounding") :: any
local Planner = require(if script then script.Parent.Parent.Tornado.Planner else "../Tornado/Planner") :: any

local Analysis = {}

local RD = 287.04
local CP = 1005.7
local G = 9.81
local EPS = 0.622
local LV = 2.501e6
local K0 = 273.15
local KAPPA = RD / CP
local STEP = 50 -- m (Sounding.ascent's)

export type Rows = { { number } }
export type Level = { p: number, t: number, q: number, u: number, v: number, z: number }
export type Profile = { levels: { Level }, surface: number }

export type Lift = {
	z0: number, -- m AGL the parcel starts from
	lcl: number, -- m AGL
	lfc: number?,
	el: number?,
	cape: number, -- J/kg
	cin: number, -- J/kg (negative)
	path: { { number } }, -- {p hPa, T C} of the parcel, every PATH_EVERY m
}

local PATH_EVERY = 200 -- m

-- The environment at height z (m AGL): p (hPa), T (K), Tv (K), q, u, v.
function Analysis.at(prof: Profile, z: number): (number, number, number, number, number, number)
	local ls = prof.levels
	if z <= ls[1].z then
		local l = ls[1]
		return l.p, l.t, l.t * (1 + 0.61 * l.q), l.q, l.u, l.v
	end
	for i = 2, #ls do
		local a, b = ls[i - 1], ls[i]
		if z <= b.z then
			local k = (z - a.z) / math.max(1e-6, b.z - a.z)
			local t = a.t + k * (b.t - a.t)
			local q = a.q + k * (b.q - a.q)
			return a.p * (b.p / a.p) ^ k, t, t * (1 + 0.61 * q), q, a.u + k * (b.u - a.u), a.v + k * (b.v - a.v)
		end
	end
	local l = ls[#ls]
	return l.p, l.t, l.t * (1 + 0.61 * l.q), l.q, l.u, l.v
end

-- The height (m AGL) of pressure p (hPa).
function Analysis.heightOf(prof: Profile, p: number): number
	local ls = prof.levels
	if p >= ls[1].p then
		return 0
	end
	for i = 2, #ls do
		local a, b = ls[i - 1], ls[i]
		if p >= b.p then
			local k = math.log(a.p / p) / math.max(1e-9, math.log(a.p / b.p))
			return a.z + k * (b.z - a.z)
		end
	end
	return ls[#ls].z
end

--[[
	A parcel lifted from height z0 with temperature t (K) and mixing ratio q: Sounding.ascent's steps from any
	height. CAPE is the positive buoyancy from the LFC to the (last) equilibrium level, CIN the negative
	buoyancy below the LFC.
]]
function Analysis.lift(prof: Profile, z0: number, t0: number, q0: number): Lift
	local p0 = (Analysis.at(prof, z0))
	local lclRel = Sounding.lcl({ t = t0, q = q0, p = p0 })
	local lcl = z0 + lclRel
	local zTop = prof.levels[#prof.levels].z
	local tLcl = t0 - G / CP * lclRel
	local t, z = t0, z0
	-- every step's buoyancy (m/s2), from the start up
	local samples: { { number } } = {}
	local path: { { number } } = {}
	local nextPath = z0
	while z < zTop do
		local p, _, tve = Analysis.at(prof, z)
		local q
		if z < lcl then
			t = t0 - G / CP * (z - z0)
			q = q0
		else
			if z - STEP < lcl then
				t = tLcl
			end
			q = Sounding.mixingRatio(Sounding.satVapour(t), p)
		end
		if z >= nextPath then
			table.insert(path, { p, t - K0 })
			nextPath += PATH_EVERY
		end
		table.insert(samples, { z, G * (t * (1 + 0.61 * q) - tve) / tve })
		if z >= lcl then
			local rs = Sounding.mixingRatio(Sounding.satVapour(t), p)
			local gm = G * (1 + LV * rs / (RD * t)) / (CP + LV * LV * rs * EPS / (RD * t * t))
			t -= gm * STEP
		end
		z += STEP
	end
	--[[
		(2026-11-30) The LFC, EL, CAPE and CIN as MetPy takes them by default ("top"): the EL is the top of the
		highest buoyant layer at or above the LCL; the LFC is the bottom of that layer (no lower than the LCL - a
		parcel buoyant through its LCL has its LFC there); CAPE is the buoyancy from the LFC to the EL, CIN all the
		negative buoyancy below the LFC. (It took the LFC as the first turn from sinking to rising at or above the
		LCL: a parcel already buoyant below its LCL - the storm lab's own soundings, with a superadiabatic layer at
		the ground - got none and no CAPE; and a parcel buoyant just above its LCL under a cap had the cap counted
		as neither, so a capped day showed CIN near 0.)
	]]
	local top: number? = nil
	for i = #samples, 1, -1 do
		local s = samples[i]
		if s[1] < lcl then
			break
		end
		if s[2] > 0 then
			top = i
			break
		end
	end
	if not top then
		local cin = 0
		for _, s in samples do
			if s[2] < 0 then
				cin += s[2] * STEP
			end
		end
		return { z0 = z0, lcl = lcl, lfc = nil, el = nil, cape = 0, cin = cin, path = path }
	end
	local bottom = top
	while bottom > 1 and samples[bottom - 1][2] > 0 and samples[bottom - 1][1] >= lcl do
		bottom -= 1
	end
	local lfc = samples[bottom][1]
	local el = if top < #samples then samples[top + 1][1] else zTop
	local cape, cin = 0, 0
	for i, s in samples do
		if i < bottom then
			if s[2] < 0 then
				cin += s[2] * STEP
			end
		elseif i <= top then
			cape += s[2] * STEP
		end
	end
	return { z0 = z0, lcl = lcl, lfc = lfc, el = el, cape = cape, cin = cin, path = path }
end

local function thetaE(t: number, q: number, p: number): number
	-- (Bolton 1980, eq. 43, with the LCL temperature from his eq. 15 via Sounding.lcl's height)
	local td = math.min(t, Sounding.dewPoint(q, p))
	local tl = if t - td < 1e-3 then t else 1 / (1 / (td - 56) + math.log(t / td) / 800) + 56
	local r = q * 1000
	return t * (1000 / p) ^ (0.2854 * (1 - 0.00028 * r)) * math.exp((3.376 / tl - 0.00254) * r * (1 + 0.00081 * r))
end

export type Result = {
	profile: Profile,
	sb: Lift,
	ml: Lift,
	mu: Lift,
	sbAscent: any, -- Sounding.ascent's own (the storm lab's updraft: peak, top)
	mlAscent: any,
	lapse03: number, -- K/km
	lapse75: number, -- K/km, 700-500 hPa
	pw: number, -- mm
	freezing: number?, -- m AGL
	shear01: number, -- m/s bulk
	shear03: number,
	shear06: number,
	rm: { number }, -- Bunkers right-mover {u, v}
	lm: { number },
	mean: { number }, -- 0-6 km mean wind
	srh01: number, -- m2/s2, right-mover
	srh03: number,
	turning: number, -- m2/s2: 0-3 km helicity for a storm moving with the mean wind (the hodograph's curvature)
	stp: number,
	scp: number,
	mode: string,
	modeNote: string,
	ef: number?, -- the tornado hint (nil: none expected)
	efNote: string,
}

local function bulk(prof: Profile, z: number): number
	local _, _, _, _, u0, v0 = Analysis.at(prof, 0)
	local _, _, _, _, u1, v1 = Analysis.at(prof, z)
	return math.sqrt((u1 - u0) ^ 2 + (v1 - v0) ^ 2)
end

-- Planner.motion's layers, with the left-mover as well (the right-mover is Planner.motion's own).
local function motion(rows: Rows, prof: Profile): ({ number }, { number }, { number })
	local ls = prof.levels
	local function mean(lo: number, hi: number): (number, number)
		local su, sv, n = 0, 0, 0
		for _, l in ls do
			if l.z >= lo and l.z <= hi then
				su += l.u
				sv += l.v
				n += 1
			end
		end
		if n == 0 then
			return 0, 0
		end
		return su / n, sv / n
	end
	local mu, mv = mean(0, 6000)
	local lu, lv = mean(0, 500)
	local hu, hv = mean(5500, 6500)
	local su, sv = hu - lu, hv - lv
	local s = math.max(1e-6, math.sqrt(su * su + sv * sv))
	local ru, rv = Planner.motion(rows)
	return { ru, rv }, { mu - 7.5 * sv / s, mv + 7.5 * su / s }, { mu, mv }
end

-- Fixed-layer significant tornado parameter (Thompson et al. 2012).
function Analysis.stp(sbCape: number, sbLcl: number, srh01: number, shear06: number): number
	local lclTerm = if sbLcl < 1000 then 1 elseif sbLcl > 2000 then 0 else (2000 - sbLcl) / 1000
	local shr = if shear06 < 12.5 then 0 else math.min(shear06, 30) / 20
	return math.max(0, sbCape / 1500 * lclTerm * (srh01 / 150) * shr)
end

-- Supercell composite, with 0-3 km SRH and 0-6 km shear in place of the effective layer.
function Analysis.scp(muCape: number, srh03: number, shear06: number): number
	local shr = if shear06 < 10 then 0 elseif shear06 > 20 then 1 else shear06 / 20
	return math.max(0, muCape / 1000 * (srh03 / 50) * shr)
end

function Analysis.analyze(rows: Rows): Result
	local prof: Profile = Sounding.profile(rows)
	local ls = prof.levels
	local sfc = ls[1]
	-- the parcels
	local sb = Analysis.lift(prof, 0, sfc.t, sfc.q)
	local mixed = Sounding.mixed(prof, 1000)
	local ml = Analysis.lift(prof, 0, mixed.t, mixed.q)
	local mu = sb
	local best = thetaE(sfc.t, sfc.q, sfc.p)
	for _, l in ls do
		if l.p < sfc.p - 300 then
			break
		end
		local te = thetaE(l.t, l.q, l.p)
		if te > best + 0.5 then
			best = te
			mu = Analysis.lift(prof, l.z, l.t, l.q)
		end
	end
	if sb.cape > mu.cape then
		mu = sb
	end
	-- lapse rates, moisture
	local function tAt(z: number): number
		local _, t = Analysis.at(prof, z)
		return t
	end
	local lapse03 = (tAt(0) - tAt(3000)) / 3
	local z7, z5 = Analysis.heightOf(prof, 700), Analysis.heightOf(prof, 500)
	local lapse75 = if z5 > z7 then (tAt(z7) - tAt(z5)) / ((z5 - z7) / 1000) else 0
	local pw = 0
	for i = 2, #ls do
		local a, b = ls[i - 1], ls[i]
		pw += 0.5 * (a.q + b.q) * (a.p - b.p) * 100 / G
	end
	local freezing: number? = nil
	for i = 2, #ls do
		if ls[i - 1].t >= K0 and ls[i].t < K0 then
			local a, b = ls[i - 1], ls[i]
			freezing = a.z + (a.t - K0) / math.max(1e-6, a.t - b.t) * (b.z - a.z)
			break
		end
	end
	-- wind
	local rm, lm, mean = motion(rows, prof)
	local shear01, shear03, shear06 = bulk(prof, 1000), bulk(prof, 3000), bulk(prof, 6000)
	local srh01 = Planner.helicity(rows, rm[1], rm[2], 1000)
	local srh03 = Planner.helicity(rows, rm[1], rm[2], 3000)
	-- (how much the hodograph turns: helicity for a storm moving with the 0-6 km mean wind, which lies on a
	-- straight hodograph - so ~0 for one, however strong the shear)
	local turning = Planner.helicity(rows, mean[1], mean[2], 3000)
	local stp = Analysis.stp(sb.cape, sb.lcl, srh01, shear06)
	local scp = Analysis.scp(mu.cape, srh03, shear06)
	-- the storm mode (rules of thumb)
	local mode, note
	local meanSpeed = math.sqrt(mean[1] ^ 2 + mean[2] ^ 2)
	if mu.cape < 100 then
		mode, note = "No storms", "Too little instability for deep convection."
	elseif sb.cape < 100 and mu.cape >= 100 then
		mode, note = "Elevated storms", "Only air above the ground is unstable: hail, but surface-based storms are unlikely."
	elseif sb.cin < -150 then
		mode, note = "Capped", string.format("%.0f J/kg of CIN: storms only if something lifts the air hard.", -sb.cin)
	elseif shear06 < 10 then
		mode, note = "Single cells", "Weak shear: pulse storms that rain themselves out."
	elseif shear06 < 18 then
		mode, note = "Multicells", "Moderate shear: clusters of cells, new ones forming on the outflow."
	elseif turning < 60 and meanSpeed > 15 and shear03 > 12 then
		mode, note = "Lines / bow echoes", "Strong, straight shear and fast flow: storms grow into lines and bows."
	elseif turning < 60 then
		mode, note = "Splitting supercells", "Strong but straight shear: storms split into right- and left-movers."
	else
		mode, note = "Supercells", "Strong, turning shear: rotating right-movers dominate."
	end
	-- the tornado hint (STP: Thompson et al. 2012 - the median STP rises from ~1 for EF0-1 to ~3 for EF2-3 and ~6 for EF4+)
	local ef: number?, efNote
	if mode ~= "Supercells" and mode ~= "Splitting supercells" then
		ef, efNote = nil, "Not a supercell environment."
	elseif stp < 0.3 then
		ef, efNote = nil, "Supercells, but little chance of a tornado."
	elseif stp < 1 then
		ef, efNote = 0, "A brief weak tornado is possible."
	elseif stp < 2 then
		ef, efNote = 1, "Tornadoes possible, mostly weak."
	elseif stp < 4 then
		ef, efNote = 2, "Significant tornadoes possible."
	elseif stp < 7 then
		ef, efNote = 3, "Strong tornadoes likely in any supercell."
	elseif stp < 10 then
		ef, efNote = 4, "Violent tornadoes possible."
	else
		ef, efNote = 5, "An extreme environment: violent long-track tornadoes possible."
	end
	return {
		profile = prof,
		sb = sb,
		ml = ml,
		mu = mu,
		sbAscent = Sounding.ascent(prof, { t = sfc.t, q = sfc.q, p = sfc.p }),
		mlAscent = Sounding.ascent(prof),
		lapse03 = lapse03,
		lapse75 = lapse75,
		pw = pw,
		freezing = freezing,
		shear01 = shear01,
		shear03 = shear03,
		shear06 = shear06,
		rm = rm,
		lm = lm,
		mean = mean,
		srh01 = srh01,
		srh03 = srh03,
		turning = turning,
		stp = stp,
		scp = scp,
		mode = mode,
		modeNote = note,
		ef = ef,
		efNote = efNote,
	}
end

-- Rows kept physical after an edit: pressure falling, Td <= T, T within -95..55 C.
function Analysis.sanitize(rows: Rows): Rows
	local out: Rows = table.create(#rows)
	local lastP = math.huge
	for _, r in rows do
		local p, t, td = r[1], r[2], r[3]
		if
			type(p) == "number"
			and type(t) == "number"
			and type(td) == "number"
			and p == p
			and t == t
			and td == td
			and p < lastP
			and p > 50
			and p < 1100
		then
			t = math.clamp(t, -95, 55)
			td = math.clamp(math.min(td, t), -110, t)
			local u, v = r[4] or 0, r[5] or 0
			u = if u == u then math.clamp(u, -120, 120) else 0
			v = if v == v then math.clamp(v, -120, 120) else 0
			table.insert(out, { p, t, td, u, v })
			lastP = p
		end
	end
	return out
end

-- Wind {u, v} (m/s) from a direction it blows from (degrees) and a speed in knots, and back.
function Analysis.fromDirSpeed(dir: number, kt: number): (number, number)
	local s = kt * 0.514444
	local r = math.rad(dir)
	return -s * math.sin(r), -s * math.cos(r)
end

function Analysis.toDirSpeed(u: number, v: number): (number, number)
	local kt = math.sqrt(u * u + v * v) / 0.514444
	return (math.deg(math.atan2(-u, -v)) % 360), kt
end

Analysis.KAPPA = KAPPA
Analysis.K0 = K0

return Analysis
