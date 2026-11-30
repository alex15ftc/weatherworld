--!strict
-- Plain building blocks for the product screens' side panels; their look is set here, in one place.

local TextService = game:GetService("TextService")

local Ui = {}

-- "Storm Glass", the website's look (css/site.css; the Figma file "WeatherWorld — Storm Glass UI"): the side
-- panel is a stack of groups (glass, a mono heading), options are dark buttons with an edge that take the
-- accent's soft fill when picked, the one action in a group is filled with the accent, a page switch is a
-- segmented control, amber only marks a forecast; every other colour is the weather's own (risk, warning,
-- radar), always written beside its name. Buttons are at least MIN_BUTTON high.
Ui.TEXT = Color3.fromRGB(232, 238, 246)
Ui.MUTED = Color3.fromRGB(147, 162, 183)
Ui.PAGE = Color3.fromRGB(11, 18, 32)
Ui.PANEL = Color3.fromRGB(17, 26, 43)
Ui.PANEL2 = Color3.fromRGB(22, 35, 58)
Ui.LINE = Color3.fromRGB(36, 50, 74)
Ui.EDGE_SOFT = Color3.fromRGB(27, 39, 64) -- a group's edge
Ui.TEXT2 = Color3.fromRGB(180, 192, 208) -- secondary text (unpicked segments, notes)
Ui.ACCENT = Color3.fromRGB(76, 201, 240)
Ui.ACCENT_SOFT = Color3.fromRGB(18, 50, 74)
Ui.ACCENT_INK = Color3.fromRGB(11, 18, 32)
Ui.FORECAST = Color3.fromRGB(255, 200, 87)
Ui.BRAND = Ui.PAGE
Ui.GOLD = Ui.ACCENT
Ui.CORNER = UDim.new(0, 10)
Ui.GLASS = 0.08 -- a panel's transparency over the map
Ui.MIN_BUTTON = 40
Ui.FONT = Enum.Font.BuilderSans
Ui.FONT_MEDIUM = Enum.Font.BuilderSansMedium
Ui.FONT_BOLD = Enum.Font.BuilderSansBold
Ui.FONT_MONO = Enum.Font.RobotoMono
-- The website's mono headings and tags (IBM Plex Mono 600 there).
Ui.FACE_MONO_BOLD = Font.new("rbxasset://fonts/families/RobotoMono.json", Enum.FontWeight.Bold)

function Ui.rgb(c: { number }): Color3
	return Color3.fromRGB(c[1], c[2], c[3])
end

-- A column that lays its children out top to bottom, in creation order, and scrolls.
function Ui.column(parent: Instance): ScrollingFrame
	local frame = Instance.new("ScrollingFrame")
	frame.Size = UDim2.fromScale(1, 1)
	frame.BackgroundTransparency = 1
	frame.BorderSizePixel = 0
	frame.ScrollBarThickness = 6
	frame.CanvasSize = UDim2.new()
	frame.AutomaticCanvasSize = Enum.AutomaticSize.Y
	frame.ScrollingDirection = Enum.ScrollingDirection.Y
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 8)
	layout.Parent = frame
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft, pad.PaddingRight, pad.PaddingTop, pad.PaddingBottom = UDim.new(0, 4), UDim.new(0, 12), UDim.new(0, 4), UDim.new(0, 12)
	pad.Parent = frame
	frame.Parent = parent
	return frame
end

local order = 0
local function nextOrder(): number
	order += 1
	return order
end
-- The next place in a column, for a frame made outside these helpers.
function Ui.order(): number
	return nextOrder()
end

-- Wrapped text that grows to fit.
export type TextProps = { size: number?, bold: boolean?, colour: Color3?, mono: boolean? }
function Ui.text(parent: Instance, text: string, props: TextProps?): TextLabel
	local p: TextProps = props or {}
	local label = Instance.new("TextLabel")
	label.LayoutOrder = nextOrder()
	label.BackgroundTransparency = 1
	label.Size = UDim2.new(1, 0, 0, 0)
	label.AutomaticSize = Enum.AutomaticSize.Y
	label.TextWrapped = true
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.TextYAlignment = Enum.TextYAlignment.Top
	label.Font = if p.mono then Ui.FONT_MONO elseif p.bold then Ui.FONT_BOLD else Ui.FONT
	label.TextSize = p.size or 14
	label.TextColor3 = p.colour or Ui.TEXT
	label.Text = text
	label.Parent = parent
	return label
end

-- Long wrapped text (a product's text). Its height is measured and set, rather than left to
-- AutomaticSize, which comes out short for long wrapped text in a column and lets what follows
-- overlap it.
function Ui.longText(parent: Instance, text: string, props: TextProps?): TextLabel
	local label = Ui.text(parent, text, props)
	label.AutomaticSize = Enum.AutomaticSize.None
	local function fit()
		local width = label.AbsoluteSize.X
		if width <= 0 then
			return
		end
		local bounds = TextService:GetTextSize(label.Text, label.TextSize, label.Font, Vector2.new(width, 1e6))
		label.Size = UDim2.new(1, 0, 0, bounds.Y + 6)
	end
	label:GetPropertyChangedSignal("AbsoluteSize"):Connect(fit)
	label:GetPropertyChangedSignal("Text"):Connect(fit)
	task.defer(fit)
	return label
end

-- A row of buttons that wrap; pressed(key) is called on a click.
function Ui.buttons(parent: Instance, height: number): Frame
	local row = Instance.new("Frame")
	row.LayoutOrder = nextOrder()
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	local grid = Instance.new("UIGridLayout")
	grid.CellSize = UDim2.new(0.5, -4, 0, math.max(height, Ui.MIN_BUTTON))
	grid.CellPadding = UDim2.fromOffset(6, 6)
	grid.SortOrder = Enum.SortOrder.LayoutOrder
	grid.Parent = row
	row.Parent = parent
	return row
end

-- A button (the website's .bench button): the night fill and an edge; Ui.setOn picks it, Ui.primary makes it the
-- group's one action.
function Ui.button(parent: Instance, text: string, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.LayoutOrder = nextOrder()
	button.BackgroundColor3 = Ui.PAGE
	button.AutoButtonColor = true
	button.Font = Ui.FONT_MEDIUM
	button.TextSize = 15
	button.TextColor3 = Ui.TEXT
	button.Text = text
	button:SetAttribute("TestId", text) -- for automated play tests (romcp activate)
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

-- A chosen button: the accent's soft fill and an accent edge (text stays light, so it reads either way).
function Ui.setOn(button: TextButton, on: boolean)
	button.BackgroundColor3 = if on then Ui.ACCENT_SOFT else Ui.PAGE
	local edge = button:FindFirstChildOfClass("UIStroke")
	if edge then
		edge.Color = if on then Ui.ACCENT else Ui.LINE
		edge.Thickness = 1
	end
end

-- The one action to take in a panel: the accent fill, dark text.
function Ui.primary(button: TextButton)
	button.BackgroundColor3 = Ui.ACCENT
	button.TextColor3 = Ui.ACCENT_INK
	button.Font = Ui.FONT_BOLD
	local edge = button:FindFirstChildOfClass("UIStroke")
	if edge then
		edge.Color = Ui.ACCENT
	end
end

-- A question to pick (the website's .questions buttons: the Analysis layer's fields, the Models layer's products):
-- what it asks, in bold, and under it what answers it, on the night fill; chosen, the accent's soft fill and a
-- 2 px accent edge.
function Ui.choice(parent: Instance, title: string, subtitle: string?, on: boolean, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.LayoutOrder = nextOrder()
	button.AutoButtonColor = true
	button.BackgroundColor3 = if on then Ui.ACCENT_SOFT else Ui.PAGE
	button.Size = UDim2.new(1, 0, 0, if subtitle then 54 else Ui.MIN_BUTTON + 4)
	button.Text = ""
	button:SetAttribute("TestId", title)
	local corner = Instance.new("UICorner")
	corner.CornerRadius = Ui.CORNER
	corner.Parent = button
	local edge = Instance.new("UIStroke")
	edge.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	edge.Color = Ui.ACCENT
	edge.Thickness = 2
	edge.Enabled = on
	edge.Parent = button
	local top = Instance.new("TextLabel")
	top.BackgroundTransparency = 1
	top.Position = UDim2.fromOffset(12, if subtitle then 8 else 0)
	top.Size = UDim2.new(1, -24, 0, if subtitle then 20 else Ui.MIN_BUTTON + 4)
	top.Font = Ui.FONT_BOLD
	top.TextSize = 15
	top.TextColor3 = Ui.TEXT
	top.TextXAlignment = Enum.TextXAlignment.Left
	top.TextTruncate = Enum.TextTruncate.AtEnd
	top.Text = title
	top.Parent = button
	if subtitle then
		local under = top:Clone()
		under.Position = UDim2.fromOffset(12, 29)
		under.Size = UDim2.new(1, -24, 0, 16)
		under.Font = Ui.FONT
		under.TextSize = 13
		under.TextColor3 = Ui.MUTED
		under.Text = subtitle
		under.Parent = button
	end
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

-- A switch row: the name on the left, an on/off switch on the right; the whole row is the button.
function Ui.switch(parent: Instance, text: string, on: boolean, onClick: () -> ()): TextButton
	local row = Instance.new("TextButton")
	row.LayoutOrder = nextOrder()
	row.AutoButtonColor = false
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, Ui.MIN_BUTTON)
	row.Text = ""
	row:SetAttribute("TestId", text)
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.new(1, -56, 1, 0)
	label.Font = Ui.FONT_MEDIUM
	label.TextSize = 15
	label.TextColor3 = Ui.TEXT
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.Text = text
	label.Parent = row
	local track = Instance.new("Frame")
	track.AnchorPoint = Vector2.new(1, 0.5)
	track.Position = UDim2.fromScale(1, 0.5)
	track.Size = UDim2.fromOffset(44, 24)
	track.BackgroundColor3 = if on then Ui.ACCENT else Ui.LINE
	track.Parent = row
	local round = Instance.new("UICorner")
	round.CornerRadius = UDim.new(1, 0)
	round.Parent = track
	local knob = Instance.new("Frame")
	knob.AnchorPoint = Vector2.new(0, 0.5)
	knob.Position = UDim2.new(0, if on then 23 else 3, 0.5, 0)
	knob.Size = UDim2.fromOffset(18, 18)
	knob.BackgroundColor3 = if on then Ui.ACCENT_INK else Ui.MUTED
	knob.Parent = track
	round:Clone().Parent = knob
	row.Activated:Connect(onClick)
	row.Parent = parent
	return row
end

-- A group (the website's .group): the glass panel colour, a soft edge, its children in a column. Start one with
-- Ui.heading.
function Ui.card(parent: Instance, padding: number?): Frame
	local frame = Instance.new("Frame")
	frame.LayoutOrder = nextOrder()
	frame.BackgroundColor3 = Ui.PANEL
	frame.BackgroundTransparency = Ui.GLASS
	frame.Size = UDim2.fromScale(1, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 14)
	corner.Parent = frame
	local edge = Instance.new("UIStroke")
	edge.Color = Ui.EDGE_SOFT
	edge.Parent = frame
	local pad = Instance.new("UIPadding")
	local p = UDim.new(0, padding or 16)
	pad.PaddingLeft, pad.PaddingRight, pad.PaddingTop, pad.PaddingBottom = p, p, UDim.new(0, padding or 14), p
	pad.Parent = frame
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 8)
	layout.Parent = frame
	frame.Parent = parent
	return frame
end

-- A legend line: a colour swatch (or none), the name and, to the right, what it means.
function Ui.legendRow(parent: Instance, swatch: Color3?, name: string, meaning: string): Frame
	local row = Instance.new("Frame")
	row.LayoutOrder = nextOrder()
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 18)
	if swatch then
		local box = Instance.new("Frame")
		box.Size = UDim2.fromOffset(22, 13)
		box.Position = UDim2.fromOffset(0, 2)
		box.BackgroundColor3 = swatch
		box.BorderSizePixel = 0
		box.Parent = row
	end
	local left = Instance.new("TextLabel")
	left.BackgroundTransparency = 1
	left.Position = UDim2.fromOffset(if swatch then 30 else 0, 0)
	left.Size = UDim2.new(0.45, 0, 1, 0)
	left.Font = Ui.FONT_BOLD
	left.TextSize = 13
	left.TextColor3 = Ui.TEXT
	left.TextXAlignment = Enum.TextXAlignment.Left
	left.Text = name
	left.Parent = row
	local right = left:Clone()
	right.Position = UDim2.new(0.45, 0, 0, 0)
	right.Size = UDim2.new(0.55, 0, 1, 0)
	right.Font = Ui.FONT
	right.TextColor3 = Ui.MUTED
	right.TextXAlignment = Enum.TextXAlignment.Right
	right.TextTruncate = Enum.TextTruncate.AtEnd
	right.Text = meaning
	right.Parent = row
	row.Parent = parent
	return row
end

-- A full-width list entry: a colour mark, the text, and onClick on a press.
function Ui.listButton(parent: Instance, text: string, mark: Color3?, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.LayoutOrder = nextOrder()
	button.BackgroundColor3 = Ui.PAGE
	button.AutoButtonColor = true
	button.Size = UDim2.new(1, 0, 0, Ui.MIN_BUTTON)
	button.Font = Ui.FONT_MEDIUM
	button.TextSize = 15
	button.TextColor3 = Ui.TEXT
	button.TextXAlignment = Enum.TextXAlignment.Left
	button.TextTruncate = Enum.TextTruncate.AtEnd
	button.Text = text
	button:SetAttribute("TestId", text)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, if mark then 20 else 8)
	pad.PaddingRight = UDim.new(0, 6)
	pad.Parent = button
	local corner = Instance.new("UICorner")
	corner.CornerRadius = Ui.CORNER
	corner.Parent = button
	if mark then
		local box = Instance.new("Frame")
		box.Size = UDim2.fromOffset(8, 14)
		box.Position = UDim2.new(0, -14, 0.5, -7)
		box.BackgroundColor3 = mark
		box.BorderSizePixel = 0
		box.Parent = button
	end
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

Ui.group = Ui.card

-- A group's heading (the website's .group > h2): mono capitals in the quiet colour.
function Ui.heading(parent: Instance, text: string): TextLabel
	local label = Ui.text(parent, string.upper(text), { size = 12, colour = Ui.MUTED })
	label.FontFace = Ui.FACE_MONO_BOLD
	return label
end

-- A list option with no box until it is picked (the website's Models "Show me" list): picked, the accent's soft
-- fill and edge.
function Ui.option(parent: Instance, text: string, on: boolean, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.LayoutOrder = nextOrder()
	button.AutoButtonColor = true
	button.BackgroundColor3 = Ui.ACCENT_SOFT
	button.BackgroundTransparency = if on then 0 else 1
	button.Size = UDim2.new(1, 0, 0, Ui.MIN_BUTTON)
	button.Font = Ui.FONT_BOLD
	button.TextSize = 15
	button.TextColor3 = Ui.TEXT
	button.TextXAlignment = Enum.TextXAlignment.Left
	button.TextTruncate = Enum.TextTruncate.AtEnd
	button.Text = text
	button:SetAttribute("TestId", text)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 12), UDim.new(0, 8)
	pad.Parent = button
	local corner = Instance.new("UICorner")
	corner.CornerRadius = Ui.CORNER
	corner.Parent = button
	local edge = Instance.new("UIStroke")
	edge.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	edge.Color = Ui.ACCENT
	edge.Thickness = 2
	edge.Enabled = on
	edge.Parent = button
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

-- A square button with a symbol (the website's ◀ ▶ beside Play): the night fill and an edge.
function Ui.iconButton(parent: Instance, symbol: string, name: string, onClick: () -> ()): TextButton
	local button = Ui.button(parent, symbol, onClick)
	button.Size = UDim2.fromOffset(44, 44)
	button.Font = Ui.FONT_BOLD
	button.TextSize = 16
	button:SetAttribute("TestId", name)
	return button
end

-- A segmented control (the website's .tabs): the choices side by side in one rounded strip; the picked one filled
-- with the accent. Returns the strip and a function that shows which is picked.
function Ui.segmented(parent: Instance, choices: { { string } }, onPick: (string) -> ()): (Frame, (string) -> ())
	local strip = Instance.new("Frame")
	strip.LayoutOrder = nextOrder()
	strip.AutomaticSize = Enum.AutomaticSize.X
	strip.Size = UDim2.fromOffset(0, Ui.MIN_BUTTON + 8)
	strip.BackgroundColor3 = Ui.PAGE
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 14)
	corner.Parent = strip
	local edge = Instance.new("UIStroke")
	edge.Color = Ui.EDGE_SOFT
	edge.Parent = strip
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.VerticalAlignment = Enum.VerticalAlignment.Center
	layout.Padding = UDim.new(0, 4)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = strip
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 4), UDim.new(0, 4)
	pad.Parent = strip
	local buttons: { [string]: TextButton } = {}
	for k, choice in choices do
		local button = Instance.new("TextButton")
		button.LayoutOrder = k
		button.AutomaticSize = Enum.AutomaticSize.X
		button.Size = UDim2.fromOffset(0, Ui.MIN_BUTTON)
		button.AutoButtonColor = true
		button.BackgroundColor3 = Ui.ACCENT
		button.BackgroundTransparency = 1
		button.Font = Ui.FONT_MEDIUM
		button.TextSize = 15
		button.TextColor3 = Ui.TEXT2
		button.Text = choice[2]
		button:SetAttribute("TestId", `segment:{choice[1]}`)
		local bpad = Instance.new("UIPadding")
		bpad.PaddingLeft, bpad.PaddingRight = UDim.new(0, 16), UDim.new(0, 16)
		bpad.Parent = button
		local bcorner = Instance.new("UICorner")
		bcorner.CornerRadius = Ui.CORNER
		bcorner.Parent = button
		button.Activated:Connect(function()
			onPick(choice[1])
		end)
		button.Parent = strip
		buttons[choice[1]] = button
	end
	strip.Parent = parent
	return strip, function(picked: string)
		for key, button in buttons do
			local on = key == picked
			button.BackgroundTransparency = if on then 0 else 1
			button.TextColor3 = if on then Ui.ACCENT_INK else Ui.TEXT2
			button.Font = if on then Ui.FONT_BOLD else Ui.FONT_MEDIUM
		end
	end
end

-- A thin line across the column.
function Ui.rule(parent: Instance): Frame
	local line = Instance.new("Frame")
	line.LayoutOrder = nextOrder()
	line.Size = UDim2.new(1, 0, 0, 1)
	line.BackgroundColor3 = Ui.LINE
	line.BorderSizePixel = 0
	line.Parent = parent
	return line
end

-- A hazard's name on its colour (a warning's kind), as wide as its text, in mono capitals (the website's .tag);
-- outlined (the colour as an edge and the text), for FORECAST and the like.
function Ui.tag(parent: Instance, text: string, colour: Color3, outlined: boolean?): TextLabel
	local label = Instance.new("TextLabel")
	label.LayoutOrder = nextOrder()
	label.AutomaticSize = Enum.AutomaticSize.XY
	label.BackgroundColor3 = colour
	label.BorderSizePixel = 0
	label.FontFace = Ui.FACE_MONO_BOLD
	label.TextSize = 12
	-- Dark text on the light hazard colours (yellow, orange), white on the rest.
	label.TextColor3 = if colour.R * 0.299 + colour.G * 0.587 + colour.B * 0.114 > 0.6 then Color3.fromRGB(17, 17, 17) else Color3.fromRGB(255, 255, 255)
	if outlined then
		label.BackgroundTransparency = 1
		label.TextColor3 = colour
		local edge = Instance.new("UIStroke")
		edge.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		edge.Color = colour
		edge.Thickness = 1.5
		edge.Parent = label
	end
	label.TextWrapped = true
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.Text = text
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft, pad.PaddingRight, pad.PaddingTop, pad.PaddingBottom = UDim.new(0, 10), UDim.new(0, 10), UDim.new(0, 3), UDim.new(0, 3)
	pad.Parent = label
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 6)
	corner.Parent = label
	label.Parent = parent
	return label
end

-- A named line: the name in the muted colour, then its value, wrapped.
function Ui.fact(parent: Instance, name: string, value: string): TextLabel
	local label = Ui.text(parent, "", { size = 13 })
	label.RichText = true
	local safe = string.gsub(string.gsub(string.gsub(value, "&", "&amp;"), "<", "&lt;"), ">", "&gt;")
	label.Text = `<font color="#93a2b7">{name}</font>  {safe}`
	return label
end

-- A product's text as issued: fixed-width, on a darker block with a line down its left side.
function Ui.bulletin(parent: Instance, text: string): Frame
	-- (2026-11-30: the accent bar was a child sized to the block's whole height inside the block's list layout,
	-- while the block sized itself to its children: the two grew each other and pushed the text out of sight.
	-- The bar is gone: the block has a soft edge instead.)
	local block = Instance.new("Frame")
	block.LayoutOrder = nextOrder()
	block.Size = UDim2.new(1, 0, 0, 0)
	block.AutomaticSize = Enum.AutomaticSize.Y
	block.BackgroundColor3 = Color3.fromRGB(7, 12, 22)
	block.BorderSizePixel = 0
	block.ClipsDescendants = true
	local blockCorner = Instance.new("UICorner")
	blockCorner.CornerRadius = Ui.CORNER
	blockCorner.Parent = block
	local stroke = Instance.new("UIStroke")
	stroke.Color = Ui.EDGE_SOFT
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Parent = block
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft, pad.PaddingRight, pad.PaddingTop, pad.PaddingBottom = UDim.new(0, 12), UDim.new(0, 10), UDim.new(0, 8), UDim.new(0, 8)
	pad.Parent = block
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = block
	Ui.longText(block, text, { size = 13, mono = true })
	block.Parent = parent
	return block
end

-- Removes what a panel section holds (for redrawing it).
function Ui.clear(parent: Instance)
	for _, child in parent:GetChildren() do
		if child:IsA("GuiObject") then
			child:Destroy()
		end
	end
end

-- A sub-column whose height follows its contents (to group rows that are redrawn together).
function Ui.section(parent: Instance): Frame
	local frame = Instance.new("Frame")
	frame.LayoutOrder = nextOrder()
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.new(1, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 4)
	layout.Parent = frame
	frame.Parent = parent
	return frame
end

-- "06Z" from an hour of the world's clock.
function Ui.clock(hour: number): string
	return string.format("%02dZ", math.round(hour) % 24)
end

-- "11/11/26 Day 3": the real UTC date a world hour falls on and the world day's place in it (8 to a
-- real day), from the weather server's locked clock (js/forecast/calendar.js); nil without one.
function Ui.dateText(hour: number, calendar: any): string?
	if type(calendar) ~= "table" or type(calendar.offset) ~= "number" then
		return nil
	end
	local seconds = (hour + 1e-6 - calendar.offset) / (calendar.simHoursPerRealHour or 8) * 3600
	local t = os.date("!*t", math.floor(seconds)) :: any
	local day = math.floor((seconds % 86400) / 10800) + 1
	return string.format("%02d/%02d/%02d Day %d", t.month, t.day, t.year % 100, day)
end

return Ui
