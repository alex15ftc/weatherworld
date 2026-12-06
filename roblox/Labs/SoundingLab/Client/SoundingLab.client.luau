--!strict
--[[
	(2026-11-28) The Sounding Lab: set up a sounding with sliders (or by typing values), watch the Skew-T and
	hodograph redraw, read it as a forecaster would, and spawn a storm in it with the storm lab's own physics.

	  Controls (left)  every value has a slider and a number box (Controls.luau): the surface air, the mixed
	                   layer and cap, the lapse rates, moisture aloft and the wind at the surface, 1, 3, 6, 9 and
	                   12 km. Any change rebuilds the profile (Presets.build) and redraws.
	  Hodograph        its dots are the wind controls: drag one and its direction and speed follow.
	  Skew-T           the surface temperature and dew point dots are the surface controls. The other dots
	                   fine-tune single levels (neighbours follow; Shift moves one level alone); the next slider
	                   change rebuilds the profile and replaces them.
	  Import (paste)    reads a real sounding (University of Wyoming text, SPC/SHARPpy, CSV, JSON); a slider change goes back
	                   to the controls' profile.
	  Spawn storm      sends the sounding to the server, which plans the storm lab's next storm in it.
	  Import           a share code from the website's sounding view ("Send to the game": the server fetches it,
	                   SoundingLabImport) or pasted text: Wyoming, SPC/SHARPpy, CSV or the High Risk JSON file.
	  Back to the hub  in the Lab place, the Roblox menu's Reset button (ResetButtonCallback: the Lab has no
	                   character to reset) takes the player back to the High Risk hub (Shared/Places).

	(2026-11-30) Styled as "Storm Glass", the website's look (roblox/Client/Modules/Products/Ui.luau): dark glass
	panels with a soft edge, buttons with an edge, the accent for the one main action, mono headings. The
	diagrams keep the weather's own colours.

	The diagrams' backgrounds are drawn once into EditableImages (frames if one can't be made); the profile
	lines are pooled frames.

	Toggle with the "Sounding Lab" icon or the K key.

	(2026-12-01, the owner: "the UI less invasive") The Sounding Lab, Settings and Clear lab buttons are TopbarPlus
	icons in Roblox's own top bar (ReplicatedStorage.Packages.topbarplus; plain buttons if it is missing). Settings
	has a cinematic mode: the storm lab's free camera (its FreeCam attribute) with every screen UI hidden; C leaves it.
]]

local AssetService = game:GetService("AssetService")
local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local LabFolder = Shared:WaitForChild("SoundingLab")
local Analysis = require(LabFolder:WaitForChild("Analysis")) :: any
local Controls = require(LabFolder:WaitForChild("Controls")) :: any
local Parse = require(LabFolder:WaitForChild("Parse")) :: any
local Diagram = require(LabFolder:WaitForChild("Diagram")) :: any
local Sounding = require(Shared:WaitForChild("Tornado"):WaitForChild("Sounding")) :: any
local Planner = require(Shared:WaitForChild("Tornado"):WaitForChild("Planner")) :: any
local Lifecycle = require(Shared:WaitForChild("Tornado"):WaitForChild("Lifecycle")) :: any

local spawnRemote = ReplicatedStorage:WaitForChild("SoundingLabSpawn") :: RemoteEvent
local statusRemote = ReplicatedStorage:WaitForChild("SoundingLabStatus") :: RemoteEvent

local player = Players.LocalPlayer
local KT = 0.514444

-- ─── style ────────────────────────────────────────────────────────────────────
local C = {
	-- Storm Glass (Ui.luau)
	panel = Color3.fromRGB(17, 26, 43),
	plot = Color3.fromRGB(11, 18, 32),
	border = Color3.fromRGB(27, 39, 64),
	line = Color3.fromRGB(36, 50, 74),
	text = Color3.fromRGB(232, 238, 246),
	dim = Color3.fromRGB(147, 162, 183),
	head = Color3.fromRGB(147, 162, 183),
	button = Color3.fromRGB(11, 18, 32),
	buttonOn = Color3.fromRGB(18, 50, 74),
	accent = Color3.fromRGB(76, 201, 240),
	accentInk = Color3.fromRGB(11, 18, 32),
	track = Color3.fromRGB(36, 50, 74),
	fill = Color3.fromRGB(76, 201, 240),
	-- the diagrams: the weather's own colours
	iso = Color3.fromRGB(70, 82, 104),
	zero = Color3.fromRGB(70, 140, 220),
	dry = Color3.fromRGB(150, 100, 55),
	moist = Color3.fromRGB(60, 130, 80),
	mix = Color3.fromRGB(60, 120, 130),
	temp = Color3.fromRGB(235, 70, 60),
	dew = Color3.fromRGB(60, 200, 90),
	parcel = Color3.fromRGB(241, 245, 249), -- the mixed-layer parcel, white as the website's
	wet = Color3.fromRGB(34, 211, 238),
	cape = Color3.fromRGB(239, 68, 68),
	cin = Color3.fromRGB(59, 130, 246),
	h03 = Color3.fromRGB(235, 70, 60),
	h36 = Color3.fromRGB(70, 200, 90),
	h69 = Color3.fromRGB(230, 210, 70),
	h912 = Color3.fromRGB(80, 200, 230),
	rm = Color3.fromRGB(255, 120, 110),
	lm = Color3.fromRGB(120, 160, 255),
}
local FONT = Enum.Font.BuilderSansMedium
local FONT_BOLD = Enum.Font.BuilderSansBold
local MONO = Enum.Font.RobotoMono
local FACE_MONO_BOLD = Font.new("rbxasset://fonts/families/RobotoMono.json", Enum.FontWeight.Bold)

-- (2026-12-05, the owner: "the UI ... as the engine's") Laid out as the website's sounding view (js/pages/
-- soundingPanel.js): the Skew-T, and beside it the hodograph, a row of the key numbers in plain words, then the full
-- tables; the hazard type in the header.
local PANEL_W, PANEL_H = 1420, 760
local CTRL_X, CTRL_Y, CTRL_W, CTRL_H = 12, 50, 300, 698
local SKEW_X, SKEW_Y, SKEW_W, SKEW_H = 362, 50, 500, 500
local HODO_X, HODO_Y, HODO_S = 880, 50, 292
local SIDE_X, SIDE_W = 880, 528 -- the column beside the Skew-T
local NOTE_X, NOTE_W = HODO_X + HODO_S + 10, SIDE_W - HODO_S - 10 -- beside the hodograph: the storm mode
local KEYS_Y, KEYS_H = HODO_Y + HODO_S + 10, 62
local TABLES_Y = KEYS_Y + KEYS_H + 8

local function heightColor(z: number): Color3
	return if z <= 3000 then C.h03 elseif z <= 6000 then C.h36 elseif z <= 9000 then C.h69 else C.h912
end

-- ─── building blocks ─────────────────────────────────────────────────────────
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

local function label(parent: Instance, text: string, x: number, y: number, w: number, h: number, props: { [string]: any }?): TextLabel
	local l = make("TextLabel", {
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(x, y),
		Size = UDim2.fromOffset(w, h),
		Font = FONT,
		TextSize = 12,
		TextColor3 = C.dim,
		Text = text,
		TextXAlignment = Enum.TextXAlignment.Left,
	}, parent)
	for k, v in props or {} do
		(l :: any)[k] = v
	end
	return l
end

-- A Storm Glass button: dark with an edge; `primary` fills it with the accent (the one main action).
local function button(parent: Instance, text: string, x: number, y: number, w: number, h: number, primary: boolean?): TextButton
	local b = make("TextButton", {
		Position = UDim2.fromOffset(x, y),
		Size = UDim2.fromOffset(w, h),
		BackgroundColor3 = if primary then C.accent else C.button,
		AutoButtonColor = true,
		Font = if primary then FONT_BOLD else FONT,
		TextSize = 14,
		TextColor3 = if primary then C.accentInk else C.text,
		Text = text,
	}, parent)
	corner(b, 10)
	make("UIStroke", { Color = if primary then C.accent else C.line, Thickness = 1, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, b)
	return b
end

-- A mono heading, as the website's.
local function heading(parent: Instance, text: string, x: number, y: number, w: number, h: number, size: number?): TextLabel
	return make("TextLabel", {
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(x, y),
		Size = UDim2.fromOffset(w, h),
		FontFace = FACE_MONO_BOLD,
		TextSize = size or 11,
		TextColor3 = C.head,
		Text = text,
		TextXAlignment = Enum.TextXAlignment.Left,
	}, parent)
end

local function isPress(input: InputObject): boolean
	return input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch
end

-- A line segment drawn as a rotated frame.
local function placeSegment(f: Frame, x1: number, y1: number, x2: number, y2: number, thick: number)
	local dx, dy = x2 - x1, y2 - y1
	local len = math.sqrt(dx * dx + dy * dy)
	f.Position = UDim2.fromOffset((x1 + x2) / 2, (y1 + y2) / 2)
	f.Size = UDim2.fromOffset(len + thick * 0.5, thick)
	f.Rotation = math.deg(math.atan2(dy, dx))
	f.Visible = len > 0.01
end

local function newSegment(parent: Instance, color: Color3, transparency: number, z: number): Frame
	return make("Frame", {
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundColor3 = color,
		BackgroundTransparency = transparency,
		BorderSizePixel = 0,
		ZIndex = z,
	}, parent)
end

--[[
	A canvas for a diagram's background: an EditableImage the size of the box when one can be made (one image in
	place of thousands of frames), else frames. `line` draws a clipped polyline in pixels; `clear` wipes it.
]]
type Canvas = {
	line: (pts: { { number } }, color: Color3, transparency: number, thick: number) -> (),
	clear: () -> (),
	holder: Frame,
	image: boolean,
}
local function newCanvas(parent: Instance, w: number, h: number, background: Color3): Canvas
	local holder = make("Frame", { BackgroundTransparency = 1, Size = UDim2.fromScale(1, 1), ZIndex = 1 }, parent)
	local ok, img = pcall(function()
		return (AssetService :: any):CreateEditableImage({ Size = Vector2.new(w, h) })
	end)
	if ok and img then
		local shown = pcall(function()
			make("ImageLabel", {
				BackgroundTransparency = 1,
				Size = UDim2.fromScale(1, 1),
				ImageContent = (Content :: any).fromObject(img),
				ZIndex = 1,
			}, holder)
		end)
		if shown then
			local function clear()
				img:DrawRectangle(Vector2.zero, Vector2.new(w, h), background, 0, Enum.ImageCombineType.Overwrite)
			end
			clear()
			-- (DrawLine refuses any point outside the image: every point is held to its last pixel)
			local function inside(x: number, y: number): Vector2
				return Vector2.new(math.clamp(math.floor(x + 0.5), 0, w - 1), math.clamp(math.floor(y + 0.5), 0, h - 1))
			end
			return {
				holder = holder,
				image = true,
				clear = clear,
				line = function(pts, color, transparency, thick)
					for i = 2, #pts do
						local a1, b1, a2, b2 = Diagram.clip(pts[i - 1][1], pts[i - 1][2], pts[i][1], pts[i][2], w - 1, h - 1)
						if a1 then
							pcall(function() -- (a background line is never worth stopping the lab for)
								local p1 = inside(a1, b1 :: number)
								local p2 = inside(a2 :: number, b2 :: number)
								img:DrawLine(p1, p2, color, transparency, Enum.ImageCombineType.BlendSourceOver)
								if thick > 1.2 then
									-- (a second line beside it for a thicker one, on the side that stays inside)
									local dx, dy = math.abs(p2.X - p1.X), math.abs(p2.Y - p1.Y)
									local ox, oy = if dx > dy then 0 else 1, if dx > dy then 1 else 0
									if math.max(p1.X, p2.X) + ox > w - 1 or math.max(p1.Y, p2.Y) + oy > h - 1 then
										ox, oy = -ox, -oy
									end
									img:DrawLine(inside(p1.X + ox, p1.Y + oy), inside(p2.X + ox, p2.Y + oy), color, transparency, Enum.ImageCombineType.BlendSourceOver)
								end
							end)
						end
					end
				end,
			}
		end
		pcall(function()
			img:Destroy()
		end)
	end
	-- (frames)
	return {
		holder = holder,
		image = false,
		clear = function()
			holder:ClearAllChildren()
		end,
		line = function(pts, color, transparency, thick)
			for i = 2, #pts do
				local a1, b1, a2, b2 = Diagram.clip(pts[i - 1][1], pts[i - 1][2], pts[i][1], pts[i][2], w, h)
				if a1 then
					placeSegment(newSegment(holder, color, transparency, 2), a1, b1 :: number, a2 :: number, b2 :: number, thick)
				end
			end
		end,
	}
end

-- A pool of segments for lines redrawn on every change.
type Pool = { parent: Instance, color: Color3, thick: number, transparency: number, z: number, frames: { Frame }, used: number }
local function newPool(parent: Instance, color: Color3, thick: number, transparency: number, z: number): Pool
	return { parent = parent, color = color, thick = thick, transparency = transparency, z = z, frames = {}, used = 0 }
end
local function poolBegin(p: Pool)
	p.used = 0
end
local function poolSeg(p: Pool, x1: number, y1: number, x2: number, y2: number, w: number, h: number, color: Color3?)
	local a1, b1, a2, b2 = Diagram.clip(x1, y1, x2, y2, w, h)
	if not a1 then
		return
	end
	p.used += 1
	local f = p.frames[p.used]
	if not f then
		f = newSegment(p.parent, p.color, p.transparency, p.z)
		p.frames[p.used] = f
	end
	f.BackgroundColor3 = color or p.color
	placeSegment(f, a1, b1 :: number, a2 :: number, b2 :: number, p.thick)
end
local function poolEnd(p: Pool)
	for i = p.used + 1, #p.frames do
		p.frames[i].Visible = false
	end
end

local function dot(parent: Instance, color: Color3, size: number, z: number, text: string?): TextButton
	local d = make("TextButton", {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Size = UDim2.fromOffset(size, size),
		BackgroundColor3 = color,
		AutoButtonColor = false,
		Text = text or "",
		TextSize = 9,
		Font = FONT_BOLD,
		TextColor3 = Color3.new(0, 0, 0),
		ZIndex = z,
	}, parent)
	corner(d, size)
	return d
end

-- ─── the window ──────────────────────────────────────────────────────────────
local gui = make("ScreenGui", { Name = "SoundingLab", ResetOnSpawn = false, ZIndexBehavior = Enum.ZIndexBehavior.Sibling, DisplayOrder = 20 }, player:WaitForChild("PlayerGui"))

-- the place this is (Shared/Places): the Lab, or a test copy without it
local placesModule = Shared:FindFirstChild("Places")
local Places = if placesModule and placesModule:IsA("ModuleScript") then require(placesModule) :: any else nil
local inLab = Places ~= nil and Places.here() == "lab"

-- ─── the top bar ─────────────────────────────────────────────────────────────
-- (2026-12-01) TopbarPlus icons in Roblox's top bar; if the package isn't there, plain buttons along the top left
local Icon: any = nil
do
	local packages = ReplicatedStorage:FindFirstChild("Packages")
	local iconModule = packages and packages:WaitForChild("topbarplus", 10)
	if iconModule and iconModule:IsA("ModuleScript") then
		local ok, mod = pcall(require, iconModule)
		if ok then
			Icon = mod
		else
			warn("[SoundingLab] TopbarPlus failed to load: " .. tostring(mod))
		end
	end
end
local fallbackX = 12
local function fallbackButton(text: string): TextButton
	local w = 24 + 8 * #text
	local b = button(gui, text, fallbackX, 10, w, 36)
	fallbackX += w + 8
	return b
end
-- A toggle in the top bar. `changed` hears every turn on or off (a click, or the setter returned).
local function topToggle(text: string, order: number, changed: (boolean) -> ()): (boolean) -> ()
	if Icon then
		local icon = Icon.new():setLabel(text):setOrder(order)
		icon.toggled:Connect(function(on: boolean)
			changed(on)
		end)
		return function(on: boolean)
			if on then
				icon:select()
			else
				icon:deselect()
			end
		end
	end
	local b = fallbackButton(text)
	local state = false
	local function set(on: boolean)
		if on == state then
			return
		end
		state = on
		b.BackgroundColor3 = if on then C.buttonOn else C.button
		local stroke = b:FindFirstChildOfClass("UIStroke")
		if stroke then
			stroke.Color = if on then C.accent else C.line
		end
		changed(on)
	end
	b.MouseButton1Click:Connect(function()
		set(not state)
	end)
	return set
end
-- A one-click action in the top bar.
local function topAction(text: string, order: number, act: () -> ())
	if Icon then
		local icon = Icon.new():setLabel(text):setOrder(order):oneClick(true)
		icon.selected:Connect(act)
		return
	end
	fallbackButton(text).MouseButton1Click:Connect(act)
end

local panel = make("Frame", {
	AnchorPoint = Vector2.new(0.5, 0.5),
	Position = UDim2.fromScale(0.5, 0.5),
	Size = UDim2.fromOffset(PANEL_W, PANEL_H),
	BackgroundColor3 = C.panel,
	BackgroundTransparency = 0.04,
	Active = true,
	Visible = false,
}, gui)
corner(panel, 14)
make("UIStroke", { Color = C.border, Thickness = 1 }, panel)
local uiScale = make("UIScale", {}, panel)
local function rescale()
	local cam = workspace.CurrentCamera
	if cam then
		local v = cam.ViewportSize
		uiScale.Scale = math.min(1, (v.X - 40) / PANEL_W, (v.Y - 80) / PANEL_H)
	end
end
rescale()
if workspace.CurrentCamera then
	workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(rescale)
end

heading(panel, "SOUNDING LAB", 16, 10, 220, 30, 16).TextColor3 = C.text
local resetButton = button(panel, "Reset", 728, 8, 80, 34)
local pasteButton = button(panel, "Import", 816, 8, 100, 34)
local randomButton = button(panel, "Use random", 924, 8, 108, 34)
local efButton = button(panel, "EF: Auto", 1040, 8, 100, 34)
local spawnButton = button(panel, "Spawn storm", 1148, 8, 214, 34, true)
local closeButton = button(panel, "✕", 1370, 8, 38, 34)
-- (the hazard type, as the website's header shows it: a coloured tag and its words)
local HAZARD_COLOURS = {
	["PDS TOR"] = Color3.fromRGB(255, 77, 255),
	TOR = Color3.fromRGB(255, 77, 77),
	["MRGL TOR"] = Color3.fromRGB(255, 138, 138),
	SVR = Color3.fromRGB(250, 204, 21),
	["MRGL SVR"] = Color3.fromRGB(56, 189, 248),
	NONE = Color3.fromRGB(148, 163, 184),
}
local HAZARD_WORDS = {
	["PDS TOR"] = "Particularly dangerous tornado setup",
	TOR = "Tornado setup",
	["MRGL TOR"] = "Marginal tornado setup",
	SVR = "Severe storm setup",
	["MRGL SVR"] = "Marginal severe setup",
	NONE = "No severe setup",
}
local hazardTag = make("TextLabel", {
	Position = UDim2.fromOffset(196, 12),
	Size = UDim2.fromOffset(84, 26),
	BackgroundColor3 = C.panel,
	FontFace = FACE_MONO_BOLD,
	TextSize = 13,
	Text = "NONE",
}, panel)
corner(hazardTag, 6)
local hazardStroke = make("UIStroke", { Thickness = 1.5, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, hazardTag)
local hazardWords = label(panel, "", 290, 12, 420, 26, { TextSize = 14 })

-- ─── state ───────────────────────────────────────────────────────────────────
local values: { [string]: number } = table.clone(Controls.DEFAULT)
local rows: { { number } } = {}
local result: any = nil
-- "controls", "edited" (hand-edited levels), "pasted", "storm" (the storm lab's own), "made" (made for an EF rating)
local source = "controls"
local stormNote = "" -- what the storm lab's sounding is (source "storm")
local touched = false -- the player has changed the sounding since one was last applied to the panel
-- (a sounding not built by the controls: imported, or the storm lab's; the sliders show its closest fit)
local function given(): boolean
	return source == "pasted" or source == "storm" or source == "made"
end
local efChoice = "Auto"
local randomEF: number? = nil -- (the rating "Random" drew, and made the sounding on screen for)
local EF_CHOICES = { "Auto", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5", "Random" }
local dirty = false -- redraw wanted
local rebuild = false -- rows to be rebuilt from the controls first
local setControl: (key: string, x: number, fromUser: boolean) -> ()
local awaitingOwn = false -- this player sent the sounding on screen to the storm lab (its storms are planned in it)

-- ─── the controls column ─────────────────────────────────────────────────────
local ctrlScroll = make("ScrollingFrame", {
	Position = UDim2.fromOffset(CTRL_X, CTRL_Y),
	Size = UDim2.fromOffset(CTRL_W, CTRL_H),
	BackgroundColor3 = C.plot,
	BorderSizePixel = 0,
	ScrollBarThickness = 5,
	VerticalScrollBarInset = Enum.ScrollBarInset.ScrollBar,
	CanvasSize = UDim2.fromOffset(0, 0),
	AutomaticCanvasSize = Enum.AutomaticSize.Y,
	ScrollingDirection = Enum.ScrollingDirection.Y,
}, panel)
make("UIStroke", { Color = C.border }, ctrlScroll)

type Row = { track: Frame, fill: Frame, knob: Frame, box: TextBox }
local controlRows: { [string]: Row } = {}
local sliderDrag: string? = nil

local function fmtValue(key: string, x: number): string
	local c = Controls.get(key)
	if c and c.step >= 1 then
		return string.format("%d", math.floor(x + 0.5))
	end
	return string.format("%.1f", x)
end

local function showControl(key: string)
	local r, c = controlRows[key], Controls.get(key)
	if not (r and c) then
		return
	end
	local k = (values[key] - c.min) / (c.max - c.min)
	r.fill.Size = UDim2.fromScale(k, 1)
	r.knob.Position = UDim2.fromScale(k, 0.5)
	if not r.box:IsFocused() then
		r.box.Text = fmtValue(key, values[key])
	end
end

do
	local y = 6
	local lastGroup = ""
	for _, c in Controls.list do
		if c.group ~= lastGroup then
			lastGroup = c.group
			y += if y > 6 then 6 else 0
			heading(ctrlScroll, string.upper(c.group), 10, y, 260, 16)
			y += 20
		end
		local rowY = y
		label(ctrlScroll, c.label, 10, rowY, 92, 22, { TextColor3 = C.text, TextSize = 12, TextTruncate = Enum.TextTruncate.AtEnd })
		local track = make("Frame", {
			Position = UDim2.fromOffset(104, rowY + 8),
			Size = UDim2.fromOffset(98, 6),
			BackgroundColor3 = C.track,
			BorderSizePixel = 0,
			Active = true,
		}, ctrlScroll)
		corner(track, 3)
		local fill = make("Frame", { Size = UDim2.fromScale(0.5, 1), BackgroundColor3 = C.fill, BorderSizePixel = 0 }, track)
		corner(fill, 3)
		local knob = make("Frame", {
			AnchorPoint = Vector2.new(0.5, 0.5),
			Position = UDim2.fromScale(0.5, 0.5),
			Size = UDim2.fromOffset(12, 12),
			BackgroundColor3 = C.text,
			BorderSizePixel = 0,
			ZIndex = 3,
		}, track)
		corner(knob, 6)
		-- (a taller invisible hit area over the thin track)
		local hit = make("TextButton", {
			BackgroundTransparency = 1,
			Text = "",
			Position = UDim2.fromOffset(98, rowY),
			Size = UDim2.fromOffset(110, 22),
			ZIndex = 4,
		}, ctrlScroll)
		local box = make("TextBox", {
			Position = UDim2.fromOffset(212, rowY + 1),
			Size = UDim2.fromOffset(46, 20),
			BackgroundColor3 = C.button,
			TextColor3 = C.text,
			Font = MONO,
			TextSize = 12,
			ClearTextOnFocus = false,
			Text = "",
		}, ctrlScroll)
		corner(box, 4)
		label(ctrlScroll, c.unit, 262, rowY, 34, 22, { TextSize = 10 })
		controlRows[c.key] = { track = track, fill = fill, knob = knob, box = box }
		local key = c.key
		hit.InputBegan:Connect(function(input: InputObject)
			if isPress(input) then
				sliderDrag = key
				local ax, aw = track.AbsolutePosition.X, track.AbsoluteSize.X
				setControl(key, c.min + math.clamp((input.Position.X - ax) / aw, 0, 1) * (c.max - c.min), true)
			end
		end)
		box.FocusLost:Connect(function()
			local n = tonumber((box.Text:gsub("[^%d%.%-]", "")))
			if n then
				setControl(key, n, true)
			end
			showControl(key)
		end)
		y += 26
	end
	make("Frame", { BackgroundTransparency = 1, Position = UDim2.fromOffset(0, y), Size = UDim2.fromOffset(1, 8) }, ctrlScroll)
end

-- ─── the Skew-T ──────────────────────────────────────────────────────────────
local skewBox = make("Frame", {
	Position = UDim2.fromOffset(SKEW_X, SKEW_Y),
	Size = UDim2.fromOffset(SKEW_W, SKEW_H),
	BackgroundColor3 = C.plot,
	BorderSizePixel = 0,
	ClipsDescendants = true,
}, panel)
make("UIStroke", { Color = C.border }, skewBox)
local skewCanvas = newCanvas(skewBox, SKEW_W, SKEW_H, C.plot)

do
	local W, H = SKEW_W, SKEW_H
	local function curve(list: { { number } }, every: number): { { number } }
		local pts = {}
		for k, pt in list do
			if (k - 1) % every == 0 or k == #list then
				local x, y = Diagram.point(pt[2], pt[1], W, H)
				table.insert(pts, { x, y })
			end
		end
		return pts
	end
	for theta = 250, 480, 10 do
		skewCanvas.line(curve(Diagram.dryAdiabat(theta), if skewCanvas.image then 1 else 2), C.dry, 0.55, 1)
	end
	for t = -16, 36, 4 do
		skewCanvas.line(curve(Diagram.moistAdiabat(t), if skewCanvas.image then 1 else 3), C.moist, 0.55, 1)
	end
	for _, wv in { 2, 4, 8, 12, 16, 20, 28 } do
		skewCanvas.line(curve(Diagram.mixingLine(wv), 1), C.mix, 0.5, 1)
	end
	for t = -130, 50, 10 do
		local x1, y1 = Diagram.point(t, Diagram.P_BOTTOM, W, H)
		local x2, y2 = Diagram.point(t, Diagram.P_TOP, W, H)
		-- (the 0 and -20 C isotherms picked out, as the website's)
		local picked = t == 0 or t == -20
		skewCanvas.line({ { x1, y1 }, { x2, y2 } }, if picked then C.zero else C.iso, if picked then 0.2 else 0.35, if picked then 2 else 1)
		if t >= -40 and t <= 40 and t % 20 == 0 then
			local lx = Diagram.point(t, 1000, W, H)
			label(panel, tostring(t), SKEW_X + lx - 12, SKEW_Y + SKEW_H + 2, 24, 14, { TextXAlignment = Enum.TextXAlignment.Center, TextSize = 11 })
		end
	end
	for _, p in { 1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100 } do
		local y = H - Diagram.up(p, H)
		skewCanvas.line({ { 0, y }, { W, y } }, C.iso, 0.25, 1)
		label(panel, tostring(p), SKEW_X - 40, SKEW_Y + y - 7, 36, 14, { TextXAlignment = Enum.TextXAlignment.Right, TextSize = 11 })
	end
	label(panel, "hPa", SKEW_X - 40, SKEW_Y - 14, 36, 14, { TextXAlignment = Enum.TextXAlignment.Right, TextSize = 11 })
	label(panel, "°C", SKEW_X + SKEW_W + 4, SKEW_Y + SKEW_H + 2, 30, 14, { TextSize = 11 })
end

local tempPool = newPool(skewBox, C.temp, 3, 0, 5)
local dewPool = newPool(skewBox, C.dew, 3, 0, 5)
local parcelPool = newPool(skewBox, C.parcel, 1.5, 0.15, 4)
local levelMarks: { [string]: TextLabel } = {}
for _, key in { "LCL", "LFC", "EL" } do
	levelMarks[key] = label(skewBox, "— " .. key, SKEW_W - 104, 0, 58, 14, { TextColor3 = C.parcel, TextSize = 11, ZIndex = 6, Visible = false })
end
-- (2026-11-30) The website's other marks (js/sounding.js drawSounding): the mixed-layer parcel's CAPE (red) and CIN
-- (blue) shaded, the wet-bulb temperature, heights above the ground down the left, wind barbs down the right and the
-- legend. All pooled: the Skew-T is redrawn on every change.
local wetPool = newPool(skewBox, C.wet, 1.2, 0, 4)
local barbPool = newPool(skewBox, C.text, 1.5, 0.1, 6)
local kmPool = newPool(skewBox, C.temp, 1.5, 0, 6)
local kmMarks: { TextLabel } = {}
for i, km in { 1, 3, 6, 9, 12, 15 } do
	kmMarks[i] = label(skewBox, `{km} km`, 12, 0, 44, 14, { TextColor3 = C.temp, TextSize = 10, ZIndex = 6, Visible = false })
end
do
	local at = 70
	for _, item in { { "T", C.temp }, { "Td", C.dew }, { "Tw", C.wet }, { "parcel", C.parcel } } do
		label(skewBox, item[1], at, 4, 40, 14, { TextColor3 = item[2], TextSize = 11, ZIndex = 7 })
		at += math.max(14, #item[1] * 7) + 10
	end
end
type Strips = { frames: { Frame }, used: number }
local shade: Strips = { frames = {}, used = 0 }
local function stripAt(x1: number, x2: number, y: number, dy: number, colour: Color3, transparency: number)
	shade.used += 1
	local f = shade.frames[shade.used]
	if not f then
		f = make("Frame", { BorderSizePixel = 0, ZIndex = 2 }, skewBox)
		shade.frames[shade.used] = f
	end
	f.Position = UDim2.fromOffset(x1, y - dy / 2)
	f.Size = UDim2.fromOffset(x2 - x1, dy)
	f.BackgroundColor3 = colour
	f.BackgroundTransparency = transparency
	f.Visible = true
end
-- A filled polygon as strips every 2 px (even-odd), clipped to the plot.
local function fillQuad(pts: { { number } }, colour: Color3, transparency: number)
	local W, H = SKEW_W, SKEW_H
	local top, bottom = math.huge, -math.huge
	for _, q in pts do
		top, bottom = math.min(top, q[2]), math.max(bottom, q[2])
	end
	top, bottom = math.max(0, top), math.min(H, bottom)
	local y = math.floor(top / 2) * 2 + 1
	while y < bottom do
		local xs = {}
		for i = 1, #pts do
			local a, b = pts[i], pts[i % #pts + 1]
			if (a[2] <= y and b[2] > y) or (b[2] <= y and a[2] > y) then
				table.insert(xs, a[1] + (y - a[2]) / (b[2] - a[2]) * (b[1] - a[1]))
			end
		end
		table.sort(xs)
		for k = 1, #xs - 1, 2 do
			local x1, x2 = math.max(0, xs[k]), math.min(W, xs[k + 1])
			if x2 - x1 >= 0.5 then
				stripAt(x1, x2, y, 2, colour, transparency)
			end
		end
		y += 2
	end
end
-- A wind barb (from dir, kt) at (x, y), pooled, as the website draws one (js/sounding.js drawBarb): the staff points
-- the way the wind comes from, the feathers on its clockwise side; a pennant 50 kt, a barb 10, a half barb 5.
local function barbAt(x: number, y: number, dir: number, kt: number)
	local W, H = SKEW_W, SKEW_H
	local left = math.floor(kt / 5 + 0.5) * 5
	if left < 5 then
		poolSeg(barbPool, x - 3, y, x + 3, y, W, H)
		return
	end
	local d = math.rad(dir)
	local sx, sy, px, py = math.sin(d), -math.cos(d), math.cos(d), math.sin(d)
	local length = 22
	poolSeg(barbPool, x, y, x + sx * length, y + sy * length, W, H)
	local at = length
	while left >= 50 do
		local ax, ay = x + sx * at, y + sy * at
		local bx, by = x + sx * (at - 2.5) + px * 8, y + sy * (at - 2.5) + py * 8
		local cx, cy = x + sx * (at - 5), y + sy * (at - 5)
		poolSeg(barbPool, ax, ay, bx, by, W, H)
		poolSeg(barbPool, bx, by, cx, cy, W, H)
		poolSeg(barbPool, (ax + bx) / 2, (ay + by) / 2, cx, cy, W, H)
		left -= 50
		at -= 6
	end
	while left >= 10 do
		poolSeg(barbPool, x + sx * at, y + sy * at, x + sx * (at + 2) + px * 8, y + sy * (at + 2) + py * 8, W, H)
		left -= 10
		at -= 3.5
	end
	if left >= 5 then
		if at == length then
			at -= 3.5
		end
		poolSeg(barbPool, x + sx * at, y + sy * at, x + sx * (at + 1) + px * 4, y + sy * (at + 1) + py * 4, W, H)
	end
end
-- The website's wet-bulb estimate (js/sounding.js wetBulbApprox) from T and Td (C).
local function wetBulb(t: number, td: number): number
	local function es(x: number): number
		return 6.112 * math.exp(17.67 * x / (x + 243.5))
	end
	local rh = math.clamp(100 * es(td) / es(t), 0, 100)
	local tw = t * math.atan(0.151977 * math.sqrt(rh + 8.313659)) + math.atan(t + rh) - math.atan(rh - 1.676331) + 0.00391838 * rh ^ 1.5 * math.atan(0.023101 * rh) - 4.686035
	return math.min(t, math.max(td, tw))
end
local tempDots: { TextButton } = {}
local dewDots: { TextButton } = {}

-- ─── the hodograph ───────────────────────────────────────────────────────────
local hodoBox = make("Frame", {
	Position = UDim2.fromOffset(HODO_X, HODO_Y),
	Size = UDim2.fromOffset(HODO_S, HODO_S),
	BackgroundColor3 = C.plot,
	BorderSizePixel = 0,
	ClipsDescendants = true,
}, panel)
make("UIStroke", { Color = C.border }, hodoBox)
local hodoCanvas = newCanvas(hodoBox, HODO_S, HODO_S, C.plot)
local hodoLabels = make("Frame", { BackgroundTransparency = 1, Size = UDim2.fromScale(1, 1), ZIndex = 2 }, hodoBox)
local hodoPool = newPool(hodoBox, C.h03, 3, 0, 5)
local inflowPool = newPool(hodoBox, C.wet, 1, 0.4, 4) -- (the 0-1 km inflow to the right mover, as the website's)
local hodoRange = 40 -- m/s at the box's edge
local hodoDrawnRange = -1

local function hodoXY(u: number, v: number): (number, number)
	local r = (HODO_S / 2 - 8) / hodoRange
	return HODO_S / 2 + u * r, HODO_S / 2 - v * r
end
local function hodoUV(x: number, y: number): (number, number)
	local r = (HODO_S / 2 - 8) / hodoRange
	return (x - HODO_S / 2) / r, (HODO_S / 2 - y) / r
end

local function drawHodoBack()
	if hodoDrawnRange == hodoRange then
		return
	end
	hodoDrawnRange = hodoRange
	hodoCanvas.clear()
	hodoLabels:ClearAllChildren()
	local S = HODO_S
	hodoCanvas.line({ { 0, S / 2 }, { S, S / 2 } }, C.iso, 0.2, 1)
	hodoCanvas.line({ { S / 2, 0 }, { S / 2, S } }, C.iso, 0.2, 1)
	local stepKt = if hodoRange / KT > 90 then 40 else 20
	local kt = stepKt
	while kt * KT <= hodoRange * 1.42 do
		local pts = {}
		for a = 0, 360, 4 do
			local x, y = hodoXY(kt * KT * math.cos(math.rad(a)), kt * KT * math.sin(math.rad(a)))
			table.insert(pts, { x, y })
		end
		hodoCanvas.line(pts, C.iso, 0.3, 1)
		local lx, ly = hodoXY(kt * KT * 0.7071, -kt * KT * 0.7071)
		label(hodoLabels, tostring(kt), lx + 2, ly, 30, 12, { TextSize = 10, ZIndex = 3 })
		kt += stepKt
	end
	label(hodoLabels, "kt", 6, 4, 30, 12, { TextSize = 10, ZIndex = 3 })
end

local rmDot = dot(hodoBox, C.rm, 9, 7)
local lmDot = dot(hodoBox, C.lm, 9, 7)
local meanDot = dot(hodoBox, Color3.fromRGB(196, 181, 253), 7, 7) -- (the mean wind, the website's MW colour)
for _, d in { rmDot, lmDot, meanDot } do
	d.Active = false
end
local rmLabel = label(hodoBox, "RM", 0, 0, 24, 12, { TextColor3 = C.rm, TextSize = 10, ZIndex = 7 })
local lmLabel = label(hodoBox, "LM", 0, 0, 24, 12, { TextColor3 = C.lm, TextSize = 10, ZIndex = 7 })

local WIND_HEIGHTS = Controls.WIND_HEIGHTS
local hodoDots: { TextButton } = {}
for i, z in WIND_HEIGHTS do
	hodoDots[i] = dot(hodoBox, heightColor(z), 17, 8, if z == 0 then "S" else tostring(z // 1000))
end

-- ─── the readouts and status ─────────────────────────────────────────────────
-- (as the website's sounding view: the storm mode beside the hodograph; the key numbers, each with a word for what
-- it means (SPC's usual rules of thumb), hot when high; then the tables)
local function box(x: number, y: number, w: number, h: number): Frame
	local f = make("Frame", {
		Position = UDim2.fromOffset(x, y),
		Size = UDim2.fromOffset(w, h),
		BackgroundColor3 = C.plot,
		BorderSizePixel = 0,
	}, panel)
	corner(f, 10)
	make("UIStroke", { Color = C.border }, f)
	return f
end
local noteBox = box(NOTE_X, HODO_Y, NOTE_W, HODO_S)
make("UIPadding", { PaddingLeft = UDim.new(0, 10), PaddingRight = UDim.new(0, 10), PaddingTop = UDim.new(0, 8) }, noteBox)
local readout = make("TextLabel", {
	BackgroundTransparency = 1,
	Size = UDim2.fromScale(1, 1),
	Font = FONT,
	TextSize = 13,
	TextColor3 = C.text,
	TextXAlignment = Enum.TextXAlignment.Left,
	TextYAlignment = Enum.TextYAlignment.Top,
	TextWrapped = true,
	RichText = true,
	Text = "",
}, noteBox)

type Key = { frame: Frame, name: TextLabel, word: TextLabel, value: TextLabel, unit: TextLabel, stroke: UIStroke }
local keys: { Key } = {}
do
	local gap = 8
	local w = (SIDE_W - 4 * gap) / 5
	for i = 1, 5 do
		local f = box(SIDE_X + (i - 1) * (w + gap), KEYS_Y, w, KEYS_H)
		f.BackgroundColor3 = C.panel
		local k = {
			frame = f,
			stroke = f:FindFirstChildOfClass("UIStroke") :: UIStroke,
			name = label(f, "", 8, 4, w - 16, 14, { TextSize = 12 }),
			word = label(f, "", 8, 4, w - 16, 14, { TextSize = 12, Font = FONT_BOLD, TextColor3 = C.text, TextXAlignment = Enum.TextXAlignment.Right }),
			value = label(f, "", 8, 19, w - 16, 24, { TextSize = 20, Font = FONT_BOLD, TextColor3 = C.text }),
			unit = label(f, "", 8, 43, w - 16, 14, { TextSize = 11, TextTruncate = Enum.TextTruncate.AtEnd }),
		}
		table.insert(keys, k)
	end
end

-- The tables: a column of names (dim, left) and columns of values (right), one line each, mono.
local LINE = 14
local function column(parent: Instance, x: number, w: number, align: Enum.TextXAlignment, colour: Color3): TextLabel
	return make("TextLabel", {
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(x, 0),
		Size = UDim2.new(0, w, 1, 0),
		Font = MONO,
		TextSize = 11,
		LineHeight = 1,
		TextColor3 = colour,
		TextXAlignment = align,
		TextYAlignment = Enum.TextYAlignment.Top,
		RichText = true,
		Text = "",
	}, parent)
end
local function section(x: number, y: number, w: number, h: number): Frame
	local f = box(x, y, w, h)
	f.BackgroundColor3 = Color3.fromRGB(10, 15, 23)
	make("UIPadding", { PaddingLeft = UDim.new(0, 10), PaddingRight = UDim.new(0, 10), PaddingTop = UDim.new(0, 6) }, f)
	return f
end
-- the parcels, across the column
local PARCEL_H = 6 + 4 * LINE + 6
local parcelBox = section(SIDE_X, TABLES_Y, SIDE_W, PARCEL_H)
local PARCEL_COLS = { "Parcel", "CAPE", "CIN", "LCL m", "LI", "LFC m", "EL m" }
local parcelCols: { TextLabel } = {}
do
	local inner = SIDE_W - 20
	local first = 118
	local each = (inner - first) / 6
	parcelCols[1] = column(parcelBox, 0, first, Enum.TextXAlignment.Left, C.dim)
	for i = 2, 7 do
		parcelCols[i] = column(parcelBox, first + (i - 2) * each, each, Enum.TextXAlignment.Right, C.text)
	end
end
-- three lists below it: wind, thermodynamics, composites
local LISTS_Y = TABLES_Y + PARCEL_H + 8
local LISTS_H = PANEL_H - 12 - LISTS_Y
local listW = (SIDE_W - 16) / 3
type List = { names: TextLabel, values: TextLabel }
local lists: { List } = {}
for i = 1, 3 do
	local f = section(SIDE_X + (i - 1) * (listW + 8), LISTS_Y, listW, LISTS_H)
	lists[i] = {
		names = column(f, 0, listW - 20, Enum.TextXAlignment.Left, C.dim),
		values = column(f, 0, listW - 20, Enum.TextXAlignment.Right, C.text),
	}
end

local statusLabel = label(panel, "", SKEW_X, SKEW_Y + SKEW_H + 22, SKEW_W, PANEL_H - (SKEW_Y + SKEW_H + 22) - 10, {
	TextWrapped = true,
	TextYAlignment = Enum.TextYAlignment.Top,
	TextColor3 = C.text,
	TextSize = 12,
	RichText = true,
})
local sourceNote = ""
local spawnNote = ""
local serverNote = ""
local function showStatus()
	local parts = {}
	for _, s in { sourceNote, spawnNote, serverNote } do
		if s ~= "" then
			table.insert(parts, s)
		end
	end
	statusLabel.Text = table.concat(parts, "\n")
end

-- ─── the import dialog ───────────────────────────────────────────────────────
-- A share code from the website ("Send to the game" in the sounding view's Export menu), or pasted text.
local importRemote = ReplicatedStorage:WaitForChild("SoundingLabImport", 10) :: RemoteFunction?
local pasteDialog = make("Frame", {
	AnchorPoint = Vector2.new(0.5, 0.5),
	Position = UDim2.fromScale(0.5, 0.5),
	Size = UDim2.fromOffset(640, 520),
	BackgroundColor3 = C.panel,
	Visible = false,
	ZIndex = 20,
	Active = true,
}, panel)
corner(pasteDialog, 14)
make("UIStroke", { Color = C.line }, pasteDialog)
local function z<T>(g: T, n: number?): T
	(g :: any).ZIndex = n or 21
	return g
end
z(heading(pasteDialog, "IMPORT A SOUNDING", 16, 12, 400, 22, 13)).TextColor3 = C.text
z(heading(pasteDialog, "SHARE CODE", 16, 44, 300, 16))
z(label(pasteDialog, 'From the website: open a sounding, Export, then "Send to the game". Codes last 30 minutes.', 16, 60, 608, 20, { TextColor3 = C.dim, TextSize = 13 }))
local codeBox = make("TextBox", {
	Position = UDim2.fromOffset(16, 86),
	Size = UDim2.fromOffset(200, 40),
	BackgroundColor3 = C.plot,
	TextColor3 = C.text,
	FontFace = FACE_MONO_BOLD,
	TextSize = 20,
	ClearTextOnFocus = false,
	PlaceholderText = "K7QX4M",
	PlaceholderColor3 = Color3.fromRGB(70, 82, 104),
	Text = "",
	ZIndex = 21,
}, pasteDialog)
corner(codeBox, 10)
make("UIStroke", { Color = C.line, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, codeBox)
local codeLoad = z(button(pasteDialog, "Load code", 226, 86, 120, 40, true), 22)
z(heading(pasteDialog, "OR PASTE A SOUNDING", 16, 142, 300, 16))
z(label(pasteDialog, "University of Wyoming \"Text: List\", SPC/SHARPpy (%RAW% ... %END%), CSV (pres, hght, temp, dwpt, wdir, wspd kt) or the website's High Risk JSON file.", 16, 158, 608, 34, { TextWrapped = true, TextColor3 = C.dim, TextSize = 13 }))
local pasteBox = make("TextBox", {
	Position = UDim2.fromOffset(16, 198),
	Size = UDim2.fromOffset(608, 236),
	BackgroundColor3 = C.plot,
	TextColor3 = C.text,
	Font = MONO,
	TextSize = 11,
	MultiLine = true,
	ClearTextOnFocus = false,
	ClipsDescendants = true,
	TextXAlignment = Enum.TextXAlignment.Left,
	TextYAlignment = Enum.TextYAlignment.Top,
	PlaceholderText = "Paste here...",
	Text = "",
	ZIndex = 21,
}, pasteDialog)
corner(pasteBox, 10)
make("UIStroke", { Color = C.line, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, pasteBox)
make("UIPadding", { PaddingLeft = UDim.new(0, 8), PaddingTop = UDim.new(0, 6) }, pasteBox)
local pasteMsg = z(label(pasteDialog, "", 16, 444, 400, 64, { TextWrapped = true, TextColor3 = C.rm, TextSize = 13, TextYAlignment = Enum.TextYAlignment.Top }))
local pasteLoad = z(button(pasteDialog, "Load text", 424, 466, 100, 38), 22)
local pasteCancel = z(button(pasteDialog, "Cancel", 532, 466, 92, 38), 22)

-- ─── analysis and drawing ────────────────────────────────────────────────────
local function copyRows(src: { { number } }): { { number } }
	local out = table.create(#src)
	for i, r in src do
		out[i] = { r[1], r[2], r[3], r[4], r[5] }
	end
	return out
end

local function fmt(x: number?, pattern: string?): string
	if x == nil or x ~= x then
		return "  —"
	end
	return string.format(pattern or "%.0f", x)
end

type Drag = { kind: string, index: number, base: { { number } }, profile: any }
local drag: Drag? = nil

local function ensureDots()
	for i = #tempDots + 1, #rows do
		local td = dot(skewBox, C.temp, 9, 7)
		local dd = dot(skewBox, C.dew, 9, 7)
		tempDots[i], dewDots[i] = td, dd
		local index = i
		local function begin(kind: string)
			return function(input: InputObject)
				if isPress(input) then
					drag = { kind = kind, index = index, base = copyRows(rows), profile = result and result.profile }
				end
			end
		end
		td.InputBegan:Connect(begin("T"))
		dd.InputBegan:Connect(begin("Td"))
	end
	for i = 1, #tempDots do
		tempDots[i].Visible = i <= #rows
		dewDots[i].Visible = i <= #rows
		-- (the surface dots are the surface controls: larger)
		local s = if i == 1 then 13 else 9
		tempDots[i].Size = UDim2.fromOffset(s, s)
		dewDots[i].Size = UDim2.fromOffset(s, s)
	end
end

for i, _ in WIND_HEIGHTS do
	hodoDots[i].InputBegan:Connect(function(input: InputObject)
		if isPress(input) then
			drag = { kind = "wind", index = i, base = copyRows(rows), profile = nil }
		end
	end)
end

local function fitHodo()
	-- the range from the wind up to 12 km, in steps of 20 kt so it doesn't jitter while a slider moves
	local maxS = 20 * KT
	if result then
		for _, l in result.profile.levels do
			if l.z <= 12500 then
				maxS = math.max(maxS, math.sqrt(l.u * l.u + l.v * l.v))
			end
		end
	end
	local kt = math.max(40, math.ceil(maxS / KT * 1.12 / 20) * 20)
	hodoRange = kt * KT
	drawHodoBack()
end

local function drawSkew()
	local W, H = SKEW_W, SKEW_H
	poolBegin(tempPool)
	poolBegin(dewPool)
	for i, r in rows do
		local x, y = Diagram.point(r[2], r[1], W, H)
		local dx, dy = Diagram.point(r[3], r[1], W, H)
		if i > 1 then
			local q = rows[i - 1]
			local px, py = Diagram.point(q[2], q[1], W, H)
			local pdx, pdy = Diagram.point(q[3], q[1], W, H)
			poolSeg(tempPool, px, py, x, y, W, H)
			poolSeg(dewPool, pdx, pdy, dx, dy, W, H)
		end
		tempDots[i].Position = UDim2.fromOffset(x, y)
		dewDots[i].Position = UDim2.fromOffset(dx, dy)
	end
	poolEnd(tempPool)
	poolEnd(dewPool)
	poolBegin(parcelPool)
	if result then
		local path = result.ml.path
		for i = 2, #path, 2 do -- (dashed)
			local ax, ay = Diagram.point(path[i - 1][2], path[i - 1][1], W, H)
			local bx, by = Diagram.point(path[i][2], path[i][1], W, H)
			poolSeg(parcelPool, ax, ay, bx, by, W, H)
		end
		local function mark(key: string, z: number?)
			local m = levelMarks[key]
			if not z then
				m.Visible = false
				return
			end
			local p = Analysis.at(result.profile, z)
			m.Position = UDim2.fromOffset(W - 104, H - Diagram.up(p, H) - 7) -- (left of the barbs)
			m.Visible = true
		end
		mark("LCL", result.ml.lcl)
		mark("LFC", result.ml.lfc)
		mark("EL", result.ml.el)
	end
	poolEnd(parcelPool)
	-- the website's other marks: wet bulb, CAPE and CIN, heights, barbs
	poolBegin(wetPool)
	for i = 2, #rows do
		local a, b = rows[i - 1], rows[i]
		local ax, ay = Diagram.point(wetBulb(a[2], a[3]), a[1], W, H)
		local bx, by = Diagram.point(wetBulb(b[2], b[3]), b[1], W, H)
		poolSeg(wetPool, ax, ay, bx, by, W, H)
	end
	poolEnd(wetPool)
	shade.used = 0
	poolBegin(kmPool)
	for _, m in kmMarks do
		m.Visible = false
	end
	if result then
		local ml, prof = result.ml, result.profile
		local path = ml.path
		if ml.lfc then
			for k = 2, #path do
				local z1, z2 = (k - 2) * 200, (k - 1) * 200
				local _, e1 = Analysis.at(prof, z1)
				local _, e2 = Analysis.at(prof, z2)
				local t1, t2 = e1 - Analysis.K0, e2 - Analysis.K0
				local q1, q2 = path[k - 1], path[k]
				local positive = (q1[2] - t1 + q2[2] - t2) > 0
				local mid = (z1 + z2) / 2
				local shown = if positive then mid >= ml.lfc - 100 and (not ml.el or mid <= ml.el + 100) else mid < ml.lfc
				if shown then
					local ax, ay = Diagram.point(t1, q1[1], W, H)
					local bx, by = Diagram.point(q1[2], q1[1], W, H)
					local cx, cy = Diagram.point(q2[2], q2[1], W, H)
					local dx, dy = Diagram.point(t2, q2[1], W, H)
					fillQuad({ { ax, ay }, { bx, by }, { cx, cy }, { dx, dy } }, if positive then C.cape else C.cin, if positive then 0.74 else 0.8)
				end
			end
		end
		for i, km in { 1, 3, 6, 9, 12, 15 } do
			local p = Analysis.at(prof, km * 1000)
			if km * 1000 <= prof.levels[#prof.levels].z and p >= Diagram.P_TOP then
				local y = H - Diagram.up(p, H)
				poolSeg(kmPool, 0, y, 9, y, W, H)
				kmMarks[i].Position = UDim2.fromOffset(12, y - 7)
				kmMarks[i].Visible = true
			end
		end
	end
	for i = shade.used + 1, #shade.frames do
		shade.frames[i].Visible = false
	end
	poolEnd(kmPool)
	poolBegin(barbPool)
	-- (never closer than a barb's length, as the website's)
	local lastY = math.huge
	for i, r in rows do
		local p = r[1]
		local every = math.abs(p / 50 - math.round(p / 50)) < 1e-3 and p >= 150 and rows[1][1] - p >= 20
		local by = H - Diagram.up(p, H)
		if (i == 1 or every) and lastY - by >= 24 then
			local dir, kt = Analysis.toDirSpeed(r[4], r[5])
			barbAt(W - 18, by, dir, kt)
			lastY = by
		end
	end
	poolEnd(barbPool)
end

local function drawHodo()
	local S = HODO_S
	local prof = result.profile
	poolBegin(hodoPool)
	local prevX, prevY
	local z = 0
	while z <= 12000 do
		local _, _, _, _, u, v = Analysis.at(prof, z)
		local x, y = hodoXY(u, v)
		if prevX then
			poolSeg(hodoPool, prevX, prevY, x, y, S, S, heightColor(z))
		end
		prevX, prevY = x, y
		z += 250
	end
	poolEnd(hodoPool)
	for i, hz in WIND_HEIGHTS do
		local _, _, _, _, u, v = Analysis.at(prof, hz)
		local x, y = hodoXY(u, v)
		hodoDots[i].Position = UDim2.fromOffset(x, y)
	end
	local function place(d: GuiObject, l: GuiObject?, uv: { number })
		local x, y = hodoXY(uv[1], uv[2])
		d.Position = UDim2.fromOffset(x, y)
		if l then
			l.Position = UDim2.fromOffset(x + 7, y - 6)
		end
	end
	poolBegin(inflowPool)
	do
		local _, _, _, _, u0, v0 = Analysis.at(prof, 0)
		local _, _, _, _, u1, v1 = Analysis.at(prof, 1000)
		local ax, ay = hodoXY(u0, v0)
		local bx, by = hodoXY(result.rm[1], result.rm[2])
		local cx, cy = hodoXY(u1, v1)
		poolSeg(inflowPool, ax, ay, bx, by, S, S)
		poolSeg(inflowPool, bx, by, cx, cy, S, S)
	end
	poolEnd(inflowPool)
	place(rmDot, rmLabel, result.rm)
	place(lmDot, lmLabel, result.lm)
	place(meanDot, nil, result.mean)
end

-- A table cell padded to 6 characters (string.format's %6s counts bytes, and "—" is 3).
local function cell(text: string): string
	return string.rep(" ", math.max(0, 6 - (utf8.len(text) or #text))) .. text
end

local function windText(uv: { number }): string
	local d, kt = Analysis.toDirSpeed(uv[1], uv[2])
	return string.format("%03.0f°/%.0f kt", d, kt)
end

-- (as the website writes them: js/pages/soundingPanel.js - CIN held at -500, heights "none" without CAPE)
local function num(x: number?, digits: number?): string
	if x == nil or x ~= x or x == math.huge or x == -math.huge then
		return "—"
	end
	return string.format("%." .. tostring(digits or 0) .. "f", x)
end
local function cinText(x: number): string
	if x <= -499.5 then
		return "≤ −500"
	elseif x > -0.5 then
		return "0"
	end
	return "−" .. string.format("%.0f", math.abs(x))
end
local function heightText(x: number?, cape: number): string
	if not (cape > 0) then
		return "none"
	end
	return num(x)
end
local function fromText(uv: { number }): string
	local d, kt = Analysis.toDirSpeed(uv[1], uv[2])
	return string.format("%03d/%d kt", math.floor(d + 0.5) % 360, math.floor(kt + 0.5))
end

local KEY_WORDS = { "low", "some", "high", "extreme" }
local HOT = Color3.fromRGB(42, 22, 16)
local HOT_EDGE = Color3.fromRGB(228, 87, 46)
local function setKey(k: Key, name: string, value: string, unit: string, word: string, rank: number)
	k.name.Text = name
	k.word.Text = word
	k.value.Text = value
	k.unit.Text = unit
	local hot = rank >= 2
	k.frame.BackgroundColor3 = if hot then HOT else C.panel
	k.stroke.Color = if hot then HOT_EDGE else C.border
	k.word.TextColor3 = if hot then Color3.fromRGB(255, 179, 138) else C.text
	k.unit.TextColor3 = if hot then Color3.fromRGB(245, 201, 181) else C.dim
end
local function rankOf(x: number, steps: { number }): number
	local r = 0
	for i, s in steps do
		if x >= s then
			r = i - 1
		end
	end
	return r
end

local function updateReadout()
	local r = result
	-- the hazard type, in the header
	local hz = r.hazard or "NONE"
	local colour = HAZARD_COLOURS[hz] or HAZARD_COLOURS.NONE
	hazardTag.Text = hz
	hazardTag.TextColor3 = colour
	hazardStroke.Color = colour
	hazardTag.Size = UDim2.fromOffset(if #hz > 4 then 96 else 60, 26)
	hazardWords.Position = UDim2.fromOffset(196 + hazardTag.Size.X.Offset + 10, 12)
	hazardWords.Text = HAZARD_WORDS[hz] or ""
	-- beside the hodograph: the storm mode, the tornado hint and the storm lab's own updraft
	local share = Sounding.UPDRAFT_SHARE or 0.5
	readout.Text = table.concat({
		'<font color="#93a2b7"><b>STORM MODE</b></font> <font color="#93a2b7">(rules of thumb)</font>',
		"<b>" .. r.mode .. "</b>",
		r.modeNote,
		"",
		'<font color="#93a2b7"><b>TORNADO</b></font>',
		r.efNote,
		"",
		'<font color="#93a2b7"><b>STORM LAB\'S UPDRAFT</b></font>',
		string.format(
			"Peak %.0f m/s · top %.1f km · base %.0f m",
			(r.mlAscent.peak or 0) * share,
			(r.mlAscent.top or 0) / 1000,
			r.mlAscent.lcl or 0
		),
	}, "\n")
	-- the key numbers (the website's: MLCAPE, MLCIN, 0-6 km shear, 0-1 km SRH, STP)
	local shear06kt = r.shear06 / KT
	local capeRank = rankOf(r.ml.cape, { 0, 1000, 2500, 4000 })
	setKey(keys[1], "Fuel", num(r.ml.cape), "MLCAPE J/kg", KEY_WORDS[capeRank + 1], capeRank)
	local cin = r.ml.cin
	setKey(keys[2], "Cap", cinText(cin), "MLCIN J/kg", if cin > -25 then "weak" elseif cin > -100 then "moderate" else "strong", 0)
	local shearRank = rankOf(shear06kt, { 0, 30, 40, 60 })
	setKey(keys[3], "Shear", num(shear06kt), "0-6 km kt", KEY_WORDS[shearRank + 1], shearRank)
	local srhRank = rankOf(r.srh01, { 0, 100, 200, 400 })
	setKey(keys[4], "Spin", num(r.srh01), "0-1 km SRH", KEY_WORDS[srhRank + 1], srhRank)
	local stpRank = rankOf(r.stp, { 0, 1, 3, 6 })
	setKey(keys[5], "Tornado", num(r.stp, 1), "STP", KEY_WORDS[stpRank + 1], stpRank)
	-- the parcels (heights above the ground, m; LI at 500 hPa)
	local cols = { {}, {}, {}, {}, {}, {}, {} }
	for i, h in PARCEL_COLS do
		table.insert(cols[i], "<b>" .. h .. "</b>")
	end
	for _, pr in { { "Surface", r.sb }, { "Mixed layer", r.ml }, { "Most unstable", r.mu } } do
		local l = pr[2]
		local row = { pr[1], num(l.cape), cinText(l.cin), num(l.lcl), num(l.li, 1), heightText(l.lfc, l.cape), heightText(l.el, l.cape) }
		for i, v in row do
			table.insert(cols[i], v)
		end
	end
	for i, c in parcelCols do
		c.Text = table.concat(cols[i], "\n")
		c.TextColor3 = if i == 1 then C.dim else C.text
	end
	-- the lists: wind, thermodynamics, composites
	local function fill(l: List, rows: { { string } })
		local names, values = {}, {}
		for _, row in rows do
			table.insert(names, row[1])
			table.insert(values, row[2])
		end
		l.names.Text = table.concat(names, "\n")
		l.values.Text = table.concat(values, "\n")
	end
	local pwIn = r.pw / 25.4
	fill(lists[1], {
		{ "<b>Layer</b>", "<b>SRH · kt</b>" },
		{ "0-1 km", string.format("%s · %s", num(r.srh01), num(r.shear01 / KT)) },
		{ "0-3 km", string.format("%s · %s", num(r.srh03), num(r.shear03 / KT)) },
		{ "0-6 km", "· " .. num(r.shear06 / KT) },
		{ "0-8 km", "· " .. num(r.shear08 / KT) },
		{ "", "" },
		{ "Right mover", fromText(r.rm) },
		{ "Left mover", fromText(r.lm) },
		{ "Mean wind", fromText(r.mean) },
		{ "Storm-rel. 4-6 km", num(r.srw46 / KT) .. " kt" },
		{ "Critical angle", num(r.criticalAngle) .. "°" },
	})
	fill(lists[2], {
		{ "Precip. water", num(pwIn, 2) .. " in" },
		{ "3CAPE", num(r.cape03) .. " J/kg" },
		{ "DCAPE", num(r.dcape) .. " J/kg" },
		{ "Lapse 0-1 km", num(r.lapse01, 1) .. " °C/km" },
		{ "Lapse 0-3 km", num(r.lapse03, 1) .. " °C/km" },
		{ "Lapse 3-6 km", num(r.lapse36, 1) .. " °C/km" },
		{ "Lapse 850-500", num(r.lapse85, 1) .. " °C/km" },
		{ "Lapse 700-500", num(r.lapse75, 1) .. " °C/km" },
		{ "Freezing level", num(r.freezing) .. " m" },
		{ "Wet-bulb zero", num(r.wetBulbZero) .. " m" },
		{ "RH low / mid", num(r.rhLow) .. " / " .. num(r.rhMid) .. " %" },
		{ "MU mixing ratio", num(r.muMixing, 1) .. " g/kg" },
		{ "Convective T", num(r.convectiveT * 9 / 5 + 32) .. " °F" },
	})
	local vtpTerms = string.format("%.2f × %.2f", math.clamp(r.cape03 / 50, 0, 2), math.max(0, r.lapse03) / 6.5)
	fill(lists[3], {
		{ "Supercell (SCP)", num(r.scp, 1) },
		{ "Tornado (STP)", num(r.stp, 1) },
		{ "Violent (VTP)", num(r.vtp, 1) },
		{ "VTP = STP ×", vtpTerms },
		{ "Hail (SHIP)", num(r.ship, 1) },
		{ "Wind damage", num(r.windDamage, 1) },
	})
end

local function updateSpawnNote()
	if not result then
		spawnNote = ""
	elseif efChoice == "Auto" then
		if result.ef then
			spawnNote = string.format("Spawn will plan an EF%d (from STP %.1f).", result.ef, result.stp)
		else
			spawnNote = '<font color="#ffc857">This environment wouldn\'t usually make a tornado. The storm lab only builds tornadic supercells, so Spawn will plan a weak one (EF0).</font>'
		end
	else
		local want = if efChoice == "Random" then (randomEF or 0) else (tonumber(efChoice:sub(3)) or 0)
		local name = "EF" .. want
		if result.ef == want then
			spawnNote = string.format("Spawn will plan an %s; the sounding reads as one (STP %.1f).", name, result.stp)
		else
			spawnNote = string.format(
				'<font color="#ffc857">Spawn will plan an %s, but the sounding now reads as %s (STP %.1f). Set the EF again for a sounding made for it.</font>',
				name,
				if result.ef then "an EF" .. result.ef else "no tornado",
				result.stp
			)
		end
	end
	showStatus()
end

local function refresh()
	if rebuild then
		rebuild = false
		rows = Analysis.sanitize(Controls.rows(values))
		source = "controls"
	end
	ensureDots()
	result = Analysis.analyze(rows)
	if not drag then
		fitHodo()
	end
	drawSkew()
	drawHodo()
	updateReadout()
	sourceNote = if source == "pasted"
		then "<b>Imported sounding.</b> The sliders show the closest the controls come to it; moving one rebuilds the profile from them."
		elseif source == "storm" or source == "made" then stormNote
		elseif source == "edited" then "<b>Hand-edited levels.</b> Moving a control rebuilds the profile from the controls."
		else ""
	updateSpawnNote()
end

-- ─── the controls ────────────────────────────────────────────────────────────
setControl = function(key: string, x: number, fromUser: boolean)
	values[key] = Controls.clamp(key, x)
	if key == "t0" and values.td0 > values.t0 then
		values.td0 = values.t0
		showControl("td0")
	elseif key == "td0" and values.td0 > values.t0 then
		values.td0 = values.t0
	end
	showControl(key)
	if fromUser then
		rebuild = true
		dirty = true
		touched = true
	end
end

local function showAllControls()
	for _, c in Controls.list do
		showControl(c.key)
	end
end

-- ─── dragging (sliders, Skew-T dots, hodograph dots) ─────────────────────────
local function applyDrag(pos: Vector2)
	if sliderDrag then
		local r, c = controlRows[sliderDrag], Controls.get(sliderDrag)
		local ax, aw = r.track.AbsolutePosition.X, r.track.AbsoluteSize.X
		setControl(sliderDrag, c.min + math.clamp((pos.X - ax) / aw, 0, 1) * (c.max - c.min), true)
		return
	end
	local d = drag
	if not d then
		return
	end
	local scale = uiScale.Scale
	if d.kind == "wind" then
		-- a wind control: its direction and speed from where the dot is
		local box = hodoBox.AbsolutePosition
		local u, v = hodoUV((pos.X - box.X) / scale, (pos.Y - box.Y) / scale)
		local dir, kt = Analysis.toDirSpeed(u, v)
		local z = WIND_HEIGHTS[d.index]
		setControl("dir" .. z, dir, true)
		setControl("kt" .. z, kt, true)
		return
	end
	local box = skewBox.AbsolutePosition
	local x = (pos.X - box.X) / scale
	local col = if d.kind == "T" then 2 else 3
	local p0 = d.base[d.index][1]
	local target = Diagram.temperature(x, p0, SKEW_W, SKEW_H)
	if d.index == 1 and not given() then
		-- the surface dots are the surface controls
		setControl(if col == 2 then "t0" else "td0", target, true)
		return
	end
	-- any other level: a hand edit, neighbours following (Shift: that level alone)
	local single = UserInputService:IsKeyDown(Enum.KeyCode.LeftShift) or UserInputService:IsKeyDown(Enum.KeyCode.RightShift)
	local base = d.base
	local new = copyRows(base)
	local delta = target - base[d.index][col]
	for j, r in new do
		local wgt = if j == d.index then 1 elseif single then 0 else math.exp(-(math.log(r[1] / p0) / 0.07) ^ 2)
		if wgt > 0.01 then
			r[col] = base[j][col] + delta * wgt
			r[3] = math.min(r[3], r[2])
		end
	end
	rows = Analysis.sanitize(new)
	touched = true
	if not given() then
		source = "edited"
	end
	dirty = true
end

UserInputService.InputChanged:Connect(function(input: InputObject)
	if (drag or sliderDrag) and (input.UserInputType == Enum.UserInputType.MouseMovement or input.UserInputType == Enum.UserInputType.Touch) then
		applyDrag(Vector2.new(input.Position.X, input.Position.Y))
	end
end)
UserInputService.InputEnded:Connect(function(input: InputObject)
	if isPress(input) and (drag or sliderDrag) then
		drag = nil
		sliderDrag = nil
		dirty = true
	end
end)

-- redraw at most ~20 times a second
local since = 0
RunService.RenderStepped:Connect(function(dt: number)
	since += dt
	if dirty and since > 0.05 then
		since = 0
		dirty = false
		local ok, err = pcall(refresh)
		if not ok then
			warn("[SoundingLab] " .. tostring(err))
		end
	end
end)

-- ─── buttons ─────────────────────────────────────────────────────────────────
resetButton.MouseButton1Click:Connect(function()
	values = table.clone(Controls.DEFAULT)
	showAllControls()
	rebuild, dirty = true, true
	touched = true
	serverNote = ""
end)

-- (2026-12-05, the owner: "when ... setting to an EF level for a storm, make sure the sounding reflects that change")
-- Setting a rating puts a sounding made for it on screen (Planner.soundingFor: as a planned storm of that rating
-- draws its own - its STP in the rating's band), so what is shown is what the storm will be planned in. "Random"
-- draws the rating as the storm lab does (Lifecycle.randomEF) and makes the sounding for it; Spawn plans that one.
-- "Auto" leaves the sounding on screen as it is.
local labRandom = Random.new()
local function draw(): number
	return labRandom:NextNumber()
end
efButton.MouseButton1Click:Connect(function()
	local i = table.find(EF_CHOICES, efChoice) or 1
	efChoice = EF_CHOICES[i % #EF_CHOICES + 1]
	randomEF = nil
	local ef = tonumber(efChoice:sub(3))
	if efChoice == "Random" then
		ef = Lifecycle.randomEF(draw)
		randomEF = ef
	end
	efButton.Text = if randomEF then string.format("EF: Rnd %d", randomEF) else "EF: " .. efChoice
	if ef then
		local made = Planner.soundingFor(draw, ef)
		rows = Analysis.sanitize(made)
		source = "made"
		rebuild = false
		values = Controls.fit(rows)
		showAllControls()
		stormNote = string.format(
			"<b>A sounding made for an EF%d</b>%s: its STP is in the EF%d band, as a planned storm's would be. The sliders show the closest the controls come to it; moving one rebuilds the profile from them.",
			ef,
			if randomEF then " (the rating drawn at random)" else "",
			ef
		)
		touched = true
		awaitingOwn = false
		dirty = true
	else
		updateSpawnNote()
	end
end)

spawnButton.MouseButton1Click:Connect(function()
	if not result then
		return
	end
	local ef
	if efChoice == "Random" then
		ef = randomEF or -1
	elseif efChoice == "Auto" then
		ef = result.ef or 0
	else
		ef = tonumber(efChoice:sub(3)) or 0
	end
	serverNote = "Sending the sounding to the storm lab..."
	showStatus()
	awaitingOwn = true
	touched = false
	spawnRemote:FireServer(rows, ef)
end)

randomButton.MouseButton1Click:Connect(function()
	serverNote = "Asking the storm lab to go back to its own random soundings..."
	showStatus()
	awaitingOwn = false
	touched = false
	spawnRemote:FireServer(nil, -1)
end)

statusRemote.OnClientEvent:Connect(function(text: string)
	serverNote = text
	showStatus()
end)

pasteButton.MouseButton1Click:Connect(function()
	pasteMsg.Text = ""
	pasteDialog.Visible = true
end)
pasteCancel.MouseButton1Click:Connect(function()
	pasteDialog.Visible = false
end)
-- Text (pasted, or a share code's file) into the lab: true when it loaded.
local function loadText(text: string, from: string?): boolean
	local parsed, msg = Parse.text(text)
	if not parsed then
		pasteMsg.Text = msg
		return false
	end
	pasteDialog.Visible = false
	rows = Analysis.sanitize(parsed)
	source = "pasted"
	rebuild = false
	-- (2026-11-30) the sliders where this sounding is: their closest fit (Controls.fit)
	values = Controls.fit(rows)
	showAllControls()
	touched = true
	serverNote = if from then from .. " " .. msg else msg
	dirty = true
	return true
end
pasteLoad.MouseButton1Click:Connect(function()
	loadText(pasteBox.Text)
end)
local loadingCode = false
local function loadCode()
	if loadingCode then
		return
	end
	local code = codeBox.Text:upper():gsub("[%s%-]", "")
	if #code ~= 6 then
		pasteMsg.Text = "A code is 6 letters and numbers, like K7QX4M."
		return
	end
	if not importRemote then
		pasteMsg.Text = "This place can't fetch codes (no SoundingLabImport on the server)."
		return
	end
	loadingCode = true
	codeLoad.Text = "Loading..."
	pasteMsg.TextColor3 = C.dim
	pasteMsg.Text = "Asking the weather server for " .. code .. "..."
	local ok, text, why = pcall(function()
		return (importRemote :: RemoteFunction):InvokeServer(code)
	end)
	loadingCode = false
	codeLoad.Text = "Load code"
	pasteMsg.TextColor3 = C.rm
	if not ok then
		pasteMsg.Text = "Import failed: " .. tostring(text)
	elseif type(text) ~= "string" then
		pasteMsg.Text = if type(why) == "string" then why else "No sounding came back."
	else
		loadText(text, "Code " .. code .. ":")
	end
end
codeLoad.MouseButton1Click:Connect(loadCode)
codeBox.FocusLost:Connect(function(enter: boolean)
	codeBox.Text = codeBox.Text:upper()
	if enter then
		loadCode()
	end
end)

local labIcon = topToggle("Sounding Lab", 1, function(on: boolean)
	panel.Visible = on
	-- (2026-12-05: the panel is as wide as the website's sounding view; Roblox's player list, always on top, would
	-- sit over its Spawn and close buttons - hidden while the lab is open)
	pcall(function()
		game:GetService("StarterGui"):SetCoreGuiEnabled(Enum.CoreGuiType.PlayerList, not on)
	end)
end)
local function setOpen(open: boolean)
	labIcon(open)
end
-- (2026-11-30) Spawning closes the panel: the storm, the tornado's speeds, the wind readout and the damage survey
-- (the storm lab's own panels) are what to watch then, and the panel covered them. K or the button opens it again.
spawnButton.MouseButton1Click:Connect(function()
	if result then
		setOpen(false)
	end
end)
-- (2026-11-30) In the Lab a storm comes only when spawned (the storm lab's WaitForSpawn): "Use random" spawns one
-- in a random sounding, so it says so and closes the panel too.
if Places and Places.here() == "lab" then
	randomButton.Text = "Random storm"
	randomButton.MouseButton1Click:Connect(function()
		setOpen(false)
	end)
end
-- (2026-12-01, the owner: back to the hub from the Roblox menu, not a button) In the Lab the menu's Reset button
-- goes back to the hub (the Lab has no character for it to reset). SetCore can fail until the core scripts are up.
if inLab then
	local back = Instance.new("BindableEvent")
	back.Event:Connect(function()
		local why = Places.go(Places.HUB)
		if why then
			serverNote = why
			showStatus()
			setOpen(true)
		end
	end)
	task.spawn(function()
		local StarterGui = game:GetService("StarterGui")
		for _ = 1, 40 do
			if pcall(StarterGui.SetCore, StarterGui, "ResetButtonCallback", back) then
				return
			end
			task.wait(0.5)
		end
		warn("[SoundingLab] couldn't set the Roblox menu's Reset button to go back to the hub")
	end)
end
closeButton.MouseButton1Click:Connect(function()
	setOpen(false)
end)
UserInputService.InputBegan:Connect(function(input: InputObject, processed: boolean)
	if not processed and input.KeyCode == Enum.KeyCode.K then
		setOpen(not panel.Visible)
	end
end)

-- ─── settings ────────────────────────────────────────────────────────────────
-- (2026-11-30, the owner) Beside the Sounding Lab button: the time of day (the sun for the whole server: the storm
-- lab's TimeOfDay, sent through SoundingLabSetting; "Storm's sun" leaves it to the storm), and two views for this
-- player only, both off at first: the damage path on the ground (the storm lab's PaintPath; the path is the
-- server's, and a button wipes it for everyone: ClearPath) and the windfield maps round the tornado (WindPanels).
do
	local settingRemote = ReplicatedStorage:WaitForChild("SoundingLabSetting", 10) :: RemoteEvent?
	local lab = workspace:FindFirstChild("TornadoWindfield")
	local StarterGui = game:GetService("StarterGui")
	local Lighting = game:GetService("Lighting")
	local box = make("Frame", {
		Position = UDim2.fromOffset(12, 8),
		Size = UDim2.fromOffset(330, 256),
		BackgroundColor3 = C.panel,
		BackgroundTransparency = 0.04,
		Active = true,
		Visible = false,
	}, gui)
	corner(box, 12)
	make("UIStroke", { Color = C.border, Thickness = 1 }, box)
	heading(box, "SETTINGS", 14, 8, 200, 22, 13).TextColor3 = C.text
	local setSettings = topToggle("Settings", 2, function(on: boolean)
		box.Visible = on
	end)
	-- (2026-12-01, the owner) Clear lab: the storm running ends, its damage path goes and the towns are rebuilt
	-- (the server's: for everyone); the lab stays clear until the next Spawn
	topAction("Clear lab", 3, function()
		if settingRemote then
			(settingRemote :: RemoteEvent):FireServer("ClearStorm")
		end
	end)

	-- time of day
	-- (2026-12-01, the owner: "the slider on the current time, the labels lined up") The knob always stands at the
	-- time it is (Lighting.ClockTime) - dimmed while the storm sets the sun - and each hour's label is centred on its
	-- own place along the track (the ends' aligned to the ends).
	local TRACK_X, TRACK_W = 14, 302
	label(box, "Time of day", 14, 38, 120, 18, { TextColor3 = C.text, TextSize = 13 })
	local clock = label(box, "", 136, 38, 80, 18, { TextColor3 = C.accent, TextSize = 13, Font = FONT_BOLD })
	local own = button(box, "Storm's sun", 220, 34, 96, 26)
	own.TextSize = 12
	local track = make("Frame", {
		Position = UDim2.fromOffset(TRACK_X, 72),
		Size = UDim2.fromOffset(TRACK_W, 6),
		BackgroundColor3 = C.line,
		BorderSizePixel = 0,
	}, box)
	corner(track, 3)
	local knob = make("Frame", {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0, 0.5),
		Size = UDim2.fromOffset(14, 14),
		BackgroundColor3 = C.accent,
		BorderSizePixel = 0,
	}, track)
	corner(knob, 7)
	for _, mark in { { 0, "12 am" }, { 6, "6 am" }, { 12, "noon" }, { 18, "6 pm" }, { 24, "12 am" } } do
		local f = mark[1] / 24
		local notch = make("Frame", {
			AnchorPoint = Vector2.new(0.5, 0),
			Position = UDim2.fromOffset(TRACK_X + f * TRACK_W, 80),
			Size = UDim2.fromOffset(1, 4),
			BackgroundColor3 = C.dim,
			BorderSizePixel = 0,
		}, box)
		notch.BackgroundTransparency = 0.3
		make("TextLabel", {
			AnchorPoint = Vector2.new(f, 0),
			Position = UDim2.fromOffset(TRACK_X + f * TRACK_W, 86),
			Size = UDim2.fromOffset(60, 14),
			BackgroundTransparency = 1,
			Font = FONT,
			TextSize = 11,
			TextColor3 = C.dim,
			Text = mark[2],
			TextXAlignment = if f == 0 then Enum.TextXAlignment.Left elseif f == 1 then Enum.TextXAlignment.Right else Enum.TextXAlignment.Center,
		}, box)
	end
	local hour = -1 -- (-1: the storm's own sun)
	local function timeText(t: number): string
		local h, m = math.floor(t), math.floor((t % 1) * 60 + 0.5)
		if m == 60 then
			h, m = h + 1, 0
		end
		return string.format("%d:%02d %s", ((h + 11) % 12) + 1, m, if h % 24 < 12 then "am" else "pm")
	end
	local function showTime()
		local t = if hour < 0 then Lighting.ClockTime else hour
		knob.Position = UDim2.fromScale(math.clamp(t / 24, 0, 1), 0.5)
		clock.Text = timeText(t)
		if hour < 0 then
			clock.TextColor3 = C.dim
			knob.BackgroundColor3 = C.dim
			own.BackgroundColor3 = C.buttonOn
		else
			clock.TextColor3 = C.accent
			knob.BackgroundColor3 = C.accent
			own.BackgroundColor3 = C.button
		end
	end
	-- (with the storm's sun the knob follows the sky's clock)
	Lighting:GetPropertyChangedSignal("ClockTime"):Connect(function()
		if hour < 0 and box.Visible then
			showTime()
		end
	end)
	box:GetPropertyChangedSignal("Visible"):Connect(showTime)
	local sendAt = 0
	local function send()
		if settingRemote then
			(settingRemote :: RemoteEvent):FireServer("TimeOfDay", hour)
		end
	end
	local dragging = false
	local function fromX(x: number)
		local a, w = track.AbsolutePosition.X, track.AbsoluteSize.X
		-- (a quarter hour a step)
		hour = math.floor(math.clamp((x - a) / w, 0, 1) * 24 * 4 + 0.5) / 4
		showTime()
		if os.clock() - sendAt > 0.15 then
			sendAt = os.clock()
			send()
		end
	end
	track.InputBegan:Connect(function(input: InputObject)
		if isPress(input) then
			dragging = true
			fromX(input.Position.X)
		end
	end)
	knob.InputBegan:Connect(function(input: InputObject)
		if isPress(input) then
			dragging = true
		end
	end)
	UserInputService.InputChanged:Connect(function(input: InputObject)
		if dragging and (input.UserInputType == Enum.UserInputType.MouseMovement or input.UserInputType == Enum.UserInputType.Touch) then
			fromX(input.Position.X)
		end
	end)
	UserInputService.InputEnded:Connect(function(input: InputObject)
		if dragging and isPress(input) then
			dragging = false
			send()
		end
	end)
	own.MouseButton1Click:Connect(function()
		hour = -1
		showTime()
		send()
	end)
	local current = lab and lab:GetAttribute("TimeOfDay")
	if type(current) == "number" then
		hour = current
	end
	showTime()

	-- the views (this player's own: attributes set here stay on this client)
	local function switch(text: string, attribute: string, x: number, y: number, w: number): TextButton
		local b = button(box, "", x, y, w, 30)
		b.TextSize = 13
		local function show()
			local on = lab ~= nil and lab:GetAttribute(attribute) == true
			b.Text = text .. (if on then ":  On" else ":  Off")
			b.BackgroundColor3 = if on then C.buttonOn else C.button
		end
		b.MouseButton1Click:Connect(function()
			if lab then
				lab:SetAttribute(attribute, not (lab:GetAttribute(attribute) == true))
			end
			show()
		end)
		show()
		return b
	end
	switch("Damage path", "PaintPath", 14, 110, 200)
	local clear = button(box, "Clear path", 222, 110, 94, 30)
	clear.TextSize = 12
	clear.MouseButton1Click:Connect(function()
		-- (the path is the server's: it clears it for everyone)
		if settingRemote then
			(settingRemote :: RemoteEvent):FireServer("ClearPath")
		end
	end)
	switch("Windfield maps", "WindPanels", 14, 148, 147)
	-- (2026-12-01, the owner) the wind particles carried round the tornado: hidden unless turned on here
	switch("Wind particles", "WindParticles", 169, 148, 147)

	-- (2026-12-01, the owner) Cinematic mode: the storm lab's free camera (its FreeCam attribute: WASD, E/Q, right-drag
	-- to look, Shift faster, the wheel for speed) with every screen UI hidden - this player's ScreenGuis, the top bar's
	-- icons and Roblox's own player list, chat and the rest. C leaves it (or F, the free camera's own key). The storm,
	-- its clouds and the ground's paths are in the world, so they stay.
	local cinematic = false
	local hidden: { ScreenGui } = {}
	local coreWas: { [Enum.CoreGuiType]: boolean } = {}
	local hintGui = make("ScreenGui", { Name = "CinematicHint", ResetOnSpawn = false, DisplayOrder = 100, Enabled = false }, player:WaitForChild("PlayerGui"))
	local hint = label(hintGui, "Cinematic mode   ·   WASD, E/Q to fly, right-drag to look   ·   C to leave", 0, 0, 520, 34, {
		AnchorPoint = Vector2.new(0.5, 1),
		Position = UDim2.new(0.5, 0, 1, -24),
		BackgroundTransparency = 0.25,
		BackgroundColor3 = C.panel,
		TextColor3 = C.text,
		TextSize = 14,
		TextXAlignment = Enum.TextXAlignment.Center,
	})
	corner(hint, 10)
	local cinematicButton = button(box, "Cinematic mode", 14, 186, 302, 30)
	cinematicButton.TextSize = 13
	local function setCinematic(on: boolean)
		if on == cinematic then
			return
		end
		cinematic = on
		local playerGui = player:WaitForChild("PlayerGui")
		if on then
			setOpen(false)
			setSettings(false)
			for _, g in playerGui:GetChildren() do
				-- (TopbarPlus's own guis are left to setTopbarEnabled: disabling them here froze an icon's
				-- deselect look, so Settings came back looking selected)
				if g:IsA("ScreenGui") and g.Enabled and g ~= hintGui and not (Icon and g.Name:sub(1, 6) == "Topbar") then
					g.Enabled = false
					table.insert(hidden, g)
				end
			end
			if Icon then
				-- (a beat later, once the icons' deselect has drawn)
				task.delay(0.3, function()
					if cinematic then
						pcall(Icon.setTopbarEnabled, false)
					end
				end)
			end
			for _, t in { Enum.CoreGuiType.PlayerList, Enum.CoreGuiType.Chat, Enum.CoreGuiType.Backpack, Enum.CoreGuiType.EmotesMenu, Enum.CoreGuiType.Health } do
				coreWas[t] = StarterGui:GetCoreGuiEnabled(t)
				pcall(StarterGui.SetCoreGuiEnabled, StarterGui, t, false)
			end
			if lab then
				lab:SetAttribute("FreeCam", true)
			end
			-- (the way out, for a few seconds)
			hintGui.Enabled = true
			hint.TextTransparency, hint.BackgroundTransparency = 0, 0.25
			task.delay(4, function()
				if cinematic then
					for k = 1, 20 do
						hint.TextTransparency, hint.BackgroundTransparency = k / 20, 0.25 + 0.75 * k / 20
						task.wait(0.03)
					end
					hintGui.Enabled = false
				end
			end)
		else
			for _, g in hidden do
				if g.Parent then
					g.Enabled = true
				end
			end
			table.clear(hidden)
			if Icon then
				pcall(Icon.setTopbarEnabled, true)
			end
			for t, was in coreWas do
				pcall(StarterGui.SetCoreGuiEnabled, StarterGui, t, was)
			end
			table.clear(coreWas)
			if lab and lab:GetAttribute("FreeCam") == true then
				lab:SetAttribute("FreeCam", false)
			end
			hintGui.Enabled = false
		end
	end
	cinematicButton.MouseButton1Click:Connect(function()
		setCinematic(true)
	end)
	UserInputService.InputBegan:Connect(function(input: InputObject, processed: boolean)
		if not processed and input.KeyCode == Enum.KeyCode.C and cinematic then
			setCinematic(false)
		end
	end)
	-- (the free camera turned off its own way, F: out of cinematic mode too)
	if lab then
		lab:GetAttributeChangedSignal("FreeCam"):Connect(function()
			if cinematic and lab:GetAttribute("FreeCam") ~= true then
				setCinematic(false)
			end
		end)
	end
	label(
		box,
		"The path, on the ground in EF colours, keeps each spot's strongest 3-s gust.",
		14,
		224,
		302,
		26,
		{ TextSize = 10, TextWrapped = true }
	)
end

-- ─── the storm's own sounding ────────────────────────────────────────────────
-- (2026-11-30, the owner) The storm lab publishes the sounding each storm it plans runs in (Windfield.server:
-- PlannedSounding, PlannedFrom "lab" / "random", PlannedEF), whether it is a player's, a random one or one made for
-- an EF rating. The panel shows it, with the sliders at its closest fit, so what is on screen is what the storm is
-- in. A player's own sounding just sent is already on screen and is left as it is; and while a player has changed
-- the panel since (unsent), their edits are kept and a note says the storm has moved on.
local stormFolder = workspace:WaitForChild("TornadoWindfield", 30)
local function showPlanned()
	if not stormFolder then
		return
	end
	local text = stormFolder:GetAttribute("PlannedSounding")
	if type(text) ~= "string" or text == "" then
		return
	end
	local from = stormFolder:GetAttribute("PlannedFrom")
	local ef = stormFolder:GetAttribute("PlannedEF")
	-- (the sounding this player sent, still on screen: the storm lab keeps planning in it for each new storm)
	if from == "lab" and awaitingOwn and not touched then
		return
	end
	local ok, data = pcall(HttpService.JSONDecode, HttpService, text)
	if not ok or type(data) ~= "table" or #data < 8 then
		return
	end
	local what = if from == "lab" then "a Sounding Lab sounding" else "the storm lab's random sounding"
	local efText = if type(ef) == "number" then string.format("EF%d", ef) else "tornadic"
	if touched then
		serverNote = string.format(
			"The storm now running is in %s (an %s). Your changes here are kept.",
			what,
			efText
		)
		showStatus()
		return
	end
	rows = Analysis.sanitize(data)
	source = "storm"
	rebuild = false
	values = Controls.fit(rows)
	showAllControls()
	stormNote = string.format(
		"<b>The storm's sounding</b>: %s, planned as an %s. The sliders show the closest the controls come to it; moving one rebuilds the profile from them.",
		what,
		efText
	)
	dirty = true
end
if stormFolder then
	stormFolder:GetAttributeChangedSignal("PlannedSounding"):Connect(showPlanned)
end

-- start from the controls' defaults; in the Lab place the lab is the point, so it starts open
showAllControls()
rebuild = true
refresh()
showPlanned() -- (the storm already running, if there is one)
if Places and Places.here() == "lab" then
	setOpen(true)
end
