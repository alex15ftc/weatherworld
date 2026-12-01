--!strict
--[[
	(2026-11-28) Real soundings pasted into the Sounding Lab, turned into the storm lab's rows
	({p hPa, T C, Td C, u, v m/s}, surface first, up to 100 hPa).

	Accepted:
	  University of Wyoming "Text: List" - the table under PRES HGHT TEMP DWPT RELH MIXR DRCT SKNT ...
	                  (fixed 7-character columns; blank cells are missing values)
	  SPC / SHARPpy   the lines between %RAW% and %END%: "PRES, HGHT, TEMP, DWPT, WDIR, WSPD" (knots),
	                  -9999 for missing
	  Plain CSV       6 columns as SHARPpy's, or 5: PRES, TEMP, DWPT, WDIR, WSPD (knots); the website's CSV
	                  export (# comment lines, a header) reads as this
	  Iowa Mesonet    the RAOB archive's CSV (mesonet.agron.iastate.edu/archive/raob): a header row naming its
	                  columns (pressure_mb, tmpc, dwpc, drct, speed_kts), "M" for missing; any CSV whose header names
	                  its columns that way (or pres/temp/dwpt/sknt) reads by the header (2026-12-01)
	  High Risk JSON  the website's sounding file (js/forecast/soundingExport.js: format "high-risk-sounding",
	                  `levels` of {p, heightM, t, td, dir, spd}, null where missing) - also what a share code
	                  brings back from the engine (server/ShareCodes.js)

	Levels missing a temperature are dropped; a level missing its dew point keeps the dew point depression of the
	level below (2026-11-30: they were dropped, which cut the website's soundings off at the tropopause); a missing wind is filled in from the levels
	either side (in log-pressure).

	Pure Luau: tested with lune.
]]

local Parse = {}

local KT = 0.514444
local MISSING = -9998

export type Raw = { p: number, t: number?, td: number?, dir: number?, kt: number? }

local function num(s: string?): number?
	if not s then
		return nil
	end
	local n = tonumber((s:gsub("^%s+", ""):gsub("%s+$", "")))
	if n == nil or n <= MISSING then
		return nil
	end
	return n
end

local function wyoming(lines: { string }): { Raw }
	local out: { Raw } = {}
	local inTable = false
	for _, line in lines do
		if line:find("PRES%s+HGHT%s+TEMP%s+DWPT") then
			inTable = true
		elseif inTable then
			if line:find("^%s*%-%-%-") or line:find("^%s*hPa") then
				continue
			end
			if line:find("Station information") or line:find("</PRE>") or line:find("^%s*$") then
				if #out > 0 then
					break
				end
				continue
			end
			local function col(i: number): string
				return line:sub((i - 1) * 7 + 1, i * 7)
			end
			local p = num(col(1))
			if p then
				table.insert(out, { p = p, t = num(col(3)), td = num(col(4)), dir = num(col(7)), kt = num(col(8)) })
			end
		end
	end
	return out
end

local function delimited(lines: { string }): { Raw }
	local out: { Raw } = {}
	local raw = false
	local sawRaw = false
	for _, line in lines do
		if line:find("%%RAW%%") then
			raw, sawRaw = true, true
			continue
		elseif line:find("%%END%%") then
			raw = false
			continue
		end
		if sawRaw and not raw then
			continue
		end
		local cells = {}
		for cell in (line .. ","):gmatch("([^,]*),") do
			table.insert(cells, cell)
		end
		if #cells < 5 then
			-- (whitespace-separated)
			cells = {}
			for cell in line:gmatch("%S+") do
				table.insert(cells, cell)
			end
		end
		local p = num(cells[1])
		if p and p > 50 and p < 1100 then
			if #cells >= 6 then
				table.insert(out, { p = p, t = num(cells[3]), td = num(cells[4]), dir = num(cells[5]), kt = num(cells[6]) })
			elseif #cells == 5 then
				table.insert(out, { p = p, t = num(cells[2]), td = num(cells[3]), dir = num(cells[4]), kt = num(cells[5]) })
			end
		end
	end
	return out
end

-- (2026-12-01) A CSV whose first row names its columns: read by the names (the Iowa Mesonet's RAOB archive, and
-- others). nil if the header doesn't name a pressure and a temperature.
local NAMES = {
	p = { "pressure_mb", "pres", "pressure", "p", "pres_hpa", "pressure_hpa" },
	t = { "tmpc", "temp", "temperature", "t", "temp_c" },
	td = { "dwpc", "dwpt", "dewpoint", "td", "dwpt_c", "dewpoint_c" },
	dir = { "drct", "wdir", "dir", "direction" },
	kt = { "speed_kts", "sknt", "wspd", "speed", "spd" },
}
local function headed(lines: { string }): { Raw }?
	for n, line in lines do
		local cells = {}
		for cell in (line .. ","):gmatch("([^,]*),") do
			table.insert(cells, (cell:gsub("^%s+", ""):gsub("%s+$", "")):lower())
		end
		local col: { [string]: number } = {}
		for key, names in NAMES do
			for i, c in cells do
				if table.find(names, c) and not col[key] then
					col[key] = i
				end
			end
		end
		if col.p and col.t then
			local out: { Raw } = {}
			for k = n + 1, #lines do
				local row = {}
				for cell in (lines[k] .. ","):gmatch("([^,]*),") do
					table.insert(row, cell)
				end
				local p = num(row[col.p])
				if p and p > 50 and p < 1100 then
					local function at(key: string): number?
						local i = col[key]
						return if i then num(row[i]) else nil
					end
					table.insert(out, { p = p, t = at("t"), td = at("td"), dir = at("dir"), kt = at("kt") })
				end
			end
			return out
		end
		if n >= 10 then
			break
		end
	end
	return nil
end

-- The High Risk sounding file's levels (read with patterns: no JSON library needed, so lune can test it).
local function highRisk(text: string): { Raw }
	local out: { Raw } = {}
	local start = text:find('"levels"%s*:%s*%[')
	if not start then
		return out
	end
	local function field(obj: string, name: string): number?
		local v = obj:match('"' .. name .. '"%s*:%s*([%-%d%.eE+]+)')
		return if v then num(v) else nil
	end
	for obj in text:sub(start):gmatch("%b{}") do
		local p = field(obj, "p")
		if p then
			table.insert(out, { p = p, t = field(obj, "t"), td = field(obj, "td"), dir = field(obj, "dir"), kt = field(obj, "spd") })
		end
	end
	return out
end

-- Rows from pasted text, or nil and why not.
function Parse.text(text: string): ({ { number } }?, string)
	local lines: { string } = {}
	for line in (text:gsub("\r", "") .. "\n"):gmatch("([^\n]*)\n") do
		table.insert(lines, line)
	end
	local raws: { Raw }
	local kind
	if text:find('"high%-risk%-sounding"') then
		raws, kind = highRisk(text), "High Risk"
	elseif text:find("PRES%s+HGHT%s+TEMP%s+DWPT") then
		raws, kind = wyoming(lines), "Wyoming"
	else
		local byHeader = if text:find("%%RAW%%") then nil else headed(lines)
		if byHeader then
			raws, kind = byHeader, if text:find("pressure_mb") then "Iowa Mesonet" else "CSV"
		else
			raws, kind = delimited(lines), if text:find("%%RAW%%") then "SHARPpy" else "CSV"
		end
	end
	-- surface first, pressure falling, to 100 hPa; a level needs T and Td
	table.sort(raws, function(a, b)
		return a.p > b.p
	end)
	-- (2026-12-01) every level's wind, those with no temperature too: many soundings give their winds at their own
	-- heights (the Iowa Mesonet's wind levels), apart from the temperature's
	local winds: { { number } } = {} -- { p, u, v }, pressure falling
	for _, r in raws do
		if r.dir and r.kt and r.p >= 100 then
			local s, a = r.kt * KT, math.rad(r.dir)
			local w = winds[#winds]
			if not w or r.p < w[1] - 0.05 then
				table.insert(winds, { r.p, -s * math.sin(a), -s * math.cos(a) })
			end
		end
	end
	local kept: { Raw } = {}
	local last = math.huge
	for _, r in raws do
		if r.p < last - 0.05 and r.p >= 100 and r.t then
			table.insert(kept, r)
			last = r.p
		end
	end
	if #kept < 8 then
		return nil, string.format("Read %d usable levels as %s data; need at least 8 with a temperature.", #kept, kind)
	end
	if not kept[1].td then
		return nil, "The lowest level has no dew point."
	end
	-- A level with no dew point (the website leaves it out above the tropopause, where a balloon's humidity reads
	-- nothing; a real sounding's humidity sensor often quits up there too) keeps the dew point depression of the
	-- level below it, so the column still reaches its top.
	local filled = 0
	for i = 2, #kept do
		local r = kept[i]
		if not r.td then
			local below = kept[i - 1]
			r.td = (r.t :: number) - ((below.t :: number) - (below.td :: number))
			filled += 1
		end
	end
	if kept[#kept].p > 300 then
		return nil, string.format("The data stops at %.0f hPa; it needs to reach 300 hPa or higher.", kept[#kept].p)
	end
	-- winds: each level's own, else interpolated in log-pressure between the winds round it (any level's)
	if #winds == 0 then
		return nil, "No winds found (direction and speed in knots)."
	end
	local rows: { { number } } = table.create(#kept)
	for _, r in kept do
		local u, v
		if r.dir and r.kt then
			local s, a = r.kt * KT, math.rad(r.dir)
			u, v = -s * math.sin(a), -s * math.cos(a)
		else
			local lo, hi = nil, nil
			for _, w in winds do
				if w[1] >= r.p then
					lo = w
				elseif not hi then
					hi = w
				end
			end
			if lo and hi then
				local x = math.log(lo[1] / r.p) / math.log(lo[1] / hi[1])
				u, v = lo[2] + x * (hi[2] - lo[2]), lo[3] + x * (hi[3] - lo[3])
			else
				local w = (lo or hi) :: { number }
				u, v = w[2], w[3]
			end
		end
		table.insert(rows, { r.p, r.t :: number, math.min(r.td :: number, r.t :: number), u :: number, v :: number })
	end
	local note = if filled > 0 then string.format(" %d without a dew point keep the one below's depression.", filled) else ""
	return rows, string.format("Read %d levels (%s), %.0f to %.0f hPa.%s", #rows, kind, rows[1][1], rows[#rows][1], note)
end

return Parse
