--!strict
-- A field product (server/GameFields.js "field-grid": a mesoanalysis field or a model hour) as the Analysis and
-- Models layers draw it: its bytes unpacked once, the grid the GPU scales, the value under a map point, its
-- contour lines and their labels, and its legend. The weather server decides every value and colour; this only
-- unpacks, projects and lays them out.

local EncodingService = game:GetService("EncodingService")

local Products = script.Parent
local MapCanvas = require(Products.MapCanvas)
local Ui = require(Products.Ui)

local FieldGrid = {}

local ALPHA = 0.9
local LINE = { 236, 242, 250 }
local LABEL_EDGE = { 36, 50, 74 }

-- The newest products' bytes, unpacked once each (a product's id and time name them).
local unpacked: { [string]: buffer } = {}
local order: { string } = {}
function FieldGrid.bytes(product: any): buffer?
	if type(product) ~= "table" or type(product.data) ~= "string" then
		return nil
	end
	local key = `{product.id}@{product.validHourUtc}`
	local held = unpacked[key]
	if held then
		return held
	end
	local ok, bytes = pcall(function()
		return EncodingService:DecompressBuffer(EncodingService:Base64Decode(buffer.fromstring(product.data)), Enum.CompressionAlgorithm.Zstd)
	end)
	if not ok then
		warn(`[FieldGrid] {product.id}: could not unpack ({bytes})`)
		return nil
	end
	unpacked[key] = bytes
	table.insert(order, key)
	while #order > 48 do
		unpacked[table.remove(order, 1) :: string] = nil
	end
	return bytes
end

-- What a byte reads (nil: clear).
function FieldGrid.valueOf(product: any, byte: number): number?
	if byte == 0 then
		return nil
	end
	if product.bytesAre == "dbz2" then
		return byte / 2
	end
	return product.lo + (math.min(byte, 254) - 1) * (product.hi - product.lo) / 253
end

-- The value at a map point (nil off the grid or clear).
function FieldGrid.valueAt(product: any, mx: number, my: number): number?
	if product.kind == "tracks" then
		return nil
	end
	local bytes = FieldGrid.bytes(product)
	if not bytes then
		return nil
	end
	local i, j = math.floor(mx / product.cellMiles), math.floor(my / product.cellMiles)
	if i < 0 or j < 0 or i >= product.width or j >= product.height then
		return nil
	end
	return FieldGrid.valueOf(product, buffer.readu8(bytes, j * product.width + i))
end

function FieldGrid.format(product: any, value: number): string
	local text = string.format(`%.{math.clamp(product.decimals or 0, 0, 2)}f`, value)
	return if product.unit and product.unit ~= "" then `{text} {product.unit}` else text
end

-- The field as a grid the GPU scales (smoothed between its cells).
function FieldGrid.grid(product: any): { MapCanvas.Grid }
	if product.kind == "tracks" then
		return {}
	end
	local bytes = FieldGrid.bytes(product)
	if not bytes or type(product.lut) ~= "table" then
		return {}
	end
	return { { key = `{product.id}@{product.validHourUtc}`, bytes = bytes, width = product.width, height = product.height, cellMiles = product.cellMiles, lut = product.lut, alpha = ALPHA, smooth = true } }
end

-- A tracks product's segments (server/GameFields.js gameModelTracks: rotating storms, tornado tracks), each in its
-- colour with a dark edge so it reads over the map, the strongest last.
function FieldGrid.drawTracks(product: any, draw: MapCanvas.Draw)
	local width = product.width or 4
	for _, segment in product.segments or {} do
		local p = segment.p
		draw.line(p[1], p[2], p[3], p[4], (segment.w or width) + 2, { 10, 14, 20 })
	end
	for _, segment in product.segments or {} do
		local p = segment.p
		draw.line(p[1], p[2], p[3], p[4], segment.w or width, product.colours[segment.c + 1])
	end
	-- (paintball: a mark a run at each storm, radius in screen pixels)
	for _, dot in product.dots or {} do
		draw.dot(dot.p[1], dot.p[2], (dot.r or 4) + 1, { 10, 14, 20 })
		draw.dot(dot.p[1], dot.p[2], dot.r or 4, product.colours[dot.c + 1])
	end
end

-- Its contour lines (thin, light) into the layer's tiles.
function FieldGrid.drawContours(product: any, draw: MapCanvas.Draw)
	for _, contour in product.contours or {} do
		draw.stroke(contour.rings, 1.3, LINE)
	end
end

-- One label a contour, its level, where there is room.
function FieldGrid.labels(product: any, labels: MapCanvas.Labels)
	local decimals = math.clamp(product.decimals or 0, 0, 2)
	for _, contour in product.contours or {} do
		labels.onRing(string.format(`%.{decimals}f`, contour.level), contour.rings, LABEL_EDGE)
	end
end

local function colourOf(product: any, value: number): Color3?
	local byte
	if product.bytesAre == "dbz2" then
		byte = math.clamp(math.round(value * 2), 0, 255)
	else
		byte = 1 + math.round(math.clamp((value - product.lo) / (product.hi - product.lo), 0, 1) * 253)
	end
	local k = byte * 4
	local lut = product.lut
	if not lut or (lut[k + 4] or 0) == 0 then
		return nil
	end
	return Color3.fromRGB(lut[k + 1], lut[k + 2], lut[k + 3])
end

-- The legend: the field's name and unit, a swatch for each of its contour levels (or radar steps, or a tracks
-- product's colours).
function FieldGrid.legend(product: any, parent: Instance)
	Ui.text(parent, if product.unit and product.unit ~= "" then `{product.label} ({product.unit})` else product.label, { size = 12, bold = true, colour = Ui.MUTED })
	if product.kind == "tracks" then
		for _, entry in product.legend or {} do
			local c = product.colours[entry.c + 1]
			Ui.legendRow(parent, Color3.fromRGB(c[1], c[2], c[3]), entry.text, "")
		end
		if #(product.segments or {}) == 0 then
			Ui.text(parent, "None in the run by this hour.", { size = 12, colour = Ui.MUTED })
		end
		return
	end
	local steps = product.levels or {}
	if product.bytesAre == "dbz2" then
		steps = { 20, 30, 40, 50, 60, 70 }
	end
	for _, level in steps do
		local colour = colourOf(product, level)
		if colour then
			Ui.legendRow(parent, colour, FieldGrid.format(product, level), "")
		end
	end
end

return FieldGrid
