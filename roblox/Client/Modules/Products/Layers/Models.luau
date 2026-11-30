--!strict
-- The models on the weather screen's Models page (server/GameFields.js):
--   * Next 18 hours: the short range model (model.short, model.short.<init>.<key>.f<hour>): the newest run's
--     forecast radar (simulated composite reflectivity, from the run's own storms) or one of its fields, each hour;
--     an older run the server still holds can be picked (the index's `runs`, newest first), as on the website.
--   * Ensemble: the runs behind the latest outlook (model.ensemble, model.ensemble.<issued>.<key>.f<hour>): the
--     chances of rotating storms, tornadoes and high VTP within 25 miles, paintball and spaghetti, each whole hour
--     since the issue; an older issue can be picked.
--   * 7 days: the long range model (model.long, model.long.<init>.<key>.f<hour>): no storms, so no radar; its
--     fields every 3 hours, picked by day and then by hour.
-- A forecast is marked as one (the screen's amber banner and frame: `banner`), so it is never taken for the live
-- radar. Hours the run has not made yet are shown and cannot be picked. A run's hour never changes: each is
-- fetched once.

local Products = script.Parent.Parent
local MapCanvas = require(Products.MapCanvas)
local ProductClient = require(Products.ProductClient)
local Ui = require(Products.Ui)
local Geo = require(Products.Geo)
local Layer = require(Products.Layer)
local SoundingView = require(Products.SoundingView)
local FieldGrid = require(Products.FieldGrid)

local Models = {}
Models.__index = Models

local PLAY_STEP_SECONDS, PLAY_HOLD_SECONDS = 0.8, 1.8
local KINDS = { { "short", "Next 18 hours" }, { "ensemble", "Ensemble" }, { "long", "7 days" } }
local PICKS_RUN = { short = true, ensemble = true } -- the models whose older runs can be picked

function Models.new(ctx: Layer.Context, optionsParent: Instance)
	return setmetatable({
		key = "models",
		name = "Models",
		enabled = false,
		options = Ui.section(optionsParent),
		ctx = ctx,
		kind = "short",
		product = { short = "refl", ensemble = "torProb", long = "stp" } :: { [string]: string },
		hour = { short = 1, ensemble = 99, long = 24 } :: { [string]: number },
		index = {} :: { [string]: any },
		shown = nil :: any,
		playing = false,
		playToken = 0,
		pickToken = 0,
		more = false,
		pickedInit = {} :: { [string]: number }, -- a model's older run picked (none: always the newest)
	}, Models)
end

function Models.wants(_self: any, id: string): boolean
	return id == "model.short" or id == "model.ensemble" or id == "model.long"
end

local function made(index: any): number
	if not index or index.status == "none" then
		return -1
	end
	return if index.status == "running" then (index.readyHours or -1) else index.hours
end

-- The forecast hours a run has (made or not): every hour, or its frames' hours.
local function hoursOf(index: any): { number }
	if index.frameHours then
		local out = table.clone(index.frameHours)
		-- (the frames still to come, every 3 hours, so the strip shows the whole run)
		local last = out[#out] or 0
		local step = if #out >= 2 then out[2] - out[1] else 3
		local h = last + step
		while h <= index.hours do
			table.insert(out, h)
			h += step
		end
		return out
	end
	local out = {}
	for h = 0, index.hours do
		table.insert(out, h)
	end
	return out
end

-- The run on show: the newest, or (short range) the older run picked, as an index of its own.
function Models.current(self: any): any
	local index = self.index[self.kind]
	local picked = self.pickedInit[self.kind]
	if PICKS_RUN[self.kind] and picked and index and index.runs and index.initHourUtc ~= picked then
		for _, run in index.runs do
			if run.initHourUtc == picked then
				local view = table.clone(index)
				view.initHourUtc, view.hours, view.status, view.readyHours = run.initHourUtc, run.hours, run.status, run.readyHours
				return view
			end
		end
	end
	return index
end

function Models.productId(self: any): string?
	local index = self:current()
	if not index or not index.initHourUtc then
		return nil
	end
	return `model.{self.kind}.{index.initHourUtc}.{self.product[self.kind]}.f{self.hour[self.kind]}`
end

-- The forecast banner while the page is shown: what is shown and that it is not live.
function Models.banner(self: any): string?
	local index = self:current()
	if not self.enabled or not index or not index.initHourUtc then
		return nil
	end
	local hour = self.hour[self.kind]
	local day = if self.kind == "long" then ` · day {math.floor(hour / 24) + 1}` else ""
	return `FORECAST +{hour} h{day} · {Geo.clock(index.initHourUtc + hour)} · not live radar`
end

-- Shows the product and hour asked for (fetched once; a newer pick while it comes wins).
function Models.show(self: any)
	self.pickToken += 1
	local token = self.pickToken
	local id = self:productId()
	local product = if id then ProductClient.get(id :: string) else nil
	if token ~= self.pickToken then
		return
	end
	self.shown = product
	self:renderOptions()
	self.ctx.redraw()
end

function Models.setHour(self: any, hour: number)
	local last = made(self:current())
	self.hour[self.kind] = math.clamp(hour, 0, math.max(0, last))
	task.spawn(self.show, self)
end

-- One hour (or day) of the strip (the website's hour cells): mono; the one on show outlined in amber, the hours
-- that come out as they really will with a green edge, those not made yet dim and not pickable.
local function hourButton(parent: Instance, text: string, on: boolean, ready: boolean, shared: boolean, onClick: () -> ()): TextButton
	local button = Ui.button(parent, text, function()
		if ready then
			onClick()
		end
	end)
	button.Font = Ui.FONT_MONO
	button.TextSize = 13
	button.TextColor3 = Ui.TEXT2
	button.AutoButtonColor = ready
	local edge = button:FindFirstChildOfClass("UIStroke")
	if edge then
		edge.Color = Ui.EDGE_SOFT
	end
	if on then
		button.BackgroundTransparency = 1
		button.TextColor3 = Ui.FORECAST
		if edge then
			edge.Color = Ui.FORECAST
			edge.Thickness = 1.5
		end
	elseif not ready then
		button.TextColor3 = Ui.LINE
	elseif shared and edge then
		edge.Color = Color3.fromRGB(63, 191, 111)
		edge.Thickness = 1.5
	end
	return button
end

local function strip(parent: Instance, cell: Vector2): Frame
	local frame = Instance.new("Frame")
	frame.LayoutOrder = Ui.order()
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.fromScale(1, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	local grid = Instance.new("UIGridLayout")
	grid.CellSize = UDim2.fromOffset(cell.X, cell.Y)
	grid.CellPadding = UDim2.fromOffset(4, 4)
	grid.SortOrder = Enum.SortOrder.LayoutOrder
	grid.Parent = frame
	frame.Parent = parent
	return frame
end

-- The options as the website's Models page lays them out: a MODEL group (which model, which run), a SHOW ME
-- group (what to draw), and the hours with their playback.
function Models.renderOptions(self: any)
	Ui.clear(self.options)
	local model = Ui.group(self.options)
	Ui.heading(model, "Model")
	local kinds = strip(model, Vector2.new(0, Ui.MIN_BUTTON))
	local kindsGrid = kinds:FindFirstChildOfClass("UIGridLayout")
	if kindsGrid then
		kindsGrid.CellSize = UDim2.new(1 / #KINDS, -4, 0, Ui.MIN_BUTTON)
	end
	for k, entry in KINDS do
		local button = Ui.button(kinds, entry[2], function()
			if self.kind ~= entry[1] then
				self.kind = entry[1]
				self.playing = false
				self.playToken += 1
				task.spawn(self.show, self)
			end
		end)
		button.LayoutOrder = k
		button.TextSize = 14
		Ui.setOn(button, self.kind == entry[1])
	end
	local index = self:current()
	if not index or index.status == "none" or not index.initHourUtc then
		Ui.text(model, if self.kind == "long" then "No 7-day run yet. One starts at 06Z each day (and when the server starts)."
			elseif self.kind == "ensemble" then (if index and index.status == "running" then "The ensemble behind the next outlook is being worked out." else "No outlook has been issued on this world yet: the ensemble comes with the first.")
			else "No model run yet. A new run starts every hour.", { size = 13, colour = Ui.MUTED })
		return
	end
	local last = made(index)
	local hour = self.hour[self.kind]
	-- Which run (short range and ensemble: the runs the server holds, newest first).
	local runs = self.index[self.kind] and self.index[self.kind].runs
	if PICKS_RUN[self.kind] and runs and #runs > 1 then
		Ui.text(model, if self.kind == "ensemble" then "Outlook issued" else "Run", { size = 14, colour = Ui.TEXT2 })
		local row = strip(model, Vector2.new(62, Ui.MIN_BUTTON))
		for k, run in runs do
			local text = string.sub(Geo.clock(run.initHourUtc), 1, 2) .. "Z" .. (if run.status == "running" then "…" else "")
			local button = Ui.button(row, text, function()
				local newest = k == 1
				local picked = if newest then nil else run.initHourUtc
				if picked ~= self.pickedInit[self.kind] then
					self.pickedInit[self.kind] = picked
					self.playing = false
					self.playToken += 1
					self.hour[self.kind] = math.clamp(self.hour[self.kind], 0, math.max(0, made(self:current())))
					task.spawn(self.show, self)
				end
			end)
			button.TextSize = 14
			Ui.setOn(button, run.initHourUtc == index.initHourUtc)
		end
	end
	Ui.tag(model, "FORECAST", Ui.FORECAST, true)
	Ui.text(model, if self.kind == "ensemble" then `Outlook {Geo.clock(index.initHourUtc)} · {index.members or 0} runs ({index.full or 0} full) · {index.hours} hours`
		else `Run from {Geo.clock(index.initHourUtc)} · {if index.status == "running" then `made to +{math.max(0, last)} h of {index.hours}` else `{index.hours} hours`}`, { size = 13, colour = Ui.MUTED })

	-- Every product the run has: the storm products as a list, the questions' fields as questions, the rest of its
	-- fields under "All fields" by group (the one on show stays in view either way).
	local show = Ui.group(self.options)
	Ui.heading(show, "Show me")
	local picked = self.product[self.kind]
	local function pick(key: string)
		if key ~= self.product[self.kind] then
			self.product[self.kind] = key
			task.spawn(self.show, self)
		end
	end
	local rest, storms, asks = {}, {}, {}
	for _, p in index.products do
		if p.group == "Storms" or p.group == "Ensemble" or (p.group == nil and not p.ask) then
			table.insert(storms, p)
		elseif p.ask then
			table.insert(asks, p)
		else
			table.insert(rest, p)
		end
	end
	if #storms > 0 then
		Ui.heading(show, storms[1].group or "Storms")
		for _, p in storms do
			Ui.option(show, p.label, p.key == picked, function()
				pick(p.key)
			end)
		end
	end
	if #asks > 0 then
		Ui.heading(show, "Ingredients")
		for _, p in asks do
			Ui.choice(show, p.ask, p.label, p.key == picked, function()
				pick(p.key)
			end)
		end
	end
	Ui.switch(show, `All fields ({#index.products})`, self.more, function()
		self.more = not self.more
		self:renderOptions()
	end)
	if self.more and #rest == 0 then
		-- (an engine from before every field was offered sends only the first few, without groups)
		Ui.text(show, if index.products[1] and index.products[1].group == nil
			then "The weather server feeding this game is an older version: it only sends the fields above. Restart or redeploy it to get every field."
			else "Every field of this run is already listed above.", { size = 12, colour = Ui.MUTED })
	end
	local group = nil
	for _, p in rest do
		if self.more or p.key == picked then
			if self.more and p.group ~= group then
				group = p.group
				Ui.heading(show, p.group or "")
			end
			Ui.option(show, p.label, p.key == picked, function()
				pick(p.key)
			end)
		end
	end
	local product = self.shown
	if product and product.why then
		Ui.text(show, product.why, { size = 13, colour = Ui.MUTED })
	end

	-- The hours: back, play, forward (as the website's timebar), the hour on show, then the strip.
	local hours = hoursOf(index)
	local times = Ui.group(self.options)
	Ui.heading(times, if self.kind == "long" then `Day {math.floor(hour / 24) + 1} · F{string.format("%03d", hour)}` else `Forecast hour · F{string.format("%03d", hour)}`)
	local function step(direction: number)
		self.playing = false
		self.playToken += 1
		local at = 1
		for k, h in hours do
			if math.abs(h - hour) < 1e-6 then
				at = k
			end
		end
		local nextHour = hours[math.clamp(at + direction, 1, #hours)]
		if nextHour and nextHour <= last then
			self:setHour(nextHour)
		end
	end
	local controls = Instance.new("Frame")
	controls.LayoutOrder = Ui.order()
	controls.BackgroundTransparency = 1
	controls.Size = UDim2.new(1, 0, 0, 44)
	local controlsLayout = Instance.new("UIListLayout")
	controlsLayout.FillDirection = Enum.FillDirection.Horizontal
	controlsLayout.Padding = UDim.new(0, 8)
	controlsLayout.SortOrder = Enum.SortOrder.LayoutOrder
	controlsLayout.Parent = controls
	controls.Parent = times
	Ui.iconButton(controls, "◀", "earlier", function()
		step(-1)
	end)
	local play = Ui.button(controls, if self.playing then "Stop" else "Play", function()
		self.playing = not self.playing
		self.playToken += 1
		if self.playing then
			self:startPlay()
		end
		self:renderOptions()
	end)
	play.Size = UDim2.fromOffset(84, 44)
	Ui.primary(play)
	Ui.iconButton(controls, "▶", "later", function()
		step(1)
	end)
	local start = Ui.button(controls, "Start", function()
		self.playing = false
		self.playToken += 1
		self:setHour(0)
	end)
	start.Size = UDim2.fromOffset(72, 44)
	if self.kind == "long" then
		-- By day first (7 of them), then the day's hours.
		local days = strip(times, Vector2.new(40, 30))
		local dayNow = math.floor(hour / 24)
		for d = 0, math.ceil(index.hours / 24) - 1 do
			local first = d * 24
			hourButton(days, tostring(d + 1), d == dayNow, first <= last, false, function()
				self.playing = false
				self.playToken += 1
				self:setHour(first + (hour % 24))
			end).LayoutOrder = d
		end
		Ui.text(times, `Hours of day {dayNow + 1}`, { size = 13, colour = Ui.TEXT2 })
		local row = strip(times, Vector2.new(46, 30))
		for k, h in hours do
			if math.floor(h / 24) == dayNow then
				hourButton(row, string.format("+%d", h), math.abs(h - hour) < 1e-6, h <= last, false, function()
					self.playing = false
					self.playToken += 1
					self:setHour(h)
				end).LayoutOrder = k
			end
		end
	else
		local row = strip(times, Vector2.new(40, 30))
		for k, h in hours do
			hourButton(row, string.format("%02d", h), h == hour, h <= last, h < (index.shareHours or 0), function()
				self.playing = false
				self.playToken += 1
				self:setHour(h)
			end).LayoutOrder = k
		end
	end
	Ui.text(times, if self.kind == "short" then "Amber: the hour on show. Green edge: the same as the live world. Dim: still being worked out." else "Amber: the hour on show. Dim: still being worked out.", { size = 12, colour = Ui.MUTED })
	if index.note then
		Ui.text(times, index.note, { size = 12, colour = Ui.MUTED })
	end
end

function Models.refresh(self: any)
	for _, entry in KINDS do
		local kind = entry[1]
		local before = self.index[kind] and self.index[kind].initHourUtc
		local index = ProductClient.get(`model.{kind}`)
		self.index[kind] = index
		if index and index.initHourUtc ~= before then
			-- A new run: the same lead time on it, as far as it is made.
			self.hour[kind] = math.clamp(self.hour[kind], 0, math.max(0, made(index)))
		end
	end
	-- (an older run picked that the server no longer holds: back to the newest)
	for kind, picked in table.clone(self.pickedInit) do
		local held = false
		for _, run in (self.index[kind] and self.index[kind].runs) or {} do
			held = held or run.initHourUtc == picked
		end
		if not held then
			self.pickedInit[kind] = nil
		end
	end
	self:show()
end

-- Plays the run's hours that are made (short: every hour; long: its 3-hourly frames), holding on the last.
function Models.startPlay(self: any)
	self.playToken += 1
	local token = self.playToken
	task.spawn(function()
		while self.playing and self.enabled and self.ctx.isOpen() and self.playToken == token do
			local index = self:current()
			local last = made(index)
			if last < 0 then
				task.wait(1)
				continue
			end
			local hours = {}
			for _, h in hoursOf(index) do
				if h <= last then
					table.insert(hours, h)
				end
			end
			local now = self.hour[self.kind]
			local nextHour = hours[1]
			for _, h in hours do
				if h > now then
					nextHour = h
					break
				end
			end
			if now >= hours[#hours] then
				nextHour = hours[1]
			end
			self.hour[self.kind] = nextHour
			self:show()
			task.wait(if nextHour == hours[#hours] then PLAY_HOLD_SECONDS else PLAY_STEP_SECONDS)
		end
	end)
end

function Models.setEnabled(self: any, on: boolean)
	self.enabled = on
	if not on then
		self.playToken += 1
		self.playing = false
		return
	end
	task.spawn(self.refresh, self)
end

function Models.grids(self: any): { MapCanvas.Grid }
	return if self.shown then FieldGrid.grid(self.shown) else {}
end

function Models.draw(self: any, draw: MapCanvas.Draw)
	local product = self.shown
	if product and product.kind == "tracks" then
		FieldGrid.drawTracks(product, draw)
	elseif product then
		FieldGrid.drawContours(product, draw)
	end
end

function Models.shapeKey(self: any): string
	local product = self.shown
	return if product then `{product.id}` else ""
end

function Models.legendKey(self: any): string
	local product = self.shown
	return if product then product.key else ""
end

function Models.hover(self: any, mx: number, my: number): string?
	local product = self.shown
	if not product then
		return nil
	end
	local value = FieldGrid.valueAt(product, mx, my)
	return if value then `Forecast +{product.forecastHour} h: {product.short or product.label} {FieldGrid.format(product, value)}` else nil
end

function Models.labels(self: any, labels: MapCanvas.Labels)
	if self.shown then
		FieldGrid.labels(self.shown, labels)
	end
end

-- A click on the short range model's map: its sounding there at the hour on show (as the website's model page).
function Models.hit(self: any, mx: number, my: number, _milesPerPixel: number): Layer.Detail?
	local run = self:current()
	if self.kind ~= "short" or not run or type(run.initHourUtc) ~= "number" then
		return nil
	end
	local init, hour = run.initHourUtc, self.hour.short
	task.spawn(SoundingView.openModelPoint, init, hour, mx, my)
	return nil
end

function Models.legend(self: any, parent: Instance)
	if self.shown then
		FieldGrid.legend(self.shown, parent)
	end
end

return Models
