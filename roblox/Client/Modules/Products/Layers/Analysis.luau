--!strict
-- The mesoanalysis on the weather screen (server/GameFields.js: analysis.index, analysis.<key>): one field of the
-- live world's analysis shaded over the map with its contour lines, offered as the questions a chaser asks
-- ("Where can storms grow?", "Tornado ingredients?"), the same questions and words as the website's ingredients
-- map; every other field is under "More fields". The panel says what the field reads where the player stands.
-- The analysis's last hours play as a loop. Fetched while on show and kept current (each new analysis hour).

local Products = script.Parent.Parent
local MapCanvas = require(Products.MapCanvas)
local ProductClient = require(Products.ProductClient)
local Ui = require(Products.Ui)
local Geo = require(Products.Geo)
local Layer = require(Products.Layer)
local FieldGrid = require(Products.FieldGrid)

local Analysis = {}
Analysis.__index = Analysis

local KEEPALIVE_SECONDS = 30
local LOOP_STEP_SECONDS, LOOP_HOLD_SECONDS = 0.6, 1.6
local INDEX = "analysis.index"

function Analysis.new(ctx: Layer.Context, optionsParent: Instance)
	return setmetatable({
		key = "analysis",
		name = "Analysis",
		enabled = false,
		options = Ui.section(optionsParent),
		ctx = ctx,
		field = "mlcape",
		lines = true,
		more = false,
		index = nil :: any,
		shown = nil :: any,
		looping = false,
		loopToken = 0,
		frames = {} :: { any },
		frameAt = 0,
		keepaliveToken = 0,
		here = nil :: TextLabel?,
	}, Analysis)
end

function Analysis.productId(self: any): string
	return `analysis.{self.field}`
end

function Analysis.wants(self: any, id: string): boolean
	return id == self:productId() or id == INDEX
end

-- The product on show: a loop's frame while it plays, else the newest.
function Analysis.current(self: any): any
	if self.looping and self.frames[self.frameAt] then
		return self.frames[self.frameAt]
	end
	return self.shown
end

function Analysis.pick(self: any, key: string)
	if key == self.field then
		return
	end
	self.field = key
	self.shown = nil
	self.frames = {}
	self.frameAt = 0
	self.loopToken += 1
	self:renderOptions()
	self.ctx.redraw()
	task.spawn(self.refresh, self)
	if self.looping then
		self:startLoop()
	end
end

-- What the field reads where the player stands (the readout the panel keeps current).
function Analysis.hereText(self: any): string
	local product = self:current()
	local mx, my = MapCanvas.playerMiles()
	if not product or not mx or not my then
		return ""
	end
	local value = FieldGrid.valueAt(product, mx :: number, my :: number)
	local name = product.short or product.label
	return if value then `Where you are: {name} {FieldGrid.format(product, value)}` else `Where you are: no {string.lower(name)}`
end

function Analysis.renderOptions(self: any)
	Ui.clear(self.options)
	local product = self:current()
	local index = self.index
	local questions = if index then index.questions else {}
	if #questions == 0 then
		Ui.text(self.options, "Waiting for the analysis…", { size = 13, colour = Ui.MUTED })
	end
	Ui.text(self.options, "WHAT DO YOU WANT TO KNOW?", { size = 11, bold = true, colour = Ui.MUTED })
	for _, q in questions do
		Ui.choice(self.options, q.ask, q.label, q.key == self.field, function()
			self:pick(q.key)
		end)
	end
	if index then
		Ui.switch(self.options, "More fields", self.more, function()
			self.more = not self.more
			self:renderOptions()
		end)
		if self.more then
			local group = nil
			for _, f in index.fields do
				if f.group ~= group then
					group = f.group
					Ui.text(self.options, string.upper(f.group), { size = 11, bold = true, colour = Ui.MUTED })
				end
				local button = Ui.listButton(self.options, f.label, nil, function()
					self:pick(f.key)
				end)
				Ui.setOn(button, f.key == self.field)
			end
		end
	end
	Ui.rule(self.options)
	if product then
		Ui.text(self.options, product.ask or product.label, { size = 15, bold = true })
		if product.why then
			Ui.text(self.options, product.why, { size = 13, colour = Ui.MUTED })
		end
		self.here = Ui.text(self.options, self:hereText(), { size = 14, bold = true, colour = Ui.ACCENT })
		local frame = if self.looping and self.frameAt > 0 then ` · hour {self.frameAt} of {#self.frames}` else ""
		Ui.text(self.options, `Analysis {Geo.clock(product.validHourUtc)}{frame}`, { size = 12, colour = Ui.MUTED })
	end
	Ui.switch(self.options, "Contour lines", self.lines, function()
		self.lines = not self.lines
		self:renderOptions()
		self.ctx.redraw()
	end)
	local row = Ui.buttons(self.options, 36)
	Ui.setOn(Ui.button(row, if self.looping then "Stop loop" else "Loop last hours", function()
		self.looping = not self.looping
		self.frameAt = 0
		self.loopToken += 1
		if self.looping then
			self:startLoop()
		end
		self:renderOptions()
		self.ctx.redraw()
	end), self.looping)
end

function Analysis.refresh(self: any)
	self.index = ProductClient.get(INDEX)
	local id = self:productId()
	local product = ProductClient.get(id)
	if id ~= self:productId() then
		return -- another field was picked meanwhile
	end
	self.shown = product
	self:renderOptions()
	self.ctx.redraw()
end

-- The loop: the analysis hours the newest product lists, fetched once each, then played and held on the last.
function Analysis.startLoop(self: any)
	self.loopToken += 1
	local token = self.loopToken
	task.spawn(function()
		local have: { [string]: any } = {}
		while self.looping and self.enabled and self.ctx.isOpen() and self.loopToken == token do
			local shown = self.shown
			local frames = {}
			for _, entry in (if shown and shown.loop then shown.loop else {}) do
				local product = have[entry.id] or ProductClient.get(entry.id)
				if self.loopToken ~= token then
					return
				end
				if product then
					have[entry.id] = product
					table.insert(frames, product)
				end
			end
			self.frames = frames
			if #frames == 0 then
				task.wait(1)
				continue
			end
			for k = 1, #frames do
				if not (self.looping and self.enabled and self.ctx.isOpen() and self.loopToken == token) then
					return
				end
				self.frameAt = k
				self.ctx.redraw()
				local here = self.here
				if here and here.Parent then
					here.Text = self:hereText()
				end
				task.wait(if k == #frames then LOOP_HOLD_SECONDS else LOOP_STEP_SECONDS)
			end
		end
	end)
end

function Analysis.setEnabled(self: any, on: boolean)
	self.enabled = on
	self.keepaliveToken += 1
	if not on then
		self.loopToken += 1
		return
	end
	task.spawn(self.refresh, self)
	if self.looping then
		self:startLoop()
	end
	local token = self.keepaliveToken
	task.spawn(function()
		while self.enabled and self.ctx.isOpen() and self.keepaliveToken == token do
			task.wait(KEEPALIVE_SECONDS)
			if self.enabled and self.ctx.isOpen() and self.keepaliveToken == token then
				ProductClient.touch(self:productId())
				local here = self.here
				if here and here.Parent then
					here.Text = self:hereText()
				end
			end
		end
	end)
end

function Analysis.grids(self: any): { MapCanvas.Grid }
	local product = self:current()
	return if product then FieldGrid.grid(product) else {}
end

function Analysis.draw(self: any, draw: MapCanvas.Draw)
	local product = self:current()
	if product and self.lines then
		FieldGrid.drawContours(product, draw)
	end
end

function Analysis.shapeKey(self: any): string
	local product = self:current()
	return if product and self.lines then `{product.id}@{product.validHourUtc}` else ""
end

function Analysis.legendKey(self: any): string
	local product = self:current()
	return if product then product.key else ""
end

function Analysis.hover(self: any, mx: number, my: number): string?
	local product = self:current()
	if not product then
		return nil
	end
	local value = FieldGrid.valueAt(product, mx, my)
	return if value then `{product.short or product.label} {FieldGrid.format(product, value)}` else nil
end

function Analysis.labels(self: any, labels: MapCanvas.Labels)
	local product = self:current()
	if product and self.lines then
		FieldGrid.labels(product, labels)
	end
end

function Analysis.hit(_self: any, _mx: number, _my: number, _milesPerPixel: number): Layer.Detail?
	return nil
end

function Analysis.legend(self: any, parent: Instance)
	local product = self:current()
	if product then
		FieldGrid.legend(product, parent)
	end
end

return Analysis
