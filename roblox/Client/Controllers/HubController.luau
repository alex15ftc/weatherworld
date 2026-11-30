--!strict
-- "◀ Hub": back to the High Risk hub (the experience's start place, Shared/Places) from the Sandbox. It sits in
-- the top bar beside Roblox's own buttons (ScreenInsets TopbarSafeInsets), out of the way of the weather screens.
-- Only in the Sandbox place: in Studio (or any other place) there is no hub to go to.

local Players = game:GetService("Players")
local ReplicatedFirst = game:GetService("ReplicatedFirst")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Places = require(ReplicatedStorage.Shared.Places)
local Ui = require(ReplicatedFirst:WaitForChild("Modules"):WaitForChild("Products"):WaitForChild("Ui"))

local HubController = {}

function HubController.Start()
	if Places.here() ~= "sandbox" then
		return
	end
	local player = Players.LocalPlayer :: Player
	local screen = Instance.new("ScreenGui")
	screen.Name = "HubButton"
	screen.ResetOnSpawn = false
	screen.ScreenInsets = Enum.ScreenInsets.TopbarSafeInsets
	screen.DisplayOrder = 5

	local button = Instance.new("TextButton")
	button.AnchorPoint = Vector2.new(0, 0.5)
	button.Position = UDim2.new(0, 0, 0.5, 0)
	button.Size = UDim2.fromOffset(86, 44)
	button.BackgroundColor3 = Ui.PAGE
	button.BackgroundTransparency = 0.2
	button.AutoButtonColor = true
	button.Font = Ui.FONT_MEDIUM
	button.TextSize = 16
	button.TextColor3 = Ui.TEXT
	button.Text = "◀  Hub"
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(1, 0)
	corner.Parent = button
	local stroke = Instance.new("UIStroke")
	stroke.Color = Ui.LINE
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Parent = button
	button.Parent = screen

	local going = false
	button.MouseButton1Click:Connect(function()
		if going then
			return
		end
		going = true
		button.Text = "Going..."
		local why = Places.go(Places.HUB)
		if why then
			warn("[Hub] " .. why)
			button.Text = "◀  Hub"
			going = false
		end
	end)
	screen.Parent = player:WaitForChild("PlayerGui")
end

return HubController
