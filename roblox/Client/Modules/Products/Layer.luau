--!strict
-- What every layer of the weather screen (Products/init.luau) has. A layer draws one kind of
-- product over the map, shows its options in the side panel while it is turned on, and answers
-- a click on the map with the details of what is there.

local MapCanvas = require(script.Parent.MapCanvas)

export type Detail = {
	title: string,
	subtitle: string?,
	body: string,
	colour: { number }?,
	-- Which item it is (the layer outlines it while its details are open).
	layer: string,
	item: string,
	-- A short line under the title in the item's colour (a warning's kind), if any.
	tag: string?,
	-- Named lines above the text ({ name, value }): the area, when it is in effect.
	facts: { { string } }?,
	-- The box around it (west, north, east, south, map miles): the map goes to it when its details open.
	bounds: { number }?,
	-- Buttons beside Close ({ label, run }): a radar's "Sounding" (SoundingView).
	actions: { { label: string, run: () -> () } }?,
}

-- What the screen gives each layer.
export type Context = {
	-- Draw the map again (the layer's product or options changed).
	redraw: () -> (),
	-- Open an item's details in the side panel.
	showDetail: (Detail) -> (),
	-- The item whose details are open, if it is this layer's ("" when none).
	selected: (layerKey: string) -> string,
	-- Whether another layer is turned on.
	isOn: (layerKey: string) -> boolean,
	-- Whether the weather screen is open: closed, layers fetch, loop and keep products alive no
	-- more (each enabled layer is refreshed once when it opens again).
	isOpen: () -> boolean,
}

export type Layer = {
	key: string,
	name: string,
	enabled: boolean,
	-- Shown under the layer buttons while the layer is on.
	options: Frame,
	-- Whether a product id is one this layer draws from.
	wants: (self: any, id: string) -> boolean,
	-- Fetch what it draws (yields) and rebuild its options.
	refresh: (self: any) -> (),
	-- Shapes, drawn into the map's product tiles (sharp at every zoom).
	draw: (self: any, draw: MapCanvas.Draw) -> (),
	-- Byte grids it shows (the satellite, a radar mosaic), as images the GPU scales (optional).
	grids: ((self: any) -> { MapCanvas.Grid })?,
	-- Raster products (radar), drawn into one image of the view under the shapes (optional).
	drawRaster: ((self: any, draw: MapCanvas.Draw) -> ())?,
	labels: (self: any, labels: MapCanvas.Labels) -> (),
	-- The details of what is at a map point, if anything (milesPerPixel: the zoom).
	hit: (self: any, mx: number, my: number, milesPerPixel: number) -> Detail?,
	-- What its shapes (draw) depend on now (optional): while it stays the same, the map's
	-- product tiles are not drawn again for this layer's refresh. Without it every refresh redraws them.
	shapeKey: ((self: any) -> string)?,
	-- What its legend depends on now (optional; without it the legend is rebuilt every refresh).
	legendKey: ((self: any) -> string)?,
	-- Names what drawRaster draws now, so a drawn image can be reused (optional).
	rasterKey: ((self: any) -> string?)?,
	-- Marks that change on their own clock (lightning, rotation), drawn into an image of the view
	-- over the raster image, so a new strike does not draw the radar loop's frames again (optional).
	drawMarks: ((self: any, draw: MapCanvas.Draw) -> ())?,
	-- Names what drawMarks draws now (optional; without it the marks are drawn every time).
	marksKey: ((self: any) -> string?)?,
	-- A line about what is under the cursor (a radar gate's value), if anything (optional).
	hover: ((self: any, mx: number, my: number) -> string?)?,
	-- Its legend lines, if it has any.
	legend: (self: any, parent: Instance) -> (),
	-- Turned on or off (optional extra work).
	setEnabled: (self: any, on: boolean) -> (),
}

return {}
