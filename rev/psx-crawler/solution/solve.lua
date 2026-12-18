-- one breakpoint hit = one byte (v4)
local SECRET = "3cd5e8fbfabe0f57379ee548673363af"
local RET = 0x80014440

if _G.__inject_bp then
	pcall(function()
		_G.__inject_bp:remove()
	end)
	_G.__inject_bp = nil
end

local bytes = {}
for i = 1, #SECRET, 2 do
	bytes[#bytes + 1] = tonumber(SECRET:sub(i, i + 1), 16)
end
assert(#bytes == 16)

local n = 0
local hits = 0 -- total hits, including ones after we finished

function inject_reset()
	n = 0
	hits = 0
	print("[inject] reset")
end
function inject_status()
	print(string.format("[inject] %d/16 injected, %d total hits", n, hits))
end

-- dump raw words after the return address, to see what the caller does with $v0
function inject_dump(count)
	local mem = PCSX.getMemPtr()
	local base = bit.band(RET, 0x1fffff)
	for i = 0, (count or 16) - 1 do
		local a = base + i * 4
		local w = mem[a] + mem[a + 1] * 0x100 + mem[a + 2] * 0x10000 + mem[a + 3] * 0x1000000
		print(string.format("%08x: %08x", RET + i * 4, w))
	end
end

local function on_return()
	hits = hits + 1
	if n >= 16 then
		return true
	end
	local regs = PCSX.getRegisters()
	n = n + 1
	local old = bit.band(regs.GPR.n.v0, 0xff)
	regs.GPR.n.v0 = bytes[n]
	print(string.format("[inject] hit %3d -> byte %2d/16: $v0 0x%02x -> 0x%02x", hits, n, old, bytes[n]))
	return true
end

_G.__inject_bp = PCSX.addBreakpoint(RET, "Exec", 4, "inject", on_return)
print("[inject] armed. inject_status(), inject_reset(), inject_dump(24)")
