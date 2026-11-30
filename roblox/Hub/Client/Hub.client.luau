--!strict
--[[
	(2026-11-30) The High Risk hub: the first thing a player sees. A full-screen page in "Storm Glass", the
	website's look (roblox/Client/Modules/Products/Ui.luau; css/site.css), with the two ways in:

	  Sandbox       the live world: the same weather on every server, chase it with everyone
	  Sounding Lab  build a sounding (or bring one from the website by code) and spawn a storm in it, solo

	Each card's button asks the hub's server to send the player there (HubTravel, Hub.server.luau). There is no
	character in the hub (Players.CharacterAutoLoads is off in hub.project.json), so the page covers the screen.
	Wide screens put the cards side by side; narrow ones (phones) stack them.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local StarterGui = game:GetService("StarterGui")
local TeleportService = game:GetService("TeleportService")

local player = Players.LocalPlayer :: Player
local travel = ReplicatedStorage:WaitForChild("HubTravel") :: RemoteEvent

-- Storm Glass (Ui.luau)
local C = {
	page = Color3.fromRGB(11, 18, 32),
	panel = Color3.fromRGB(17, 26, 43),
	panel2 = Color3.fromRGB(22, 35, 58),
	edge = Color3.fromRGB(27, 39, 64),
	line = Color3.fromRGB(36, 50, 74),
	text = Color3.fromRGB(232, 238, 246),
	text2 = Color3.fromRGB(180, 192, 208),
	muted = Color3.fromRGB(147, 162, 183),
	accent = Color3.fromRGB(76, 201, 240),
	accentSoft = Color3.fromRGB(18, 50, 74),
	accentInk = Color3.fromRGB(11, 18, 32),
	forecast = Color3.fromRGB(255, 200, 87),
	warn = Color3.fromRGB(255, 120, 110),
}
local FONT = Enum.Font.BuilderSans
local FONT_MEDIUM = Enum.Font.BuilderSansMedium
local FONT_BOLD = Enum.Font.BuilderSansBold
local FACE_MONO_BOLD = Font.new("rbxasset://fonts/families/RobotoMono.json", Enum.FontWeight.Bold)
local FACE_MONO = Font.new("rbxasset://fonts/families/RobotoMono.json", Enum.FontWeight.Regular)

local function make(className: string, props: { [string]: any }, parent: Instance?): any
	local inst = Instance.new(className)
	for k, v in props do
		(inst :: any)[k] = v
	end
	if parent then
		inst.Parent = parent
	end
	return inst
end

local function corner(parent: Instance, r: number)
	make("UICorner", { CornerRadius = UDim.new(0, r) }, parent)
end

local function stroke(parent: Instance, colour: Color3)
	make("UIStroke", { Color = colour, Thickness = 1, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, parent)
end

local function text(parent: Instance, value: string, props: { [string]: any }): TextLabel
	local l = make("TextLabel", {
		BackgroundTransparency = 1,
		Size = UDim2.new(1, 0, 0, 0),
		AutomaticSize = Enum.AutomaticSize.Y,
		Font = FONT,
		TextSize = 16,
		TextColor3 = C.text2,
		TextXAlignment = Enum.TextXAlignment.Left,
		TextWrapped = true,
		RichText = true,
		Text = value,
	}, parent)
	for k, v in props do
		(l :: any)[k] = v
	end
	return l
end

local function list(parent: Instance, padding: number, direction: Enum.FillDirection?): UIListLayout
	return make("UIListLayout", {
		SortOrder = Enum.SortOrder.LayoutOrder,
		Padding = UDim.new(0, padding),
		FillDirection = direction or Enum.FillDirection.Vertical,
	}, parent)
end

local function pad(parent: Instance, x: number, y: number)
	make("UIPadding", { PaddingLeft = UDim.new(0, x), PaddingRight = UDim.new(0, x), PaddingTop = UDim.new(0, y), PaddingBottom = UDim.new(0, y) }, parent)
end

-- ─── the page ────────────────────────────────────────────────────────────────
pcall(function()
	StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.PlayerList, false)
	StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, false)
end)

local gui = make("ScreenGui", { Name = "Hub", ResetOnSpawn = false, IgnoreGuiInset = true, ZIndexBehavior = Enum.ZIndexBehavior.Sibling }, player:WaitForChild("PlayerGui"))
local back = make("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.page, BorderSizePixel = 0 }, gui)
-- (a soft glow from the top, as the website's header)
make("UIGradient", {
	Rotation = 90,
	Color = ColorSequence.new({ ColorSequenceKeypoint.new(0, Color3.fromRGB(16, 34, 56)), ColorSequenceKeypoint.new(0.55, C.page), ColorSequenceKeypoint.new(1, C.page) }),
}, back)

local scroll = make("ScrollingFrame", {
	Size = UDim2.fromScale(1, 1),
	BackgroundTransparency = 1,
	BorderSizePixel = 0,
	ScrollBarThickness = 4,
	CanvasSize = UDim2.new(),
	AutomaticCanvasSize = Enum.AutomaticSize.Y,
	ScrollingDirection = Enum.ScrollingDirection.Y,
}, back)
local column = make("Frame", {
	AnchorPoint = Vector2.new(0.5, 0),
	Position = UDim2.fromScale(0.5, 0),
	Size = UDim2.new(1, 0, 0, 0),
	AutomaticSize = Enum.AutomaticSize.Y,
	BackgroundTransparency = 1,
}, scroll)
make("UISizeConstraint", { MaxSize = Vector2.new(1040, math.huge) }, column)
list(column, 22)
local columnPad = make("UIPadding", {}, column)

-- the brand
local brand = make("Frame", { LayoutOrder = 1, Size = UDim2.new(1, 0, 0, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 1 }, column)
list(brand, 6)
text(brand, "HIGH RISK", { LayoutOrder = 1, FontFace = FACE_MONO_BOLD, TextSize = 14, TextColor3 = C.accent })
local title = text(brand, "Chase the storms everyone sees.", { LayoutOrder = 2, Font = FONT_BOLD, TextSize = 40, TextColor3 = C.text })
local blurb = text(brand, "One weather engine runs the sky for every server: the same outlooks, warnings and storms you can follow on the website, live in the game.", {
	LayoutOrder = 3,
	TextSize = 18,
})

-- the cards
local cards = make("Frame", { LayoutOrder = 2, Size = UDim2.new(1, 0, 0, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 1 }, column)
local cardsLayout = list(cards, 16, Enum.FillDirection.Horizontal)

local status = text(column, "", { LayoutOrder = 3, TextColor3 = C.warn, TextSize = 15 })

type CardSpec = { key: string, tag: string, tagColour: Color3, name: string, body: string, points: { string }, action: string }
local SPECS: { CardSpec } = {
	{
		key = "sandbox",
		tag = "LIVE",
		tagColour = C.accent,
		name = "Sandbox",
		body = "The live world. The weather here is the engine's, shared with every server and the website.",
		points = { "Drive the plains and chase today's storms", "Radar, outlooks, warnings and models on the weather screen", "Play with everyone online" },
		action = "Play",
	},
	{
		key = "lab",
		tag = "SOLO",
		tagColour = C.forecast,
		name = "Sounding Lab",
		body = "Build a sounding and watch a storm grow in it, on a server of your own.",
		points = { "Skew-T and hodograph you can drag", "Bring a sounding from the website with a share code", "Spawn a supercell and see what it makes" },
		action = "Open the lab",
	},
}

local buttons: { [string]: TextButton } = {}
local cardFrames: { Frame } = {}
local busy = false

local function go(key: string)
	if busy then
		return
	end
	busy = true
	status.Text = ""
	for k, b in buttons do
		b.Text = if k == key then "Going..." else b.Text
		b.AutoButtonColor = false
	end
	travel:FireServer(key)
	-- (if nothing happens, let them try again)
	task.delay(12, function()
		if busy then
			busy = false
			for k, b in buttons do
				b.AutoButtonColor = true
				b.Text = SPECS[if k == "sandbox" then 1 else 2].action
			end
		end
	end)
end

for i, spec in SPECS do
	local card = make("Frame", {
		LayoutOrder = i,
		Size = UDim2.new(0.5, -8, 0, 0),
		AutomaticSize = Enum.AutomaticSize.Y,
		BackgroundColor3 = C.panel,
		BackgroundTransparency = 0.04,
	}, cards)
	corner(card, 16)
	stroke(card, C.edge)
	pad(card, 22, 20)
	list(card, 10)
	table.insert(cardFrames, card)

	local tag = make("TextLabel", {
		LayoutOrder = 1,
		AutomaticSize = Enum.AutomaticSize.X,
		Size = UDim2.fromOffset(0, 24),
		BackgroundTransparency = 1,
		FontFace = FACE_MONO_BOLD,
		TextSize = 12,
		TextColor3 = spec.tagColour,
		Text = spec.tag,
	}, card)
	corner(tag, 6)
	stroke(tag, spec.tagColour)
	make("UIPadding", { PaddingLeft = UDim.new(0, 8), PaddingRight = UDim.new(0, 8) }, tag)

	text(card, spec.name, { LayoutOrder = 2, Font = FONT_BOLD, TextSize = 28, TextColor3 = C.text })
	text(card, spec.body, { LayoutOrder = 3, TextSize = 17 })
	local bullets = make("Frame", { LayoutOrder = 4, Size = UDim2.new(1, 0, 0, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 1 }, card)
	list(bullets, 4)
	for n, point in spec.points do
		text(bullets, "·  " .. point, { LayoutOrder = n, TextSize = 15, TextColor3 = C.muted })
	end
	make("Frame", { LayoutOrder = 5, Size = UDim2.fromOffset(1, 4), BackgroundTransparency = 1 }, card)
	local button = make("TextButton", {
		LayoutOrder = 6,
		Size = UDim2.new(1, 0, 0, 48),
		BackgroundColor3 = if i == 1 then C.accent else C.page,
		AutoButtonColor = true,
		Font = if i == 1 then FONT_BOLD else FONT_MEDIUM,
		TextSize = 18,
		TextColor3 = if i == 1 then C.accentInk else C.text,
		Text = spec.action,
	}, card)
	corner(button, 12)
	stroke(button, if i == 1 then C.accent else C.line)
	buttons[spec.key] = button
	local key = spec.key
	button.MouseButton1Click:Connect(function()
		go(key)
	end)
end

text(column, "Simulated weather for a game: not a forecast for anywhere real.", { LayoutOrder = 4, FontFace = FACE_MONO, TextSize = 12, TextColor3 = C.muted })

travel.OnClientEvent:Connect(function(message: string)
	busy = false
	status.Text = message
	for k, b in buttons do
		b.AutoButtonColor = true
		b.Text = SPECS[if k == "sandbox" then 1 else 2].action
	end
end)

-- ─── wide or narrow ──────────────────────────────────────────────────────────
local function layout()
	local cam = workspace.CurrentCamera
	local size = if cam then cam.ViewportSize else Vector2.new(1280, 720)
	local narrow = size.X < 760
	local side = if narrow then 16 else math.max(32, size.X * 0.06)
	columnPad.PaddingLeft, columnPad.PaddingRight = UDim.new(0, side), UDim.new(0, side)
	columnPad.PaddingTop = UDim.new(0, if narrow then 64 else math.max(72, size.Y * 0.12))
	columnPad.PaddingBottom = UDim.new(0, 32)
	cardsLayout.FillDirection = if narrow then Enum.FillDirection.Vertical else Enum.FillDirection.Horizontal
	for _, card in cardFrames do
		card.Size = if narrow then UDim2.new(1, 0, 0, 0) else UDim2.new(0.5, -8, 0, 0)
	end
	title.TextSize = if narrow then 30 else 40
	blurb.TextSize = if narrow then 16 else 18
end
layout()
if workspace.CurrentCamera then
	workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(layout)
end

-- the loading screen carried through a teleport: the same page colour, so the jump looks like one app
local loading = make("ScreenGui", { Name = "HighRiskLoading", IgnoreGuiInset = true })
local loadingBack = make("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.page, BorderSizePixel = 0 }, loading)
make("TextLabel", {
	AnchorPoint = Vector2.new(0.5, 0.5),
	Position = UDim2.fromScale(0.5, 0.5),
	Size = UDim2.fromOffset(400, 40),
	BackgroundTransparency = 1,
	FontFace = FACE_MONO_BOLD,
	TextSize = 16,
	TextColor3 = C.accent,
	Text = "HIGH RISK",
}, loadingBack)
pcall(function()
	TeleportService:SetTeleportGui(loading)
end)
