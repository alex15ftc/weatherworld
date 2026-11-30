--!strict
-- The weather screen, opened and closed with M (docs/ROBLOX-UI-PLAN.md), in the "Storm Glass" look the website
-- shares (css/site.css). It takes over the whole screen (Roblox's own chat, player list and backpack are put away
-- while it is open and brought back after). Two pages, picked at the top: the live map, and Models (the short
-- and long range models on their own, under an amber "FORECAST" banner and frame, so a model is never taken for
-- the live radar). Radar and warnings are on when it first opens; every layer has its own on/off switch.
--
-- The map never moves or changes size while you use it (only when the screen itself changes size). Two layouts:
--   * Wide screens: a dock (Outlook, Radar, Satellite, Alerts, Analysis, Reports, Chasers) and the picked
--     group's panel always down the left; a column always down the right holding the legend, or the details of
--     what was clicked while they are open; the map between them, with what is under the cursor under it.
--   * Phones and narrow windows: the map fills the screen between a slim top bar and a tab bar of the groups at
--     the bottom; a group's panel, the details and the legend open one at a time as a sheet over the lower part of
--     the map and close with x; +, - and a centre-on-me button sit on the map, which pans with a finger and zooms
--     with a pinch (MapCanvas).
-- Keys: M open/close, C centre on yourself, +/- zoom, L the legend (narrow layout).

local Players = game:GetService("Players")
local StarterGui = game:GetService("StarterGui")
local GuiService = game:GetService("GuiService")
local UserInputService = game:GetService("UserInputService")
local RunService = game:GetService("RunService")
local Profiler = require(game:GetService("ReplicatedStorage").Shared.Profiler)

-- (the screen's parts: Client/Modules/Products)
local ProductModules = game:GetService("ReplicatedFirst").Modules.Products
local MapCanvas = require(ProductModules.MapCanvas)
local ProductClient = require(ProductModules.ProductClient)
local Ui = require(ProductModules.Ui)
local Layer = require(ProductModules.Layer)
local Outlook = require(ProductModules.Layers.Outlook)
local Radar = require(ProductModules.Layers.Radar)
local Satellite = require(ProductModules.Layers.Satellite)
local Areas = require(ProductModules.Layers.Areas)
local Reports = require(ProductModules.Layers.Reports)
local Damage = require(ProductModules.Layers.Damage)
local Chasers = require(ProductModules.Layers.Chasers)
local Analysis = require(ProductModules.Layers.Analysis)
local Models = require(ProductModules.Layers.Models)

local Products = {}

local DOCK_WIDTH = 84
local PANEL_WIDTH = 330
local CARD_WIDTH = 300
local EDGE = 12
local BAR = 44 -- the top bar's height
local TABS = 56 -- the phone layout's tab bar
local MIN_MAP = 420 -- the narrowest map the wide layout leaves; under it the screen takes the phone layout
local READOUT = 34

-- The dock, top to bottom: one button a map layer (by key). A button picked turns its layer on; picked again,
-- off. The panel beside it holds the options of every layer that is on, in this order.
local GROUPS = {
	{ name = "Outlook", layers = { "outlook" } },
	{ name = "Radar", layers = { "radar" } },
	{ name = "Satellite", layers = { "satellite" } },
	{ name = "Warnings", layers = { "warnings" } },
	{ name = "Watches", layers = { "watches" } },
	{ name = "Discussions", layers = { "discussions" } },
	{ name = "Analysis", layers = { "analysis" } },
	{ name = "Reports", layers = { "reports" } },
	{ name = "Damage", layers = { "damage" } },
	{ name = "Chasers", layers = { "chasers" } },
}

local player = Players.LocalPlayer
local gui: ScreenGui? = nil
local layers: { Layer.Layer } = {}
local drawOrder: { Layer.Layer } = {} -- bottom to top
local hitOrder: { Layer.Layer } = {} -- what a click finds first
local detail: Layer.Detail? = nil
local detailBox: Frame
local legendBox: Frame
local byKey: { [string]: Layer.Layer } = {}
local panelHint: TextLabel -- the panel's line while no layer is on
local dockButtons: { [string]: TextButton } = {}
local dockDots: { [string]: Frame } = {}
local openGroup: string? = "Radar"
local panel: Frame
local panelTitle: TextLabel
local panelBody: Frame -- the panel's scrolling column's holder (under the title on a phone, the whole panel wide)
local cards: { [string]: Frame } = {} -- each layer's group (the website's .group): its heading, its switch, its options
local banner: Frame
local bannerText: TextLabel
local mapFrame: UIStroke
local legendCard: Frame
local legendButton: TextButton
local detailCard: Frame
local narrow = false -- the phone layout
local sheet: string? = nil -- the phone layout's sheet over the map: "panel", "detail" or "legend"
local relayout: () -> () = function() end
local page = "map" -- "map" (the live map) or "models"
local showPage: (string) -> () = function(_name: string) end -- the segmented page switch shows the page
local dock: Frame
local closePanel: TextButton
local titleCard: Frame
local centreButton: TextButton
-- Roblox's own UI put away while the screen is open, and whether each was on before.
local CORE = { Enum.CoreGuiType.Chat, Enum.CoreGuiType.PlayerList, Enum.CoreGuiType.Backpack, Enum.CoreGuiType.EmotesMenu, Enum.CoreGuiType.Health }
local coreWas: { [Enum.CoreGuiType]: boolean } = {}

-- Whether a layer is drawn now: the Models layer only on the Models page, every other layer only on the live map.
local function visible(layer: Layer.Layer): boolean
	return layer.enabled and ((layer.key == "models") == (page == "models"))
end

local function isOn(key: string): boolean
	for _, layer in layers do
		if layer.key == key then
			return layer.enabled
		end
	end
	return false
end

-- (a layer that cannot say what its shapes or legend depend on gets a new value every time)
local unknown = 0

local function compose(): MapCanvas.Overlay?
	local any = false
	for _, layer in layers do
		any = any or visible(layer)
	end
	if not any then
		return nil -- the plain world map
	end
	-- Each layer on show draws into its own tiles, drawn again only when its own shapes change
	-- (its shapeKey). The layers before radar's (the outlook) go under the radar image; radar's
	-- own shapes and those after it go over it.
	local shapes: { MapCanvas.Shapes } = {}
	local over = false
	for _, layer in drawOrder do
		over = over or layer.drawRaster ~= nil
		if visible(layer) then
			local version = if layer.shapeKey then (layer.shapeKey :: any)(layer) else nil
			if version == nil then
				unknown += 1
				version = `#{unknown}`
			end
			table.insert(shapes, {
				key = layer.key,
				version = version,
				under = not over,
				draw = function(draw: MapCanvas.Draw)
					layer:draw(draw)
				end,
			})
		end
	end
	return {
		muted = true,
		shapes = shapes,
		-- Byte grids (satellite, radar mosaics), scaled by the GPU, bottom first.
		grids = function(): { MapCanvas.Grid }
			local out = {}
			for _, layer in drawOrder do
				if visible(layer) and layer.grids then
					for _, g in (layer.grids :: any)(layer) do
						table.insert(out, g)
					end
				end
			end
			return out
		end,
		-- Raster products (radar): one image between the two.
		drawRaster = function(draw: MapCanvas.Draw)
			for _, layer in drawOrder do
				if visible(layer) and layer.drawRaster then
					(layer.drawRaster :: any)(layer, draw)
				end
			end
		end,
		-- What the raster layers would draw now (nil if any of them cannot say).
		rasterKey = function(): string?
			local parts = {}
			for _, layer in drawOrder do
				if visible(layer) and layer.drawRaster then
					local key = if layer.rasterKey then (layer.rasterKey :: any)(layer) else nil
					if not key then
						return nil
					end
					table.insert(parts, key)
				end
			end
			return table.concat(parts, "|")
		end,
		-- Marks over the raster image (lightning, rotation), in their own image.
		drawMarks = function(draw: MapCanvas.Draw)
			for _, layer in drawOrder do
				if visible(layer) and layer.drawMarks then
					(layer.drawMarks :: any)(layer, draw)
				end
			end
		end,
		marksKey = function(): string?
			local parts = {}
			for _, layer in drawOrder do
				if visible(layer) and layer.drawMarks then
					local key = if layer.marksKey then (layer.marksKey :: any)(layer) else nil
					if not key then
						return nil
					end
					table.insert(parts, key)
				end
			end
			return table.concat(parts, "|")
		end,
		-- The top layer that says anything about the point under the cursor.
		hover = function(mx: number, my: number): string?
			for k = #drawOrder, 1, -1 do
				local layer = drawOrder[k]
				if visible(layer) and layer.hover then
					local line = (layer.hover :: any)(layer, mx, my)
					if line then
						return line
					end
				end
			end
			return nil
		end,
		-- The top layers' labels first: they win the room.
		labels = function(labels: MapCanvas.Labels)
			for k = #drawOrder, 1, -1 do
				local layer = drawOrder[k]
				if visible(layer) then
					layer:labels(labels)
				end
			end
		end,
	}
end

local function renderLegend()
	Ui.clear(legendBox)
	for _, layer in layers do
		if visible(layer) then
			layer:legend(legendBox)
		end
	end
	relayout()
end

-- The forecast banner and the map's amber frame while a layer shows a forecast (Models).
local function renderBanner()
	local text: string? = nil
	for _, layer in layers do
		local say = (layer :: any).banner
		if visible(layer) and say then
			text = say(layer)
		end
	end
	banner.Visible = text ~= nil
	bannerText.Text = text or ""
	mapFrame.Enabled = text ~= nil
end

-- What the shapes (or legend) of the layers on show depend on: each layer's own key, or, for a
-- layer that cannot say, a new value every time (so it is always drawn again).
local function keyOf(method: string): string
	local parts = {}
	for _, layer in drawOrder do
		if visible(layer) then
			local fn = (layer :: any)[method]
			if fn then
				table.insert(parts, `{layer.key}={fn(layer)}`)
			else
				unknown += 1
				table.insert(parts, `{layer.key}#{unknown}`)
			end
		end
	end
	local open = detail
	table.insert(parts, if open then `detail={open.layer}/{open.item}` else "")
	return table.concat(parts, "|")
end

-- Draws what changed: the product tiles only when a layer's shapes changed (they are the
-- costly part: every tile in view, every layer), else just the raster image and labels; the
-- legend only when it would read differently.
local shownShapes: string? = nil
local shownLegend: string? = nil
local function redraw()
	local shapes = keyOf("shapeKey")
	if shapes ~= shownShapes then
		shownShapes = shapes
		MapCanvas.setOverlay(compose())
	else
		MapCanvas.refresh()
	end
	local legend = keyOf("legendKey")
	if legend ~= shownLegend then
		shownLegend = legend
		renderLegend()
	end
	renderBanner()
end

local function renderDetail()
	Ui.clear(detailBox)
	local open = detail
	detailBox.Visible = open ~= nil
	if narrow then
		if open then
			sheet = "detail"
		elseif sheet == "detail" then
			sheet = nil
		end
	end
	relayout()
	if not open then
		return
	end
	if open.tag then
		Ui.tag(detailBox, open.tag, if open.colour then Ui.rgb(open.colour) else Ui.ACCENT)
	end
	local title = Ui.text(detailBox, open.title, { size = 18, bold = true })
	if open.colour and not open.tag then
		title.TextColor3 = Ui.rgb(open.colour)
	end
	if open.subtitle then
		Ui.text(detailBox, open.subtitle, { size = 12, colour = Ui.MUTED })
	end
	for _, fact in open.facts or {} do
		Ui.fact(detailBox, fact[1], fact[2])
	end
	local row = Ui.buttons(detailBox, 40)
	local bounds = open.bounds
	if bounds then
		Ui.primary(Ui.button(row, "Zoom to it", function()
			MapCanvas.frame(bounds[1], bounds[2], bounds[3], bounds[4])
		end))
	end
	for _, action in open.actions or {} do
		local run = action.run
		Ui.primary(Ui.button(row, action.label, function()
			task.spawn(run)
		end))
	end
	Ui.button(row, "Close", function()
		detail = nil
		renderDetail()
		redraw()
	end)
	if open.body ~= "" then
		Ui.bulletin(detailBox, open.body)
	end
end

local context: Layer.Context = {
	redraw = function()
		redraw()
	end,
	showDetail = function(d: Layer.Detail)
		-- The map goes to a newly chosen area (not again when the same one is refreshed or clicked).
		local was = detail
		local bounds = d.bounds
		if bounds and not (was and was.layer == d.layer and was.item == d.item) then
			MapCanvas.frame(bounds[1], bounds[2], bounds[3], bounds[4])
		end
		detail = d
		renderDetail()
		redraw()
	end,
	selected = function(layerKey: string): string
		local open = detail
		return if open and open.layer == layerKey then open.item else ""
	end,
	isOn = isOn,
	isOpen = function(): boolean
		return gui ~= nil and (gui :: ScreenGui).Enabled
	end,
}

local function groupOf(key: string): any
	for _, group in GROUPS do
		if table.find(group.layers, key) then
			return group
		end
	end
	return nil
end

-- Whether a dock button's layer is on.
local function groupOn(group: any): boolean
	local any = false
	for _, key in group.layers do
		any = any or (byKey[key] ~= nil and byKey[key].enabled)
	end
	return any
end

-- The dock's marks: a button picked (its layer on) has the accent's soft fill and edge, and a dot.
local function renderDock()
	for _, group in GROUPS do
		local on = groupOn(group)
		dockDots[group.name].Visible = on
		local button = dockButtons[group.name]
		Ui.setOn(button, on)
		button.TextColor3 = if on then Ui.TEXT else Ui.MUTED
		button.Font = if on then Ui.FONT_BOLD else Ui.FONT_MEDIUM
	end
end

-- The panel: the options of every layer that is on (each in its group), or the model's on the Models page.
local function renderPanel()
	local models = page == "models"
	local anyOn = false
	for _, layer in layers do
		local onMap = groupOf(layer.key) ~= nil
		cards[layer.key].Visible = not models and onMap and layer.enabled
		layer.options.Visible = if models then layer.key == "models" else onMap and layer.enabled
		anyOn = anyOn or (onMap and layer.enabled)
	end
	panelHint.Visible = not models and not anyOn
	panelTitle.Text = if models then "MODELS" else "LAYERS ON"
	showPage(page)
	renderDock()
	relayout()
end

local function setEnabled(layer: Layer.Layer, on: boolean)
	layer:setEnabled(on)
	local open = detail
	if not on and open and open.layer == layer.key then
		detail = nil
		renderDetail()
	end
	renderPanel()
	redraw()
end

-- Picking a dock button: its layer on (and its options in the panel); picked again, off. In the phone layout the
-- panel is a sheet over the map: turning a layer on opens it, and it closes once no layer is on.
local function pickGroup(name: string)
	for _, group in GROUPS do
		if group.name == name then
			local on = not groupOn(group)
			for _, key in group.layers do
				setEnabled(byKey[key], on)
			end
			if on then
				openGroup = name
				if narrow then
					sheet = "panel"
					detail = nil
					renderDetail()
				end
			end
		end
	end
	if narrow and sheet == "panel" then
		local anyOn = false
		for _, group in GROUPS do
			anyOn = anyOn or groupOn(group)
		end
		if not anyOn then
			sheet = nil
		end
	end
	renderPanel()
end

-- The live map or the Models page. The Models layer is on only while its page is shown.
local function setPage(name: string)
	if name == page then
		return
	end
	page = name
	detail = nil
	sheet = if narrow and name == "models" then "panel" else nil
	renderDetail()
	setEnabled(byKey.models, name == "models")
	renderPanel()
	redraw()
end

-- Roblox's own UI away while the screen is open (on = the screen opens), and back as it was after.
local function coreUi(open: boolean)
	for _, kind in CORE do
		pcall(function()
			if open then
				coreWas[kind] = StarterGui:GetCoreGuiEnabled(kind)
				StarterGui:SetCoreGuiEnabled(kind, false)
			elseif coreWas[kind] ~= nil then
				StarterGui:SetCoreGuiEnabled(kind, coreWas[kind])
			end
		end)
	end
end

-- A glass panel floating over the map.
local function glass(parent: Instance, name: string): Frame
	local frame = Instance.new("Frame")
	frame.Name = name
	frame.BackgroundColor3 = Ui.PANEL
	frame.BackgroundTransparency = Ui.GLASS
	frame.BorderSizePixel = 0
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 14)
	corner.Parent = frame
	local edge = Instance.new("UIStroke")
	edge.Color = Ui.EDGE_SOFT
	edge.Parent = frame
	frame.Parent = parent
	return frame
end

local function label(parent: Instance, text: string, size: number, font: Enum.Font, colour: Color3): TextLabel
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Font = font
	l.TextSize = size
	l.TextColor3 = colour
	l.TextXAlignment = Enum.TextXAlignment.Left
	l.Text = text
	l.Parent = parent
	return l
end

-- A button on the top bar: its text and, beside it, its key.
local function barButton(parent: Instance, text: string, key: string, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.AutomaticSize = Enum.AutomaticSize.X
	button.Size = UDim2.fromOffset(0, 44)
	button.BackgroundColor3 = Ui.PANEL
	button.AutoButtonColor = true
	button.Font = Ui.FONT_BOLD
	button.TextSize = 15
	button.TextColor3 = Ui.TEXT
	button.RichText = true
	button.Text = `{text}  <font color="#93a2b7" face="RobotoMono">[{key}]</font>`
	button:SetAttribute("TestId", text)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 16), UDim.new(0, 16)
	pad.Parent = button
	local corner = Instance.new("UICorner")
	corner.CornerRadius = Ui.CORNER
	corner.Parent = button
	local edge = Instance.new("UIStroke")
	edge.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	edge.Color = Ui.LINE
	edge.Parent = button
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

local function build(): ScreenGui
	local screen = Instance.new("ScreenGui")
	screen.Name = "WeatherScreens"
	screen.ResetOnSpawn = false
	-- Each frame orders its own children (the map canvas stacks its layers this way).
	screen.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	-- The whole screen, under Roblox's own buttons at the top left (the top bar starts right of them).
	screen.IgnoreGuiInset = true
	screen.ScreenInsets = Enum.ScreenInsets.None
	screen.DisplayOrder = 100
	screen.Enabled = false

	-- The map, edge to edge (the panels float over it); an amber frame round it while a forecast is shown.
	local root = Instance.new("Frame")
	root.Size = UDim2.fromScale(1, 1)
	root.BackgroundColor3 = Ui.PAGE
	root.BorderSizePixel = 0
	root.Parent = screen
	local mapHolder = Instance.new("Frame")
	mapHolder.Name = "Map"
	mapHolder.BackgroundColor3 = Color3.fromRGB(12, 14, 18)
	mapHolder.ClipsDescendants = true
	mapHolder.Parent = root
	local mapCorner = Instance.new("UICorner")
	mapCorner.CornerRadius = UDim.new(0, 14)
	mapCorner.Parent = mapHolder
	local overlay = mapHolder
	mapFrame = Instance.new("UIStroke")
	mapFrame.Color = Ui.FORECAST
	mapFrame.Thickness = 3
	mapFrame.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	mapFrame.Enabled = false
	mapFrame.Parent = overlay
	local ui = Instance.new("Frame")
	ui.BackgroundTransparency = 1
	ui.Size = UDim2.fromScale(1, 1)
	ui.ZIndex = 60
	ui.Parent = root

	-- Top bar: the title and clock, the forecast banner, and on the right Centre on me and Close.
	local bar = Instance.new("Frame")
	bar.BackgroundTransparency = 1
	bar.Parent = ui
	-- (right of Roblox's menu buttons, level with them)
	local function placeBar()
		local inset = GuiService.TopbarInset
		local left = math.max(EDGE, inset.Min.X + 8)
		bar.Position = UDim2.fromOffset(left, EDGE)
		bar.Size = UDim2.new(1, -(left + EDGE), 0, 44)
	end
	placeBar()
	GuiService:GetPropertyChangedSignal("TopbarInset"):Connect(placeBar)
	local barLayout = Instance.new("UIListLayout")
	barLayout.FillDirection = Enum.FillDirection.Horizontal
	barLayout.VerticalAlignment = Enum.VerticalAlignment.Center
	barLayout.Padding = UDim.new(0, 10)
	barLayout.SortOrder = Enum.SortOrder.LayoutOrder
	barLayout.Parent = bar
	titleCard = glass(bar, "Title")
	titleCard.AutomaticSize = Enum.AutomaticSize.X
	titleCard.Size = UDim2.fromOffset(0, 44)
	titleCard.LayoutOrder = 1
	local titlePad = Instance.new("UIPadding")
	titlePad.PaddingLeft, titlePad.PaddingRight = UDim.new(0, 16), UDim.new(0, 16)
	titlePad.Parent = titleCard
	local title = label(titleCard, "", 17, Ui.FONT_BOLD, Ui.TEXT)
	title.AutomaticSize = Enum.AutomaticSize.X
	title.Size = UDim2.fromScale(0, 1)
	title.RichText = true
	title.Text = 'Weather  <font color="#93a2b7" size="13">High Risk Storm Prediction Center</font>'
	banner = Instance.new("Frame")
	banner.LayoutOrder = 2
	banner.AutomaticSize = Enum.AutomaticSize.X
	banner.Size = UDim2.fromOffset(0, 44)
	banner.BackgroundColor3 = Color3.fromRGB(58, 44, 8)
	banner.Visible = false
	banner.Parent = bar
	local bannerCorner = Instance.new("UICorner")
	bannerCorner.CornerRadius = UDim.new(0, 12)
	bannerCorner.Parent = banner
	local bannerEdge = Instance.new("UIStroke")
	bannerEdge.Color = Ui.FORECAST
	bannerEdge.Parent = banner
	local bannerPad = titlePad:Clone()
	bannerPad.Parent = banner
	bannerText = label(banner, "", 14, Ui.FONT_BOLD, Ui.FORECAST)
	bannerText.AutomaticSize = Enum.AutomaticSize.X
	bannerText.Size = UDim2.fromScale(0, 1)
	-- The two pages: the live map and the model, as the website's segmented control.
	local tabs
	tabs, showPage = Ui.segmented(bar, { { "map", "Live map" }, { "models", "Models" } }, function(name: string)
		setPage(name)
	end)
	tabs.LayoutOrder = 2
	tabs.Size = UDim2.fromOffset(0, 44)
	for _, button in tabs:GetChildren() do
		if button:IsA("TextButton") then
			button.Size = UDim2.fromOffset(0, 36)
		end
	end
	showPage(page)
	banner.LayoutOrder = 3
	local spacer = Instance.new("Frame")
	spacer.BackgroundTransparency = 1
	spacer.LayoutOrder = 4
	spacer.Size = UDim2.new(1, 0, 0, 1)
	spacer.Parent = bar
	local flex = Instance.new("UIFlexItem")
	flex.FlexMode = Enum.UIFlexMode.Fill
	flex.Parent = spacer
	legendButton = barButton(bar, "Legend", "L", function() end)
	legendButton.LayoutOrder = 5
	legendButton.Visible = false
	centreButton = barButton(bar, "Centre on me", "C", function()
		MapCanvas.centreOnMe()
	end)
	centreButton.LayoutOrder = 6
	barButton(bar, "Close", "M", function()
		Products.toggle()
	end).LayoutOrder = 7

	-- The dock: one button a group, a dot on those with a layer on. Wide: a column down the left; phone: the tab
	-- bar along the bottom (the same buttons, laid out across).
	dock = glass(ui, "Dock")
	local dockList = Instance.new("ScrollingFrame")
	dockList.BackgroundTransparency = 1
	dockList.BorderSizePixel = 0
	dockList.Size = UDim2.fromScale(1, 1)
	dockList.ScrollBarThickness = 0
	dockList.CanvasSize = UDim2.new()
	dockList.Parent = dock
	local dockLayout = Instance.new("UIListLayout")
	dockLayout.Padding = UDim.new(0, 4)
	dockLayout.SortOrder = Enum.SortOrder.LayoutOrder
	dockLayout.Parent = dockList
	local dockPad = Instance.new("UIPadding")
	dockPad.PaddingLeft, dockPad.PaddingRight, dockPad.PaddingTop, dockPad.PaddingBottom = UDim.new(0, 6), UDim.new(0, 6), UDim.new(0, 6), UDim.new(0, 6)
	dockPad.Parent = dockList
	for k, group in GROUPS do
		local button = Instance.new("TextButton")
		button.LayoutOrder = k
		button.BackgroundColor3 = Ui.PAGE
		button.AutoButtonColor = true
		button.Font = Ui.FONT_MEDIUM
		button.TextSize = 13
		button.TextColor3 = Ui.MUTED
		button.Text = group.name
		button:SetAttribute("TestId", `dock:{group.name}`)
		local corner = Instance.new("UICorner")
		corner.CornerRadius = Ui.CORNER
		corner.Parent = button
		local edge = Instance.new("UIStroke")
		edge.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		edge.Color = Ui.LINE
		edge.Parent = button
		local dot = Instance.new("Frame")
		dot.AnchorPoint = Vector2.new(1, 0)
		dot.Position = UDim2.new(1, -7, 0, 7)
		dot.Size = UDim2.fromOffset(8, 8)
		dot.BackgroundColor3 = Ui.ACCENT
		dot.Visible = false
		dot.Parent = button
		local round = Instance.new("UICorner")
		round.CornerRadius = UDim.new(1, 0)
		round.Parent = dot
		button.Activated:Connect(function()
			pickGroup(group.name)
		end)
		button.Parent = dockList
		dockButtons[group.name] = button
		dockDots[group.name] = dot
	end
	-- (phone, Models page: the tab bar holds one button that brings the model's options back)
	local modelOptions = Instance.new("TextButton")
	modelOptions.LayoutOrder = #GROUPS + 1
	modelOptions.BackgroundColor3 = Ui.PANEL
	modelOptions.Font = Ui.FONT_BOLD
	modelOptions.TextSize = 15
	modelOptions.TextColor3 = Ui.TEXT
	modelOptions.Text = "Model options"
	modelOptions.Visible = false
	modelOptions:SetAttribute("TestId", "model options")
	local optionsCorner = Instance.new("UICorner")
	optionsCorner.CornerRadius = Ui.CORNER
	optionsCorner.Parent = modelOptions
	modelOptions.Activated:Connect(function()
		sheet = if sheet == "panel" then nil else "panel"
		relayout()
	end)
	modelOptions.Parent = dockList

	local function closeButton(parent: Instance, onClick: () -> ()): TextButton
		local button = Instance.new("TextButton")
		button.AnchorPoint = Vector2.new(1, 0)
		button.Position = UDim2.new(1, -8, 0, 6)
		button.Size = UDim2.fromOffset(44, 36)
		button.BackgroundColor3 = Ui.PANEL
		button.Font = Ui.FONT_BOLD
		button.TextSize = 20
		button.TextColor3 = Ui.MUTED
		button.Text = "×"
		button.ZIndex = 5
		button:SetAttribute("TestId", "close sheet")
		local corner = Instance.new("UICorner")
		corner.CornerRadius = Ui.CORNER
		corner.Parent = button
		button.Activated:Connect(onClick)
		button.Parent = parent
		return button
	end

	-- The panel: the groups of the layers that are on (or the model's options), scrolling. In the
	-- phone layout it is a sheet with a close button.
	panel = glass(ui, "Panel")
	panelTitle = label(panel, "", 13, Ui.FONT_BOLD, Ui.MUTED)
	panelTitle.FontFace = Ui.FACE_MONO_BOLD
	panelTitle.Position = UDim2.fromOffset(16, 8)
	panelTitle.Size = UDim2.new(1, -80, 0, 32)
	closePanel = closeButton(panel, function()
		sheet = nil
		relayout()
	end)
	local body = Instance.new("Frame")
	body.BackgroundTransparency = 1
	body.Position = UDim2.fromOffset(12, 48)
	body.Size = UDim2.new(1, -16, 1, -56)
	body.Parent = panel
	panelBody = body
	local column = Ui.column(body)

	-- The details of what was clicked, and the legend: in the wide layout the right-hand column (the legend, or the
	-- details while they are open); in the phone layout each a sheet.
	detailCard = glass(ui, "Detail")
	local detailBody = Instance.new("Frame")
	detailBody.BackgroundTransparency = 1
	detailBody.Position = UDim2.fromOffset(12, 10)
	detailBody.Size = UDim2.new(1, -16, 1, -14)
	detailBody.Parent = detailCard
	detailBox = Ui.section(Ui.column(detailBody))
	detailBox.Visible = false
	legendCard = glass(ui, "Legend")
	local legendTitle = label(legendCard, "KEY", 13, Ui.FONT_BOLD, Ui.MUTED)
	legendTitle.FontFace = Ui.FACE_MONO_BOLD
	legendTitle.Position = UDim2.fromOffset(16, 8)
	legendTitle.Size = UDim2.new(1, -80, 0, 32)
	local closeLegend = closeButton(legendCard, function()
		sheet = nil
		relayout()
	end)
	local legendBody = Instance.new("Frame")
	legendBody.BackgroundTransparency = 1
	legendBody.Position = UDim2.fromOffset(12, 46)
	legendBody.Size = UDim2.new(1, -16, 1, -52)
	legendBody.Parent = legendCard
	legendBox = Ui.section(Ui.column(legendBody))
	local legendHint = label(legendCard, "Turn a layer on to see its colours here. Select something on the map for its details.", 13, Ui.FONT, Ui.MUTED)
	legendHint.Position = UDim2.fromOffset(16, 46)
	legendHint.Size = UDim2.new(1, -32, 0, 60)
	legendHint.TextWrapped = true
	legendHint.TextYAlignment = Enum.TextYAlignment.Top
	legendButton.Activated:Connect(function()
		sheet = if sheet == "legend" then nil else "legend"
		if sheet then
			detail = nil
			renderDetail()
		end
		relayout()
	end)

	-- What is under the cursor, in a strip under the map (wide layout; a finger has no cursor).
	local readoutCard = glass(ui, "Readout")
	local readout = label(readoutCard, "", 14, Ui.FONT_MEDIUM, Ui.TEXT)
	readout.Position = UDim2.fromOffset(14, 0)
	readout.Size = UDim2.new(1, -28, 1, 0)
	readout.TextTruncate = Enum.TextTruncate.AtEnd

	-- On the map, for a touch screen (no wheel, no keys): zoom in, zoom out, centre on me.
	local mapButtons = Instance.new("Frame")
	mapButtons.AnchorPoint = Vector2.new(1, 0)
	mapButtons.BackgroundTransparency = 1
	mapButtons.Size = UDim2.fromOffset(44, 3 * 44 + 2 * 6)
	mapButtons.ZIndex = 20
	mapButtons.Parent = ui
	local mapButtonsLayout = Instance.new("UIListLayout")
	mapButtonsLayout.Padding = UDim.new(0, 6)
	mapButtonsLayout.SortOrder = Enum.SortOrder.LayoutOrder
	mapButtonsLayout.Parent = mapButtons
	local zoomIn = function()
		MapCanvas.zoom(0.5)
	end
	local zoomOut = function()
		MapCanvas.zoom(2)
	end
	local centre = function()
		MapCanvas.centreOnMe()
	end
	for k, entry in { { "+", "zoom in", zoomIn }, { "−", "zoom out", zoomOut }, { "◎", "centre on me", centre } } do
		local button = Instance.new("TextButton")
		button.LayoutOrder = k
		button.Size = UDim2.fromOffset(44, 44)
		button.BackgroundColor3 = Ui.PAGE
		button.BackgroundTransparency = Ui.GLASS
		button.Font = Ui.FONT_BOLD
		button.TextSize = 22
		button.TextColor3 = Ui.TEXT
		button.Text = entry[1] :: string
		button:SetAttribute("TestId", entry[2])
		local corner = Instance.new("UICorner")
		corner.CornerRadius = UDim.new(0, 12)
		corner.Parent = button
		button.Activated:Connect(entry[3] :: () -> ())
		button.Parent = mapButtons
	end

	-- The layout: where everything goes for the screen's size, the page and what is open. The map's place depends
	-- only on the screen's size, the layout and the page: the panels have fixed places beside it (wide) or open over
	-- it (phone), so picking a group, opening the details or the legend never moves it.
	relayout = function()
		local size = root.AbsoluteSize
		if size.X < 10 then
			return
		end
		local models = page == "models"
		local wideLeft = EDGE + DOCK_WIDTH + 10 + PANEL_WIDTH + 10
		local wideRight = CARD_WIDTH + 10 + EDGE
		local touch = UserInputService.TouchEnabled and not UserInputService.MouseEnabled
		narrow = touch or size.X - wideLeft - wideRight < MIN_MAP
		local top = EDGE + BAR + 10
		local hasLegend = #legendBox:GetChildren() > 1 -- (its layout is one child)
		titleCard.Visible = not narrow
		centreButton.Visible = not narrow
		legendButton.Visible = narrow and hasLegend
		legendHint.Visible = not hasLegend
		if not narrow then
			-- Wide: dock and panel down the left, the column down the right, the map between.
			sheet = nil
			dock.Visible = not models
			dock.Position = UDim2.fromOffset(EDGE, top)
			dock.Size = UDim2.new(0, DOCK_WIDTH, 1, -(top + EDGE))
			dockLayout.FillDirection = Enum.FillDirection.Vertical
			dockList.ScrollingDirection = Enum.ScrollingDirection.Y
			dockList.AutomaticCanvasSize = Enum.AutomaticSize.Y
			for _, button in dockButtons do
				button.Visible = true
				button.Size = UDim2.new(1, 0, 0, 52)
			end
			modelOptions.Visible = false
			panel.Visible = true
			panel.AnchorPoint = Vector2.zero
			panel.Position = UDim2.fromOffset(if models then EDGE else EDGE + DOCK_WIDTH + 10, top)
			panel.Size = UDim2.new(0, if models then DOCK_WIDTH + 10 + PANEL_WIDTH else PANEL_WIDTH, 1, -(top + EDGE))
			closePanel.Visible = false
			-- (wide: the panel is only the column of groups on the page, as the website's side column)
			panel.BackgroundTransparency = 1
			local panelEdge = panel:FindFirstChildOfClass("UIStroke")
			if panelEdge then
				panelEdge.Enabled = false
			end
			panelTitle.Visible = false
			panelBody.Position = UDim2.fromOffset(0, 0)
			panelBody.Size = UDim2.fromScale(1, 1)
			for _, card in { detailCard, legendCard } do
				card.AnchorPoint = Vector2.new(1, 0)
				card.Position = UDim2.new(1, -EDGE, 0, top)
				card.Size = UDim2.new(0, CARD_WIDTH, 1, -(top + EDGE))
			end
			detailCard.Visible = detail ~= nil
			legendCard.Visible = detail == nil
			closeLegend.Visible = false
			mapHolder.Position = UDim2.fromOffset(wideLeft, top)
			mapHolder.Size = UDim2.new(1, -(wideLeft + wideRight), 1, -(top + EDGE + READOUT + 8))
			readoutCard.Visible = true
			readoutCard.Position = UDim2.new(0, wideLeft, 1, -(EDGE + READOUT))
			readoutCard.Size = UDim2.new(1, -(wideLeft + wideRight), 0, READOUT)
			mapButtons.Visible = touch
			mapButtons.Position = UDim2.new(1, -(wideRight + 8), 0, top + 8)
		else
			-- Phone: the map edge to edge between the top bar and the tab bar; one sheet at a time over it.
			if not openGroup then
				openGroup = "Radar"
			end
			dock.Visible = true
			dock.Position = UDim2.new(0, EDGE, 1, -(EDGE + TABS))
			dock.Size = UDim2.new(1, -2 * EDGE, 0, TABS)
			dockLayout.FillDirection = Enum.FillDirection.Horizontal
			dockList.ScrollingDirection = Enum.ScrollingDirection.X
			dockList.AutomaticCanvasSize = Enum.AutomaticSize.X
			for _, button in dockButtons do
				button.Visible = not models
				button.Size = UDim2.fromOffset(96, 44)
			end
			modelOptions.Visible = models
			modelOptions.Size = UDim2.fromOffset(math.max(200, size.X - 2 * EDGE - 12), 44)
			local mapBottom = EDGE + TABS + 8
			mapHolder.Position = UDim2.fromOffset(EDGE, top)
			mapHolder.Size = UDim2.new(1, -2 * EDGE, 1, -(top + mapBottom))
			readoutCard.Visible = false
			-- The sheet: over the lower part of the map, never past the top bar; a column on a phone held sideways.
			local mapHeight = size.Y - top - mapBottom
			local sideways = size.X > size.Y
			local sheetHeight = math.floor(math.max(160, math.min(mapHeight - 8, mapHeight * (if sideways then 1 else 0.62))))
			local sheetWidth = math.min(size.X - 2 * EDGE, if sideways then 400 else size.X)
			for card, name in { [panel] = "panel", [detailCard] = "detail", [legendCard] = "legend" } :: { [Frame]: string } do
				card.AnchorPoint = Vector2.new(0, 1)
				card.Position = UDim2.new(0, EDGE, 1, -mapBottom)
				card.Size = UDim2.fromOffset(sheetWidth, sheetHeight)
				card.Visible = sheet == name
			end
			closePanel.Visible = true
			panel.BackgroundTransparency = Ui.GLASS
			local panelEdge = panel:FindFirstChildOfClass("UIStroke")
			if panelEdge then
				panelEdge.Enabled = true
			end
			panelTitle.Visible = true
			panelBody.Position = UDim2.fromOffset(12, 48)
			panelBody.Size = UDim2.new(1, -16, 1, -56)
			closeLegend.Visible = true
			mapButtons.Visible = true
			mapButtons.Position = UDim2.new(1, -(EDGE + 8), 0, top + 8)
		end
		renderDock()
	end
	root:GetPropertyChangedSignal("AbsoluteSize"):Connect(function()
		relayout()
	end)

	MapCanvas.mount(mapHolder, readout)

	-- The layers, each a group in the panel (its name, its options) shown while it is on.
	panelHint = Ui.text(column, "Pick a layer on the left to put it on the map; pick it again to take it off. The options of each layer that is on show here.", { size = 13, colour = Ui.MUTED })
	local context2 = context
	local function make(key: string, new: (Frame) -> any): any
		-- (the Models layer lays out its own groups, as the website's Models page; the others sit in theirs)
		local card = Ui.group(column)
		cards[key] = card
		Ui.heading(card, key)
		local layer = new((if key == "models" then column else card) :: any)
		local heading = card:FindFirstChildOfClass("TextLabel")
		if heading then
			heading.Text = string.upper(layer.name)
		end
		return layer
	end
	local outlook = make("outlook", function(c) return Outlook.new(context2, c) end)
	local satellite = make("satellite", function(c) return Satellite.new(context2, c) end)
	local radar = make("radar", function(c) return Radar.new(context2, c) end)
	local warnings = make("warnings", function(c) return Areas.new(Areas.WARNINGS, context2, c, true) end)
	local watches = make("watches", function(c) return Areas.new(Areas.WATCHES, context2, c, false) end)
	local discussions = make("discussions", function(c) return Areas.new(Areas.DISCUSSIONS, context2, c, false) end)
	local analysis = make("analysis", function(c) return Analysis.new(context2, c) end)
	local models = make("models", function(c) return Models.new(context2, c) end)
	local reports = make("reports", function(c) return Reports.new(context2, c) end)
	local damage = make("damage", function(c) return Damage.new(context2, c) end)
	local chasers = make("chasers", function(c) return Chasers.new(context2, c) end)

	layers = { outlook :: any, satellite :: any, radar :: any, warnings :: any, watches :: any, discussions :: any, analysis :: any, models :: any, reports :: any, damage :: any, chasers :: any }
	drawOrder = { outlook :: any, satellite :: any, analysis :: any, models :: any, radar :: any, discussions :: any, watches :: any, warnings :: any, damage :: any, reports :: any, chasers :: any }
	hitOrder = { chasers :: any, radar :: any, reports :: any, damage :: any, warnings :: any, watches :: any, discussions :: any, outlook :: any, models :: any }
	for _, layer in layers do
		byKey[layer.key] = layer
	end
	-- What shows when the map first opens: the radar and the warnings (the rest a switch away).
	for _, layer in layers do
		layer.enabled = layer.key == "radar" or layer.key == "warnings"
	end
	-- (the switch rows sit above their layer's options in the column: both were made in this order)
	for _, layer in layers do
		setEnabled(layer, layer.enabled)
	end
	-- The panel opens on the alerts when any are in effect would be a guess: it opens closed, the dock showing what is on.
	renderPanel()

	MapCanvas.onClick(function(mx: number, my: number)
		local mpp = MapCanvas.milesPerPixel()
		for _, layer in hitOrder do
			if visible(layer) then
				local found = layer:hit(mx, my, mpp)
				if found then
					context.showDetail(found)
					return
				end
			end
		end
	end)

	screen.Parent = player:WaitForChild("PlayerGui")
	return screen
end

function Products.toggle()
	local first = gui == nil
	if not gui then
		gui = build()
	end
	local screen = gui :: ScreenGui
	screen.Enabled = not screen.Enabled
	coreUi(screen.Enabled)
	MapCanvas.setVisible(screen.Enabled)
	if screen.Enabled and first then
		MapCanvas.centreOnMe()
	elseif screen.Enabled then
		-- Closed, the layers fetched nothing and their loops and keepalives stopped
		-- (context.isOpen): each one on is brought up to date, and started again, once.
		for _, layer in layers do
			if layer.enabled then
				layer:setEnabled(true)
			end
		end
		redraw()
	end
end

function Products.Start()
	UserInputService.InputBegan:Connect(function(input: InputObject, processed: boolean)
		if processed then
			return
		end
		local open = gui ~= nil and (gui :: ScreenGui).Enabled
		if input.KeyCode == Enum.KeyCode.M then
			Products.toggle()
		elseif input.KeyCode == Enum.KeyCode.C and open then
			MapCanvas.centreOnMe()
		elseif input.KeyCode == Enum.KeyCode.L and open and legendButton.Visible then
			sheet = if sheet == "legend" then nil else "legend"
			relayout()
		elseif (input.KeyCode == Enum.KeyCode.Equals or input.KeyCode == Enum.KeyCode.Minus) and open then
			MapCanvas.zoom(if input.KeyCode == Enum.KeyCode.Equals then 0.5 else 2)
		end
	end)

	-- A newer version of a product a layer shows is drawn as soon as it is out, while the screen
	-- is open (closed, it is fetched when it opens again: Products.toggle).
	ProductClient.onChanged(function(id: string)
		if not context.isOpen() then
			return
		end
		for _, layer in layers do
			if layer.enabled and layer:wants(id) then
				task.spawn(layer.refresh, layer)
			end
		end
	end)

	RunService.RenderStepped:Connect(function()
		Profiler.Begin("ProductsMap")
		MapCanvas.step()
		Profiler.End()
	end)
end

return Products
