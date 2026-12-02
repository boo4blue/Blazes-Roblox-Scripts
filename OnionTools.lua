--[[
    Mobile Remote Spy + Interaction Tabs (WindUI)

    Remotes tab      : every logged remote is a collapsed section (tap to expand/collapse)
                       Loop fire toggle, interval input (0.1 - 1000 s), fire once, copy code
    Clicks tab       : all ClickDetectors, pick which to fire / loop fire, auto-fire nearby
    Touch tab        : all TouchInterests (touch detectors), same controls
    Prompts tab      : all ProximityPrompts, same controls + instant (no hold time)
                       (the pick lists in Clicks/Touch/Prompts auto-refresh)
    Farm tab         : tap-select parts/models (mode or tools), select-all-similar, then pathfind,
                       jump over obstacles, and fire prompts / click detectors on arrival

    Needs an executor with: hookmetamethod, getnamecallmethod, checkcaller, newcclosure,
    fireclickdetector, firetouchinterest, fireproximityprompt
]]

if getgenv().__MobileRemoteSpy then
    pcall(function() getgenv().__MobileRemoteSpy.Destroy() end)
end

local MIN_INTERVAL, MAX_INTERVAL = 0.1, 1000
local MAX_LIST = 150 -- max entries shown in each dropdown (nearest first)

local WindUI = loadstring(game:HttpGet("https://github.com/Footagesus/WindUI/releases/latest/download/main.lua"))()

local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer

local destroyed = false
local connections = {}
local stopCallbacks = {}   -- functions that stop loops (used by "Stop all loops")
local cleanupCallbacks = {}

----------------------------------------------------------------------
-- Helpers
----------------------------------------------------------------------
local function isIdent(s)
    return type(s) == "string" and s:match("^[%a_][%w_]*$") ~= nil
end

local function getPath(inst)
    if inst == nil then return "nil" end
    if inst == game then return "game" end
    local parts = {}
    local cur = inst
    while cur and cur ~= game do
        table.insert(parts, 1, cur)
        cur = cur.Parent
    end
    if cur ~= game then
        return "nil --[[ " .. inst.Name .. " (not in game) ]]"
    end
    local out = "game"
    for i, obj in ipairs(parts) do
        if i == 1 then
            out = string.format('game:GetService(%q)', obj.ClassName == "Workspace" and "Workspace" or obj.Name)
        elseif isIdent(obj.Name) then
            out = out .. "." .. obj.Name
        else
            out = out .. string.format("[%q]", obj.Name)
        end
    end
    return out
end

local function num(n)
    if n ~= n then return "0/0" end
    if n == math.huge then return "math.huge" end
    if n == -math.huge then return "-math.huge" end
    return tostring(n)
end

local function ser(v, depth, seen)
    depth = depth or 0
    seen = seen or {}
    local t = typeof(v)
    if t == "string" then
        return string.format("%q", v)
    elseif t == "number" then
        return num(v)
    elseif t == "boolean" or t == "nil" then
        return tostring(v)
    elseif t == "Instance" then
        return getPath(v)
    elseif t == "Vector3" then
        return string.format("Vector3.new(%s, %s, %s)", num(v.X), num(v.Y), num(v.Z))
    elseif t == "Vector2" then
        return string.format("Vector2.new(%s, %s)", num(v.X), num(v.Y))
    elseif t == "CFrame" then
        local c = {v:GetComponents()}
        for i = 1, #c do c[i] = num(c[i]) end
        return "CFrame.new(" .. table.concat(c, ", ") .. ")"
    elseif t == "Color3" then
        return string.format("Color3.new(%s, %s, %s)", num(v.R), num(v.G), num(v.B))
    elseif t == "UDim2" then
        return string.format("UDim2.new(%s, %s, %s, %s)", num(v.X.Scale), num(v.X.Offset), num(v.Y.Scale), num(v.Y.Offset))
    elseif t == "UDim" then
        return string.format("UDim.new(%s, %s)", num(v.Scale), num(v.Offset))
    elseif t == "EnumItem" then
        return tostring(v)
    elseif t == "BrickColor" then
        return string.format("BrickColor.new(%q)", v.Name)
    elseif t == "Ray" then
        return string.format("Ray.new(%s, %s)", ser(v.Origin), ser(v.Direction))
    elseif t == "table" then
        if seen[v] then return "{} --[[ cycle ]]" end
        if depth >= 5 then return "{} --[[ max depth ]]" end
        seen[v] = true
        local items, count = {}, 0
        local isArray = true
        local n = 0
        for k in pairs(v) do
            n += 1
            if type(k) ~= "number" or k ~= n then isArray = false end
        end
        for k, val in pairs(v) do
            count += 1
            if count > 40 then
                table.insert(items, "--[[ ... more ]]")
                break
            end
            if isArray then
                table.insert(items, ser(val, depth + 1, seen))
            else
                local key
                if isIdent(k) then key = k else key = "[" .. ser(k, depth + 1, seen) .. "]" end
                table.insert(items, key .. " = " .. ser(val, depth + 1, seen))
            end
        end
        seen[v] = nil
        return "{" .. table.concat(items, ", ") .. "}"
    elseif t == "function" then
        return "function() end --[[ function ]]"
    else
        return string.format("nil --[[ %s: %s ]]", t, tostring(v))
    end
end

local function serArgs(args)
    local out = {}
    for i = 1, args.n do
        out[i] = ser(args[i])
    end
    return table.concat(out, ", ")
end

local function deepCopyArgs(args)
    local function clone(v, seen)
        if type(v) ~= "table" then return v end
        if seen[v] then return seen[v] end
        local c = {}
        seen[v] = c
        for k, val in pairs(v) do
            c[clone(k, seen)] = clone(val, seen)
        end
        return c
    end
    local copy = {n = args.n}
    local seen = {}
    for i = 1, args.n do copy[i] = clone(args[i], seen) end
    return copy
end

local function trunc(s, n)
    if #s > n then return s:sub(1, n) .. "..." end
    return s
end

local function getRoot()
    local char = LocalPlayer.Character
    return char and (char:FindFirstChild("HumanoidRootPart") or char.PrimaryPart)
end

-- world position of whatever the detector/prompt is attached to
local function getPos(inst)
    local p = inst.Parent
    local guard = 0
    while p and guard < 6 do
        if p:IsA("BasePart") then
            return p.Position
        elseif p:IsA("Attachment") then
            return p.WorldPosition
        elseif p:IsA("Model") then
            local ok, cf = pcall(function() return p:GetPivot() end)
            if ok then return cf.Position end
        end
        p = p.Parent
        guard += 1
    end
    return nil
end

local function parseInterval(text)
    local n = tonumber(text)
    if not n then return nil end
    return math.clamp(n, MIN_INTERVAL, MAX_INTERVAL)
end

----------------------------------------------------------------------
-- Window
----------------------------------------------------------------------
local Window = WindUI:CreateWindow({
    Title = "Remote Spy",
    Icon = "eye",
    Author = "mobile",
    Folder = "MobileRemoteSpy",
    Size = UDim2.fromOffset(520, 340),
    Theme = "Dark",
})

pcall(function()
    Window:EditOpenButton({
        Title = "Remote Spy",
        Icon = "eye",
        CornerRadius = UDim.new(1, 0),
        StrokeThickness = 2,
        Draggable = true,
    })
end)

-- Returns (container, sectionObject). If this WindUI build has collapsible sections that hold
-- elements, the container is the section (tap header to expand/collapse). Otherwise it falls
-- back to the tab itself so everything still works, just not collapsible.
local function group(tab, title, opened, desc)
    local ok, sec = pcall(function()
        return tab:Section({
            Title = title,
            Desc = desc,
            Box = true,
            BoxBorder = true,
            Opened = opened,
        })
    end)
    if ok and sec and type(sec.Toggle) == "function" then
        return sec, sec
    end
    return tab, ok and sec or nil
end

local Tab_Control = Window:Tab({ Title = "Control", Icon = "settings" })
local Tab_Remotes = Window:Tab({ Title = "Remotes", Icon = "radio" })
local Tab_Clicks  = Window:Tab({ Title = "Clicks", Icon = "mouse-pointer-click" })
local Tab_Touch   = Window:Tab({ Title = "Touch", Icon = "hand" })
local Tab_Prompts = Window:Tab({ Title = "Prompts", Icon = "message-square" })
local Tab_Farm    = Window:Tab({ Title = "Farm", Icon = "navigation" })
local Tab_Skills  = Window:Tab({ Title = "Skills", Icon = "swords" })
local Tab_Tools   = Window:Tab({ Title = "Tools", Icon = "wrench" })

----------------------------------------------------------------------
-- Remote spy
----------------------------------------------------------------------
local entries = {}
local order = {}
local pendingUI = {}
local logging = true
local onRemoteSeen = nil -- assigned by the Skills tab

local function describe(e)
    local lines = {
        e.path,
        string.format("%s  |  Calls: %d", e.class, e.calls),
        "Caller: " .. e.caller,
        "Args: " .. ((e.argStr or "") == "" and "(none)" or trunc(e.argStr, 500)),
    }
    return table.concat(lines, "\n")
end

local function fireRemoteOnce(e)
    if not e.args then return end
    local remote = e.remote
    if not remote or not remote.Parent then
        e.running = false
        return
    end
    task.spawn(function()
        pcall(function()
            if e.class == "RemoteFunction" then
                remote:InvokeServer(unpack(e.args, 1, e.args.n))
            else
                remote:FireServer(unpack(e.args, 1, e.args.n))
            end
        end)
    end)
end

local function startRemoteLoop(e)
    if e.loopThread then return end
    e.running = true
    e.loopThread = task.spawn(function()
        while e.running and not destroyed do
            if not e.remote or not e.remote.Parent then
                e.running = false
                break
            end
            fireRemoteOnce(e)
            task.wait(e.interval)
        end
        e.loopThread = nil
    end)
end

table.insert(stopCallbacks, function()
    for _, e in ipairs(order) do
        e.running = false
        if e.toggle then pcall(function() e.toggle:Set(false) end) end
    end
end)

local oldNamecall
oldNamecall = hookmetamethod(game, "__namecall", newcclosure(function(self, ...)
    local method = getnamecallmethod()
    if logging and not destroyed and (method == "FireServer" or method == "InvokeServer") and not checkcaller() then
        local ok, class = pcall(function() return self.ClassName end)
        if ok and (class == "RemoteEvent" or class == "UnreliableRemoteEvent" or class == "RemoteFunction") then
            local args = table.pack(...)
            task.defer(function()
                local e = entries[self]
                if not e then
                    e = {
                        remote = self,
                        name = self.Name,
                        class = class,
                        path = getPath(self),
                        calls = 0,
                        interval = 1,
                        running = false,
                        caller = "unknown",
                    }
                    entries[self] = e
                    table.insert(order, e)
                    table.insert(pendingUI, e)
                end
                e.calls += 1
                e.args = deepCopyArgs(args)
                local okS, str = pcall(serArgs, args)
                e.argStr = okS and str or "<failed to serialize>"
                if getcallingscript then
                    local okC, scr = pcall(getcallingscript)
                    if okC and scr then e.caller = scr:GetFullName() end
                end
                e.dirty = true
                if onRemoteSeen then pcall(onRemoteSeen, e) end
            end)
        end
    end
    return oldNamecall(self, ...)
end))

local function buildRemoteUI(e)
    local prefix = e.class == "RemoteFunction" and "[F] " or (e.class == "UnreliableRemoteEvent" and "[U] " or "[E] ")
    -- collapsed by default; tap the header to expand
    local box, sec = group(Tab_Remotes, prefix .. e.name, false, string.format("Calls: %d", e.calls))
    e.sec = sec

    e.para = box:Paragraph({
        Title = e.name,
        Desc = describe(e),
    })

    e.toggle = box:Toggle({
        Title = "Loop fire",
        Desc = "Repeats the last captured call",
        Value = false,
        Default = false,
        Callback = function(state)
            if state then startRemoteLoop(e) else e.running = false end
        end,
    })

    box:Input({
        Title = "Interval (seconds)",
        Desc = string.format("%s to %s", MIN_INTERVAL, MAX_INTERVAL),
        Value = "1",
        Placeholder = "0.1 - 1000",
        Callback = function(text)
            local n = parseInterval(text)
            if n then e.interval = n end
        end,
    })

    box:Button({
        Title = "Fire once",
        Callback = function() fireRemoteOnce(e) end,
    })

    box:Button({
        Title = "Copy code",
        Callback = function()
            local call = e.class == "RemoteFunction" and "InvokeServer" or "FireServer"
            local code = string.format("%s:%s(%s)", e.path, call, serArgs(e.args or {n = 0}))
            if setclipboard then
                setclipboard(code)
                pcall(function()
                    WindUI:Notify({ Title = "Copied", Content = e.name, Duration = 2 })
                end)
            end
        end,
    })
end

----------------------------------------------------------------------
-- Detector tabs (ClickDetector / TouchInterest / ProximityPrompt)
----------------------------------------------------------------------
local detectorTabs = {}
local registries = {} -- [ClassName] = tab state

local function nameOf(item)
    local inst = item.inst
    local parent = inst.Parent
    local base = parent and parent.Name or inst.Name
    if inst.ClassName == "ProximityPrompt" then
        local ok, txt = pcall(function() return inst.ActionText end)
        if ok and txt and txt ~= "" then base = base .. " (" .. txt .. ")" end
    end
    return base
end

local function makeDetectorTab(cfg)
    local Tab = cfg.tab
    local S = {
        items = {},
        list = {},
        count = 0,
        nextId = 0,
        selected = {},
        labelMap = {},
        listedLabels = {},
        listedItems = {},
        recent = {},
        recentDirty = false,
        dirtyList = false,
        nearRange = cfg.defaultRange or 15,
        listRange = 100,
        selInterval = 1,
        nearInterval = cfg.defaultNearInterval or 0.25,
        selOn = false,
        nearOn = false,
        ignoreUntil = 0,
        autoRefresh = true,
        lastSig = "",
        lastInteract = 0,
        lastAutoTime = 0,
    }

    ------------------------------------------------------------
    -- registry
    ------------------------------------------------------------
    local function pushRecent(item)
        table.insert(S.recent, 1, string.format("%s  x%d  (%s)", nameOf(item), item.count, os.date("%H:%M:%S")))
        while #S.recent > 6 do table.remove(S.recent) end
        S.recentDirty = true
    end

    function S.add(inst)
        if S.items[inst] then return end
        S.nextId += 1
        local item = { inst = inst, id = S.nextId, count = 0 }
        S.items[inst] = item
        S.count += 1
        S.list[#S.list + 1] = item
        if cfg.logEvent then
            local ok, conn = pcall(cfg.logEvent, inst, function()
                item.count += 1
                pushRecent(item)
            end)
            if ok then item.conn = conn end
        end
        if S.onAdd then pcall(S.onAdd, inst) end
    end

    function S.remove(inst)
        local item = S.items[inst]
        if not item then return end
        item.dead = true
        if item.conn then pcall(function() item.conn:Disconnect() end) end
        S.items[inst] = nil
        S.selected[inst] = nil
        S.count -= 1
        S.dirtyList = true
    end

    ------------------------------------------------------------
    -- firing
    ------------------------------------------------------------
    local function fireItem(item, root)
        if item.dead then return end
        local inst = item.inst
        if not inst.Parent then
            S.remove(inst)
            return
        end
        if cfg.canFire and not cfg.canFire(inst) then return end
        cfg.fire(inst, root)
    end

    local function selectedCount()
        local n = 0
        for _ in pairs(S.selected) do n += 1 end
        return n
    end

    local function startSel()
        if S.selThread then return end
        S.selOn = true
        S.selThread = task.spawn(function()
            while S.selOn and not destroyed do
                local root = getRoot()
                for inst in pairs(S.selected) do
                    local item = S.items[inst]
                    if item then fireItem(item, root) end
                end
                task.wait(S.selInterval)
            end
            S.selThread = nil
        end)
    end

    local function startNear()
        if S.nearThread then return end
        S.nearOn = true
        S.nearThread = task.spawn(function()
            while S.nearOn and not destroyed do
                local root = getRoot()
                if root then
                    local pos = root.Position
                    for _, item in ipairs(S.list) do
                        if not item.dead then
                            local ip = getPos(item.inst)
                            if ip and (ip - pos).Magnitude <= S.nearRange then
                                fireItem(item, root)
                            end
                        end
                    end
                end
                task.wait(S.nearInterval)
            end
            S.nearThread = nil
        end)
    end

    table.insert(stopCallbacks, function()
        S.selOn = false
        S.nearOn = false
        if S.selToggle then pcall(function() S.selToggle:Set(false) end) end
        if S.nearToggle then pcall(function() S.nearToggle:Set(false) end) end
    end)

    ------------------------------------------------------------
    -- list / dropdown
    ------------------------------------------------------------
    function S.rebuildList(auto)
        if S.dirtyList then
            local fresh = {}
            for _, item in pairs(S.items) do fresh[#fresh + 1] = item end
            S.list = fresh
            S.dirtyList = false
        end

        local root = getRoot()
        local pos = root and root.Position
        local cand = {}
        for _, item in ipairs(S.list) do
            if not item.dead then
                local ip = getPos(item.inst)
                local d = (pos and ip) and (ip - pos).Magnitude or nil
                if S.listRange <= 0 or not d or d <= S.listRange then
                    cand[#cand + 1] = { item = item, d = d or math.huge }
                end
            end
        end
        table.sort(cand, function(a, b) return a.d < b.d end)

        local labels, map, listedItems = {}, {}, {}
        local keepSel, keepLabels = {}, {}
        for i = 1, math.min(#cand, MAX_LIST) do
            local c = cand[i]
            local distTxt = c.d == math.huge and "?" or (math.floor(c.d) .. "m")
            local label = string.format("%s · %s · #%d", nameOf(c.item), distTxt, c.item.id)
            labels[#labels + 1] = label
            map[label] = c.item
            listedItems[#listedItems + 1] = c.item
            if S.selected[c.item.inst] then
                keepSel[c.item.inst] = true
                keepLabels[#keepLabels + 1] = label
            end
        end

        -- signature of what would be listed; auto refreshes skip when nothing changed
        local idParts = table.create(#listedItems)
        for i, item in ipairs(listedItems) do idParts[i] = item.id end
        local sig = table.concat(idParts, ",")
        if auto and sig == S.lastSig then return end
        S.lastSig = sig

        S.labelMap = map
        S.listedLabels = labels
        S.listedItems = listedItems
        S.ignoreUntil = os.clock() + 0.7
        S.selected = keepSel

        if S.dropdown then
            local values = #labels > 0 and labels or { "(nothing in range)" }
            local ok = pcall(function() S.dropdown:Refresh(values) end)
            if not ok then
                pcall(function()
                    local t = {}
                    for i, l in ipairs(values) do t[i] = { Title = l } end
                    S.dropdown:Refresh(t)
                end)
            end
            if #keepLabels > 0 then
                pcall(function() S.dropdown:Select(keepLabels) end)
            end
        end
    end

    ------------------------------------------------------------
    -- UI
    ------------------------------------------------------------
    S.statusPara = Tab:Paragraph({ Title = cfg.title .. " status", Desc = "Scanning..." })
    S.nearPara = Tab:Paragraph({ Title = "Nearest to you", Desc = "..." })
    S.recentPara = Tab:Paragraph({ Title = cfg.recentTitle, Desc = "(none yet)" })

    -- auto fire nearby
    local nearBox = group(Tab, "Auto fire nearby", true)
    S.nearToggle = nearBox:Toggle({
        Title = "Auto fire everything in range",
        Desc = "Fires every " .. cfg.noun .. " within the range below",
        Value = false,
        Default = false,
        Callback = function(state)
            if state then startNear() else S.nearOn = false end
        end,
    })
    nearBox:Input({
        Title = "Range (studs)",
        Value = tostring(S.nearRange),
        Placeholder = "e.g. 15",
        Callback = function(text)
            local n = tonumber(text)
            if n and n >= 0 then S.nearRange = n end
        end,
    })
    nearBox:Input({
        Title = "Auto fire interval (seconds)",
        Desc = string.format("%s to %s", MIN_INTERVAL, MAX_INTERVAL),
        Value = tostring(S.nearInterval),
        Placeholder = "0.1 - 1000",
        Callback = function(text)
            local n = parseInterval(text)
            if n then S.nearInterval = n end
        end,
    })

    if cfg.extra then cfg.extra(S, Tab, group) end

    -- pick specific ones
    local pickBox = group(Tab, "Pick " .. cfg.noun .. "s", true)
    S.dropdown = pickBox:Dropdown({
        Title = "Select " .. cfg.noun .. "s",
        Desc = "Nearest first. Tap to select several",
        Values = { "(scanning...)" },
        Value = {},
        Multi = true,
        AllowNone = true,
        Callback = function(values)
            if os.clock() < S.ignoreUntil then return end
            S.lastInteract = os.clock()
            local sel = {}
            if type(values) == "table" then
                for k, v in pairs(values) do
                    local label
                    if type(v) == "string" then
                        label = v
                    elseif type(v) == "table" then
                        label = v.Title or v.Name or v.Value
                    elseif type(k) == "string" and v == true then
                        label = k
                    end
                    local item = label and S.labelMap[label]
                    if item and not item.dead then sel[item.inst] = true end
                end
            elseif type(values) == "string" then
                local item = S.labelMap[values]
                if item and not item.dead then sel[item.inst] = true end
            end
            S.selected = sel
        end,
    })
    pickBox:Toggle({
        Title = "Auto refresh list",
        Desc = "Updates the list as things appear, disappear or you move",
        Value = true,
        Default = true,
        Callback = function(state)
            S.autoRefresh = state
        end,
    })
    pickBox:Button({
        Title = "Refresh list",
        Callback = function() S.rebuildList() end,
    })
    pickBox:Button({
        Title = "Select all listed",
        Callback = function()
            local sel = {}
            for _, item in ipairs(S.listedItems) do
                if not item.dead then sel[item.inst] = true end
            end
            S.ignoreUntil = os.clock() + 0.7
            S.selected = sel
            if S.dropdown and #S.listedLabels > 0 then
                pcall(function() S.dropdown:Select(S.listedLabels) end)
            end
        end,
    })
    pickBox:Button({
        Title = "Clear selection",
        Callback = function()
            S.ignoreUntil = os.clock() + 0.7
            S.selected = {}
            if S.dropdown then pcall(function() S.dropdown:Select({}) end) end
        end,
    })
    pickBox:Input({
        Title = "List range (studs, 0 = all)",
        Value = tostring(S.listRange),
        Placeholder = "e.g. 100",
        Callback = function(text)
            local n = tonumber(text)
            if n and n >= 0 then
                S.listRange = n
                S.rebuildList()
            end
        end,
    })
    pickBox:Button({
        Title = "Fire selected once",
        Callback = function()
            local root = getRoot()
            for inst in pairs(S.selected) do
                local item = S.items[inst]
                if item then fireItem(item, root) end
            end
        end,
    })
    S.selToggle = pickBox:Toggle({
        Title = "Loop fire selected",
        Desc = "Keeps firing everything you selected",
        Value = false,
        Default = false,
        Callback = function(state)
            if state then startSel() else S.selOn = false end
        end,
    })
    pickBox:Input({
        Title = "Loop interval (seconds)",
        Desc = string.format("%s to %s", MIN_INTERVAL, MAX_INTERVAL),
        Value = "1",
        Placeholder = "0.1 - 1000",
        Callback = function(text)
            local n = parseInterval(text)
            if n then S.selInterval = n end
        end,
    })

    ------------------------------------------------------------
    -- periodic UI refresh
    ------------------------------------------------------------
    function S.refreshUI()
        -- auto refresh the pick list every ~2s (not right after you touched the dropdown)
        if S.autoRefresh and os.clock() - S.lastAutoTime >= 2 and os.clock() - S.lastInteract > 4 then
            S.lastAutoTime = os.clock()
            pcall(S.rebuildList, true)
        end

        if S.dirtyList then
            -- compact dead entries out of the list
            local fresh = {}
            for _, item in pairs(S.items) do fresh[#fresh + 1] = item end
            S.list = fresh
            S.dirtyList = false
        end

        pcall(function()
            S.statusPara:SetDesc(string.format(
                "Found: %d  |  Selected: %d\nLoop selected: %s  |  Auto nearby: %s",
                S.count, selectedCount(), S.selOn and "ON" or "off", S.nearOn and "ON" or "off"
            ))
        end)

        local root = getRoot()
        local nearestText
        if not root then
            nearestText = "No character"
        else
            local pos = root.Position
            local top = {}
            for _, item in ipairs(S.list) do
                if not item.dead then
                    local ip = getPos(item.inst)
                    if ip then
                        local d = (ip - pos).Magnitude
                        local n = #top
                        if n < 8 or d < top[n].d then
                            local entry = { item = item, d = d }
                            local i = n + 1
                            if n >= 8 then i = n; top[n] = nil end
                            -- insertion by distance
                            local placed = false
                            for j = 1, #top do
                                if d < top[j].d then
                                    table.insert(top, j, entry)
                                    placed = true
                                    break
                                end
                            end
                            if not placed then top[#top + 1] = entry end
                        end
                    end
                end
            end
            local lines = {}
            for _, c in ipairs(top) do
                local extra = c.item.count > 0 and string.format("  (fired x%d)", c.item.count) or ""
                lines[#lines + 1] = string.format("%.1fm  %s%s", c.d, nameOf(c.item), extra)
            end
            nearestText = #lines > 0 and table.concat(lines, "\n") or "Nothing found"
        end
        pcall(function() S.nearPara:SetDesc(nearestText) end)

        if S.recentDirty then
            S.recentDirty = false
            pcall(function() S.recentPara:SetDesc(table.concat(S.recent, "\n")) end)
        end
    end

    table.insert(detectorTabs, S)
    registries[cfg.class] = S
    return S
end

----------------------------------------------------------------------
-- Create the three tabs
----------------------------------------------------------------------
makeDetectorTab({
    tab = Tab_Clicks,
    title = "ClickDetector",
    noun = "click detector",
    class = "ClickDetector",
    recentTitle = "Recently clicked",
    defaultRange = 20,
    logEvent = function(inst, onFire)
        return inst.MouseClick:Connect(function(plr)
            if plr == LocalPlayer then onFire() end
        end)
    end,
    fire = function(inst)
        if fireclickdetector then
            pcall(fireclickdetector, inst)
        end
    end,
})

makeDetectorTab({
    tab = Tab_Touch,
    title = "Touch detector",
    noun = "touch detector",
    class = "TouchTransmitter",
    recentTitle = "Recently fired",
    defaultRange = 20,
    fire = function(inst, root)
        local part = inst.Parent
        if not (part and part:IsA("BasePart")) then return end
        root = root or getRoot()
        if not root or not firetouchinterest then return end
        task.spawn(function()
            pcall(function()
                firetouchinterest(root, part, 0)
                task.wait()
                firetouchinterest(root, part, 1)
            end)
        end)
    end,
})

makeDetectorTab({
    tab = Tab_Prompts,
    title = "Prompt",
    noun = "prompt",
    class = "ProximityPrompt",
    recentTitle = "Recently triggered",
    defaultRange = 12,
    defaultNearInterval = 0.2,
    logEvent = function(inst, onFire)
        return inst.Triggered:Connect(function(plr)
            if plr == LocalPlayer then onFire() end
        end)
    end,
    canFire = function(inst)
        local ok, enabled = pcall(function() return inst.Enabled end)
        return ok and enabled
    end,
    fire = function(inst)
        if fireproximityprompt then
            pcall(fireproximityprompt, inst)
        end
    end,
    extra = function(S, Tab, groupFn)
        local box = groupFn(Tab, "Prompt options", true)
        local orig = {}
        local instantOn = false

        local function apply(p)
            if not instantOn or not p.Parent then return end
            if orig[p] == nil then orig[p] = p.HoldDuration end
            p.HoldDuration = 0
        end
        S.onAdd = apply

        local function restore()
            for p, v in pairs(orig) do
                pcall(function() p.HoldDuration = v end)
                orig[p] = nil
            end
        end
        table.insert(cleanupCallbacks, restore)

        box:Toggle({
            Title = "Instant prompts (no hold time)",
            Desc = "Sets HoldDuration to 0 on every prompt, restores when off",
            Value = false,
            Default = false,
            Callback = function(state)
                instantOn = state
                if state then
                    for inst in pairs(S.items) do pcall(apply, inst) end
                else
                    restore()
                end
            end,
        })
    end,
})

----------------------------------------------------------------------
-- Farm tab: select parts/models, pathfind to them, fire prompts / clicks / touches
----------------------------------------------------------------------
do
    local UIS = game:GetService("UserInputService")
    local PathfindingService = game:GetService("PathfindingService")

    local MODES = {
        "Select Part", "Deselect Part", "Select Model", "Deselect Model",
        "Select All Similar Parts", "Select All Similar Models",
    }
    local MATCH_OPTIONS = { "Auto (name, else properties)", "Name only", "Properties only" }

    local farm = {
        selectOn = false,
        mode = MODES[1],
        toolMode = nil,
        lastActivated = 0,
        outermost = false,
        ignoreInvisible = true,
        match = MATCH_OPTIONS[1],
        similarRange = 0,
        similarMax = 200,
        on = false,
        loop = true,
        sortNearest = true,
        stopDist = 6,
        delayAfter = 1,
        firePrompts = true,
        fireClicks = true,
        fireTouch = false,
        fallbackDirect = true,
        state = "Idle",
        current = nil,
        toolsOn = false,
        tools = {},
    }

    local sel = { set = {}, order = {} }
    local boxes = {}
    local SEL_COLOR = Color3.fromRGB(0, 255, 120)
    local CUR_COLOR = Color3.fromRGB(255, 210, 0)
    local boxParent = (gethui and gethui()) or game:GetService("CoreGui")

    local function optLabel(opt)
        if type(opt) == "table" then
            return opt.Title or opt.Name or opt.Value or opt[1]
        end
        return opt
    end

    local function note(title, content)
        pcall(function()
            WindUI:Notify({ Title = title, Content = content, Duration = 2.5 })
        end)
    end

    local function getHum()
        local c = LocalPlayer.Character
        return c and c:FindFirstChildOfClass("Humanoid")
    end

    local function jumpHeightOf(hum)
        if hum.UseJumpPower then
            return (hum.JumpPower ^ 2) / (2 * workspace.Gravity)
        end
        return hum.JumpHeight
    end

    ------------------------------------------------------------
    -- target geometry
    ------------------------------------------------------------
    local function targetPos(inst)
        if inst:IsA("BasePart") then return inst.Position end
        local ok, cf = pcall(function() return inst:GetPivot() end)
        return ok and cf.Position or nil
    end

    local function targetBounds(inst)
        if inst:IsA("BasePart") then return inst.CFrame, inst.Size end
        local ok, cf, size = pcall(function() return inst:GetBoundingBox() end)
        if ok then return cf, size end
        return nil, nil
    end

    -- distance from a point to the closest surface of the target
    local function distToTarget(inst, pos)
        local cf, size = targetBounds(inst)
        if not cf then return math.huge end
        local lp = cf:PointToObjectSpace(pos)
        local h = size / 2
        local cp = Vector3.new(
            math.clamp(lp.X, -h.X, h.X),
            math.clamp(lp.Y, -h.Y, h.Y),
            math.clamp(lp.Z, -h.Z, h.Z)
        )
        return (lp - cp).Magnitude
    end

    ------------------------------------------------------------
    -- selection store + outlines
    ------------------------------------------------------------
    local function makeBox(inst)
        local b = Instance.new("SelectionBox")
        b.Adornee = inst
        b.Color3 = SEL_COLOR
        b.LineThickness = 0.04
        b.SurfaceColor3 = SEL_COLOR
        b.SurfaceTransparency = 0.85
        local ok = pcall(function() b.Parent = boxParent end)
        if not ok then b.Parent = workspace end
        boxes[inst] = b
    end

    local function selAdd(inst)
        if sel.set[inst] then return false end
        sel.set[inst] = true
        table.insert(sel.order, inst)
        makeBox(inst)
        return true
    end

    local function selRemove(inst)
        if not sel.set[inst] then return false end
        sel.set[inst] = nil
        local i = table.find(sel.order, inst)
        if i then table.remove(sel.order, i) end
        if boxes[inst] then
            pcall(function() boxes[inst]:Destroy() end)
            boxes[inst] = nil
        end
        if farm.current == inst then farm.current = nil end
        return true
    end

    local function selClear()
        for i = #sel.order, 1, -1 do selRemove(sel.order[i]) end
    end

    local function setCurrent(inst)
        local old = farm.current
        if old and boxes[old] then
            boxes[old].Color3 = SEL_COLOR
            boxes[old].SurfaceColor3 = SEL_COLOR
        end
        farm.current = inst
        if inst and boxes[inst] then
            boxes[inst].Color3 = CUR_COLOR
            boxes[inst].SurfaceColor3 = CUR_COLOR
        end
    end

    ------------------------------------------------------------
    -- picking things by tapping
    ------------------------------------------------------------
    local function pickPart(x, y)
        local cam = workspace.CurrentCamera
        if not cam then return nil end
        local ray = cam:ViewportPointToRay(x, y)
        local params = RaycastParams.new()
        params.FilterType = Enum.RaycastFilterType.Exclude
        local ignore = { LocalPlayer.Character }
        params.FilterDescendantsInstances = ignore
        for _ = 1, 8 do
            local res = workspace:Raycast(ray.Origin, ray.Direction * 3000, params)
            if not res then return nil end
            local inst = res.Instance
            if inst:IsA("Terrain") then return nil end
            if farm.ignoreInvisible and inst.Transparency >= 0.95 then
                table.insert(ignore, inst)
                params.FilterDescendantsInstances = ignore
            else
                return inst
            end
        end
        return nil
    end

    local function getModel(part)
        local m = part:FindFirstAncestorOfClass("Model")
        if not m then return nil end
        if farm.outermost then
            while m.Parent and m.Parent:IsA("Model") do m = m.Parent end
        end
        if Players:GetPlayerFromCharacter(m) then return nil end
        return m
    end

    ------------------------------------------------------------
    -- select all similar (name first, else properties)
    ------------------------------------------------------------
    local function partMatches(ref, p, mode)
        if p == ref then return false end
        if mode == "name" then
            return p.Name == ref.Name and p.ClassName == ref.ClassName
        end
        return p.ClassName == ref.ClassName
            and (p.Size - ref.Size).Magnitude < 0.1
            and p.Color == ref.Color
            and p.Material == ref.Material
    end

    local function modelSig(m)
        local ok, size = pcall(function() return m:GetExtentsSize() end)
        return { size = ok and size or Vector3.zero, kids = #m:GetChildren() }
    end

    local function modelMatches(ref, refSig, m, mode)
        if m == ref then return false end
        if mode == "name" then return m.Name == ref.Name end
        local s = modelSig(m)
        return s.kids == refSig.kids and (s.size - refSig.size).Magnitude < 0.5
    end

    local function collectSimilar(ref, isModel)
        local char = LocalPlayer.Character
        local root = getRoot()
        local rootPos = root and root.Position
        local refSig = isModel and modelSig(ref) or nil

        local function gather(mode)
            local out = {}
            local n = 0
            for _, d in ipairs(workspace:GetDescendants()) do
                n += 1
                if n % 2000 == 0 then task.wait() end
                if destroyed then return out end
                if isModel then
                    if d:IsA("Model") and d ~= char and not (char and d:IsDescendantOf(char))
                        and modelMatches(ref, refSig, d, mode) then
                        out[#out + 1] = d
                    end
                else
                    if d:IsA("BasePart") and not d:IsA("Terrain") and not (char and d:IsDescendantOf(char))
                        and partMatches(ref, d, mode) then
                        out[#out + 1] = d
                    end
                end
            end
            return out
        end

        local found
        if farm.match == MATCH_OPTIONS[2] then
            found = gather("name")
        elseif farm.match == MATCH_OPTIONS[3] then
            found = gather("props")
        else
            found = gather("name")
            if #found == 0 then found = gather("props") end
        end

        local list = {}
        for _, inst in ipairs(found) do
            local p = targetPos(inst)
            local d = (rootPos and p) and (p - rootPos).Magnitude or math.huge
            if farm.similarRange <= 0 or d <= farm.similarRange then
                list[#list + 1] = { inst = inst, d = d }
            end
        end
        table.sort(list, function(a, b) return a.d < b.d end)

        local added = 0
        if selAdd(ref) then added += 1 end
        for i = 1, math.min(#list, farm.similarMax) do
            if selAdd(list[i].inst) then added += 1 end
        end
        note("Select all similar", string.format("Added %d (%d matches found)", added, #found))
    end

    local function applyMode(mode, part)
        if mode == "Select Part" then
            if selAdd(part) then note("Selected", part.Name) end
        elseif mode == "Deselect Part" then
            if selRemove(part) then note("Deselected", part.Name) end
        elseif mode == "Select Model" or mode == "Deselect Model" then
            local m = getModel(part)
            if not m then
                note("No model", part.Name .. " isn't inside a model")
                return
            end
            if mode == "Select Model" then
                if selAdd(m) then note("Selected model", m.Name) end
            else
                if selRemove(m) then note("Deselected model", m.Name) end
            end
        elseif mode == "Select All Similar Parts" then
            task.spawn(collectSimilar, part, false)
        elseif mode == "Select All Similar Models" then
            local m = getModel(part)
            if m then
                task.spawn(collectSimilar, m, true)
            else
                note("No model", part.Name .. " isn't inside a model")
            end
        end
    end

    local function onTap(x, y, gp)
        local mode = farm.toolMode or (farm.selectOn and farm.mode) or nil
        if not mode then return end
        local function go()
            local part = pickPart(x, y)
            if part then applyMode(mode, part) end
        end
        if gp then
            -- taps with a tool equipped are usually "processed"; only accept them if the tool activated
            if not farm.toolMode then return end
            local tapTime = os.clock()
            task.delay(0.2, function()
                if math.abs(farm.lastActivated - tapTime) < 0.6 then go() end
            end)
        else
            go()
        end
    end

    table.insert(connections, UIS.TouchTap:Connect(function(positions, gp)
        if positions[1] then onTap(positions[1].X, positions[1].Y, gp) end
    end))
    table.insert(connections, UIS.InputBegan:Connect(function(input, gp)
        if input.UserInputType == Enum.UserInputType.MouseButton1 then
            onTap(input.Position.X, input.Position.Y, gp)
        end
    end))

    ------------------------------------------------------------
    -- select tools (backpack)
    ------------------------------------------------------------
    local function removeTools()
        for _, t in ipairs(farm.tools) do pcall(function() t:Destroy() end) end
        farm.tools = {}
        farm.toolMode = nil
    end

    local function giveTools()
        removeTools()
        local backpack = LocalPlayer:FindFirstChildOfClass("Backpack") or LocalPlayer:WaitForChild("Backpack", 5)
        if not backpack then return end
        for _, modeName in ipairs(MODES) do
            local tool = Instance.new("Tool")
            tool.Name = modeName
            tool.ToolTip = modeName
            tool.RequiresHandle = false
            tool.CanBeDropped = false
            tool.Equipped:Connect(function() farm.toolMode = modeName end)
            tool.Unequipped:Connect(function()
                if farm.toolMode == modeName then farm.toolMode = nil end
            end)
            tool.Activated:Connect(function() farm.lastActivated = os.clock() end)
            tool.Parent = backpack
            farm.tools[#farm.tools + 1] = tool
        end
    end

    table.insert(connections, LocalPlayer.CharacterAdded:Connect(function()
        farm.toolMode = nil
        if farm.toolsOn then
            task.delay(1, function()
                if farm.toolsOn and not destroyed then giveTools() end
            end)
        end
    end))

    ------------------------------------------------------------
    -- walking: pathfinding + jump checks
    ------------------------------------------------------------
    local function groundAt(pt, char, height)
        local params = RaycastParams.new()
        params.FilterType = Enum.RaycastFilterType.Exclude
        params.FilterDescendantsInstances = { char }
        params.RespectCanCollide = true
        local res = workspace:Raycast(pt + Vector3.new(0, height, 0), Vector3.new(0, -(height + 60), 0), params)
        return res and res.Position or pt
    end

    -- spots around the target to stand on, nearest-to-us first
    local function approachPoints(target, fromPos)
        local cf, size = targetBounds(target)
        if not cf then return {}, 0 end
        local center = cf.Position
        local radius = math.max(size.X, size.Z) / 2 + 3
        local toUs = Vector3.new(fromPos.X - center.X, 0, fromPos.Z - center.Z)
        if toUs.Magnitude < 0.01 then toUs = Vector3.new(1, 0, 0) end
        local base = math.atan2(toUs.Z, toUs.X)
        local pts = {}
        for _, k in ipairs({ 0, 1, -1, 2, -2, 3, -3, 4 }) do
            local a = base + k * (math.pi / 4)
            pts[#pts + 1] = Vector3.new(center.X + math.cos(a) * radius, center.Y, center.Z + math.sin(a) * radius)
        end
        return pts, size.Y / 2 + 4
    end

    local function computePath(from, to, char)
        local size = char:GetExtentsSize()
        local path = PathfindingService:CreatePath({
            AgentRadius = math.clamp(math.max(size.X, size.Z) / 2, 1.5, 4),
            AgentHeight = math.max(size.Y, 5),
            AgentCanJump = true,
            AgentCanClimb = true,
            WaypointSpacing = 4,
        })
        local ok = pcall(function() path:ComputeAsync(from, to) end)
        if ok and path.Status == Enum.PathStatus.Success then
            return path:GetWaypoints()
        end
        return nil
    end

    -- jump when something low enough to clear is directly ahead (uses your real jump height)
    local function autoJump(char, hum, root, dirFlat)
        if hum.FloorMaterial == Enum.Material.Air then return end
        if dirFlat.Magnitude < 0.1 then return end
        local dir = dirFlat.Unit
        local params = RaycastParams.new()
        params.FilterType = Enum.RaycastFilterType.Exclude
        params.FilterDescendantsInstances = { char }
        params.RespectCanCollide = true
        local maxH = jumpHeightOf(hum)
        local feetY = root.Position.Y - (root.Size.Y / 2 + hum.HipHeight)
        local low = Vector3.new(root.Position.X, feetY + 0.6, root.Position.Z)
        local hit = workspace:Raycast(low, dir * 3.2, params)
        if not hit then return end
        local high = Vector3.new(root.Position.X, feetY + maxH + 0.8, root.Position.Z)
        if workspace:Raycast(high, dir * 3.2, params) then return end -- too tall to clear
        hum.Jump = true
    end

    local function follow(waypoints, target)
        local stuck = 0
        for i, wp in ipairs(waypoints) do
            if i == 1 then continue end
            if not farm.on then return false end
            local hum, root = getHum(), getRoot()
            if not hum or not root then return false end
            if wp.Action == Enum.PathWaypointAction.Jump and hum.FloorMaterial ~= Enum.Material.Air then
                hum.Jump = true
            end
            hum:MoveTo(wp.Position)
            local t0 = os.clock()
            local lastPos, lastCheck = root.Position, os.clock()
            while true do
                if not farm.on or destroyed then return false end
                hum, root = getHum(), getRoot()
                if not hum or not root or hum.Health <= 0 then return false end
                if distToTarget(target, root.Position) <= farm.stopDist then
                    return true
                end
                local flat = Vector3.new(wp.Position.X - root.Position.X, 0, wp.Position.Z - root.Position.Z)
                if flat.Magnitude < 3 and math.abs(wp.Position.Y - root.Position.Y) < 7 then
                    break
                end
                autoJump(LocalPlayer.Character, hum, root, flat)
                if os.clock() - lastCheck > 0.6 then
                    if (root.Position - lastPos).Magnitude < 0.6 then
                        stuck += 1
                        if hum.FloorMaterial ~= Enum.Material.Air then hum.Jump = true end
                        if stuck >= 3 then return false end
                        hum:MoveTo(wp.Position)
                    else
                        stuck = 0
                    end
                    lastPos, lastCheck = root.Position, os.clock()
                end
                if os.clock() - t0 > 6 then return false end
                task.wait(0.08)
            end
        end
        local root = getRoot()
        return root ~= nil and distToTarget(target, root.Position) <= farm.stopDist + 1
    end

    local function walkTo(target)
        for _ = 1, 3 do
            if not farm.on then return false end
            local char, hum, root = LocalPlayer.Character, getHum(), getRoot()
            if not (char and hum and root and hum.Health > 0) then return false end
            if distToTarget(target, root.Position) <= farm.stopDist then return true end

            local pts, height = approachPoints(target, root.Position)
            local waypoints
            local tried = 0
            for _, pt in ipairs(pts) do
                if tried >= 4 or not farm.on then break end
                tried += 1
                local dest = groundAt(pt, char, height)
                waypoints = computePath(root.Position, dest, char)
                if waypoints then break end
            end

            if waypoints then
                if follow(waypoints, target) then return true end
            elseif farm.fallbackDirect then
                local tpos = targetPos(target)
                local r = getRoot()
                if tpos and r then
                    local direct = {
                        { Position = r.Position, Action = Enum.PathWaypointAction.Walk },
                        { Position = tpos, Action = Enum.PathWaypointAction.Walk },
                    }
                    if follow(direct, target) then return true end
                end
            else
                return false
            end
        end
        local r = getRoot()
        return r ~= nil and distToTarget(target, r.Position) <= farm.stopDist + 2
    end

    ------------------------------------------------------------
    -- firing at the target
    ------------------------------------------------------------
    local function scanFireables(root)
        local prompts, clicks, touches = {}, {}, {}
        for _, d in ipairs(root:GetDescendants()) do
            local cn = d.ClassName
            if cn == "ProximityPrompt" then
                prompts[#prompts + 1] = d
            elseif cn == "ClickDetector" then
                clicks[#clicks + 1] = d
            elseif cn == "TouchTransmitter" then
                touches[#touches + 1] = d
            end
        end
        return prompts, clicks, touches
    end

    local function fireAt(target)
        local prompts, clicks, touches = scanFireables(target)
        if #prompts + #clicks + #touches == 0 and target:IsA("BasePart") then
            local m = target:FindFirstAncestorOfClass("Model")
            if m and not Players:GetPlayerFromCharacter(m) then
                prompts, clicks, touches = scanFireables(m)
            end
        end

        local n = 0
        local root = getRoot()
        if farm.firePrompts and fireproximityprompt then
            for _, p in ipairs(prompts) do
                if p.Enabled then
                    pcall(fireproximityprompt, p)
                    n += 1
                end
            end
        end
        if farm.fireClicks and fireclickdetector then
            for _, c in ipairs(clicks) do
                pcall(fireclickdetector, c)
                n += 1
            end
        end
        if farm.fireTouch and firetouchinterest and root then
            for _, t in ipairs(touches) do
                local part = t.Parent
                if part and part:IsA("BasePart") then
                    task.spawn(function()
                        pcall(function()
                            firetouchinterest(root, part, 0)
                            task.wait()
                            firetouchinterest(root, part, 1)
                        end)
                    end)
                    n += 1
                end
            end
        end
        return n
    end

    ------------------------------------------------------------
    -- farm loop
    ------------------------------------------------------------
    local function orderedTargets()
        local list = {}
        for _, inst in ipairs(sel.order) do
            if inst.Parent then list[#list + 1] = inst end
        end
        if farm.sortNearest and #list > 1 then
            local root = getRoot()
            local pos = root and root.Position
            if pos then
                local sorted = {}
                while #list > 0 do
                    local bi, bd = 1, math.huge
                    for i, inst in ipairs(list) do
                        local p = targetPos(inst)
                        local d = p and (p - pos).Magnitude or math.huge
                        if d < bd then bi, bd = i, d end
                    end
                    local pick = table.remove(list, bi)
                    sorted[#sorted + 1] = pick
                    pos = targetPos(pick) or pos
                end
                list = sorted
            end
        end
        return list
    end

    local function farmLoop()
        while farm.on and not destroyed do
            if not (getHum() and getRoot()) then
                farm.state = "Waiting for character"
                task.wait(0.5)
                continue
            end
            local targets = orderedTargets()
            if #targets == 0 then
                farm.state = "No targets selected"
                if not farm.loop then break end
                task.wait(0.5)
                continue
            end
            for i, target in ipairs(targets) do
                if not farm.on then break end
                if not target.Parent then continue end
                setCurrent(target)
                farm.state = string.format("Walking to %s (%d/%d)", target.Name, i, #targets)
                local ok = walkTo(target)
                if not farm.on then break end
                if ok then
                    local n = fireAt(target)
                    farm.state = string.format("Fired %d at %s (%d/%d)", n, target.Name, i, #targets)
                else
                    farm.state = "Couldn't reach " .. target.Name
                end
                task.wait(farm.delayAfter)
            end
            setCurrent(nil)
            if not farm.loop then break end
            task.wait(0.1)
        end
        farm.on = false
        setCurrent(nil)
        farm.state = "Idle"
        if farm.toggle then pcall(function() farm.toggle:Set(false) end) end
        farm.thread = nil
    end

    local function startFarm()
        if farm.thread then return end
        farm.on = true
        farm.thread = task.spawn(farmLoop)
    end

    local function stopFarm()
        farm.on = false
        local hum, root = getHum(), getRoot()
        if hum and root then pcall(function() hum:MoveTo(root.Position) end) end
    end

    table.insert(stopCallbacks, function()
        stopFarm()
        if farm.toggle then pcall(function() farm.toggle:Set(false) end) end
    end)

    table.insert(cleanupCallbacks, function()
        stopFarm()
        selClear()
        removeTools()
        farm.toolsOn = false
    end)

    ------------------------------------------------------------
    -- UI
    ------------------------------------------------------------
    local farmStatus = Tab_Farm:Paragraph({ Title = "Farm status", Desc = "Idle" })
    local farmList = Tab_Farm:Paragraph({ Title = "Selected targets", Desc = "(none)" })

    local selBox = group(Tab_Farm, "Select targets", true)
    selBox:Toggle({
        Title = "Select mode",
        Desc = "Tap parts in the world using the mode below",
        Value = false,
        Default = false,
        Callback = function(state) farm.selectOn = state end,
    })
    selBox:Dropdown({
        Title = "Mode",
        Values = MODES,
        Value = MODES[1],
        Callback = function(opt)
            local label = optLabel(opt)
            if label and table.find(MODES, label) then farm.mode = label end
        end,
    })
    selBox:Toggle({
        Title = "Give select tools",
        Desc = "Adds one tool per mode to your backpack (equip one, then tap)",
        Value = false,
        Default = false,
        Callback = function(state)
            farm.toolsOn = state
            if state then giveTools() else removeTools() end
        end,
    })
    selBox:Toggle({
        Title = "Ignore invisible parts when tapping",
        Value = true,
        Default = true,
        Callback = function(state) farm.ignoreInvisible = state end,
    })
    selBox:Toggle({
        Title = "Pick outermost model",
        Desc = "Off = the model directly around the part you tap",
        Value = false,
        Default = false,
        Callback = function(state) farm.outermost = state end,
    })
    selBox:Dropdown({
        Title = "Select-all match",
        Values = MATCH_OPTIONS,
        Value = MATCH_OPTIONS[1],
        Callback = function(opt)
            local label = optLabel(opt)
            if label and table.find(MATCH_OPTIONS, label) then farm.match = label end
        end,
    })
    selBox:Input({
        Title = "Select-all range (studs, 0 = whole map)",
        Value = "0",
        Placeholder = "0",
        Callback = function(text)
            local n = tonumber(text)
            if n and n >= 0 then farm.similarRange = n end
        end,
    })
    selBox:Input({
        Title = "Select-all max count",
        Value = "200",
        Placeholder = "200",
        Callback = function(text)
            local n = tonumber(text)
            if n and n >= 1 then farm.similarMax = math.floor(n) end
        end,
    })
    selBox:Button({
        Title = "Clear all selections",
        Callback = function() selClear() end,
    })

    local farmBox = group(Tab_Farm, "Farm", true)
    farm.toggle = farmBox:Toggle({
        Title = "Start farm",
        Desc = "Walks to each selected target and fires what's on it",
        Value = false,
        Default = false,
        Callback = function(state)
            if state then startFarm() else stopFarm() end
        end,
    })
    farmBox:Toggle({
        Title = "Repeat forever",
        Value = true,
        Default = true,
        Callback = function(state) farm.loop = state end,
    })
    farmBox:Toggle({
        Title = "Visit nearest first",
        Value = true,
        Default = true,
        Callback = function(state) farm.sortNearest = state end,
    })
    farmBox:Input({
        Title = "Stop distance (studs)",
        Desc = "How close to get before firing",
        Value = "6",
        Placeholder = "6",
        Callback = function(text)
            local n = tonumber(text)
            if n and n >= 1 then farm.stopDist = n end
        end,
    })
    farmBox:Input({
        Title = "Delay after each target (seconds)",
        Desc = string.format("%s to %s", MIN_INTERVAL, MAX_INTERVAL),
        Value = "1",
        Placeholder = "0.1 - 1000",
        Callback = function(text)
            local n = parseInterval(text)
            if n then farm.delayAfter = n end
        end,
    })
    farmBox:Toggle({
        Title = "Fire proximity prompts",
        Value = true,
        Default = true,
        Callback = function(state) farm.firePrompts = state end,
    })
    farmBox:Toggle({
        Title = "Fire click detectors",
        Value = true,
        Default = true,
        Callback = function(state) farm.fireClicks = state end,
    })
    farmBox:Toggle({
        Title = "Fire touch interests",
        Value = false,
        Default = false,
        Callback = function(state) farm.fireTouch = state end,
    })
    farmBox:Toggle({
        Title = "Walk straight at it if no path found",
        Value = true,
        Default = true,
        Callback = function(state) farm.fallbackDirect = state end,
    })
    farmBox:Button({
        Title = "Fire at selected now (no walking)",
        Callback = function()
            for _, inst in ipairs(sel.order) do
                if inst.Parent then fireAt(inst) end
            end
        end,
    })

    task.spawn(function()
        while not destroyed do
            for i = #sel.order, 1, -1 do
                local inst = sel.order[i]
                if not inst.Parent or not inst:IsDescendantOf(workspace) then selRemove(inst) end
            end

            local parts, models = 0, 0
            local root = getRoot()
            local lines = {}
            for i, inst in ipairs(sel.order) do
                if inst:IsA("Model") then models += 1 else parts += 1 end
                if i <= 10 then
                    local p = targetPos(inst)
                    local d = (root and p) and string.format("%.0fm", (p - root.Position).Magnitude) or "?"
                    lines[#lines + 1] = string.format("[%s] %s  %s", inst:IsA("Model") and "M" or "P", inst.Name, d)
                end
            end
            if #sel.order > 10 then
                lines[#lines + 1] = string.format("... and %d more", #sel.order - 10)
            end

            local hum = getHum()
            local jh = hum and string.format("%.1f studs", jumpHeightOf(hum)) or "?"
            local mode = farm.toolMode or (farm.selectOn and farm.mode) or nil
            pcall(function()
                farmStatus:SetDesc(string.format(
                    "State: %s\nSelect: %s\nSelected: %d parts, %d models\nJump height: %s",
                    farm.state, mode or "off", parts, models, jh
                ))
                farmList:SetDesc(#lines > 0 and table.concat(lines, "\n") or "(none)")
            end)
            task.wait(1)
        end
    end)
end

----------------------------------------------------------------------
-- Scan workspace + keep it updated
----------------------------------------------------------------------
local function consider(d)
    local ok, cn = pcall(function() return d.ClassName end)
    if not ok then return end
    local reg = registries[cn]
    if reg then reg.add(d) end
end

task.spawn(function()
    local n = 0
    for _, d in ipairs(workspace:GetDescendants()) do
        if destroyed then return end
        consider(d)
        n += 1
        if n % 1500 == 0 then task.wait() end
    end
    for _, S in ipairs(detectorTabs) do pcall(S.rebuildList) end
end)

table.insert(connections, workspace.DescendantAdded:Connect(consider))
table.insert(connections, workspace.DescendantRemoving:Connect(function(d)
    local ok, cn = pcall(function() return d.ClassName end)
    if not ok then return end
    local reg = registries[cn]
    if reg then reg.remove(d) end
end))

----------------------------------------------------------------------
-- Control tab
----------------------------------------------------------------------
local statusPara = Tab_Control:Paragraph({
    Title = "Remote spy status",
    Desc = "Remotes seen: 0  |  Loops running: 0",
})

Tab_Control:Toggle({
    Title = "Log remote calls",
    Desc = "Turn off to stop capturing new calls",
    Value = true,
    Default = true,
    Callback = function(state)
        logging = state
    end,
})

Tab_Control:Button({
    Title = "Stop ALL loops",
    Desc = "Remotes, click detectors, touch detectors, prompts",
    Callback = function()
        for _, fn in ipairs(stopCallbacks) do pcall(fn) end
    end,
})

Tab_Control:Button({
    Title = "Destroy script",
    Callback = function()
        getgenv().__MobileRemoteSpy.Destroy()
    end,
})

----------------------------------------------------------------------
-- Background loops
----------------------------------------------------------------------
task.spawn(function()
    local lastRefresh = 0
    while not destroyed do
        local built = 0
        while #pendingUI > 0 and built < 3 do
            local e = table.remove(pendingUI, 1)
            local ok, err = pcall(buildRemoteUI, e)
            if not ok then warn("[RemoteSpy] UI error:", err) end
            built += 1
        end

        if os.clock() - lastRefresh > 0.5 then
            lastRefresh = os.clock()
            local running = 0
            for _, e in ipairs(order) do
                if e.running then running += 1 end
                if e.dirty and e.para then
                    e.dirty = false
                    pcall(function() e.para:SetDesc(describe(e)) end)
                    if e.sec then
                        pcall(function() e.sec:SetDesc(string.format("Calls: %d", e.calls)) end)
                    end
                end
            end
            pcall(function()
                statusPara:SetDesc(string.format("Remotes seen: %d  |  Loops running: %d", #order, running))
            end)
        end
        task.wait(0.1)
    end
end)

task.spawn(function()
    while not destroyed do
        for _, S in ipairs(detectorTabs) do
            pcall(S.refreshUI)
        end
        task.wait(1)
    end
end)

----------------------------------------------------------------------
-- Cleanup + startup notices
----------------------------------------------------------------------
getgenv().__MobileRemoteSpy = {
    Destroy = function()
        destroyed = true
        logging = false
        for _, fn in ipairs(stopCallbacks) do pcall(fn) end
        for _, fn in ipairs(cleanupCallbacks) do pcall(fn) end
        for _, c in ipairs(connections) do pcall(function() c:Disconnect() end) end
        for _, S in ipairs(detectorTabs) do
            for _, item in pairs(S.items) do
                if item.conn then pcall(function() item.conn:Disconnect() end) end
            end
        end
        pcall(function() Window:Destroy() end)
        getgenv().__MobileRemoteSpy = nil
    end,
}

local missing = {}
for _, fname in ipairs({ "fireclickdetector", "firetouchinterest", "fireproximityprompt" }) do
    if not getgenv()[fname] then table.insert(missing, fname) end
end

pcall(function()
    if #missing > 0 then
        WindUI:Notify({
            Title = "Missing executor functions",
            Content = table.concat(missing, ", ") .. " (those tabs won't fire)",
            Duration = 6,
        })
    else
        WindUI:Notify({
            Title = "Loaded",
            Content = "Remotes appear in the Remotes tab as you play",
            Duration = 4,
        })
    end
end)
