# Camera vertical look fix

All player-controlled camera drag paths use the shared `lookInvertY` setting. The default is now conventional: dragging upward looks upward. The Settings > Invert vertical look option reverses that direction when enabled.

Regression coverage: `tests/unit/lookMath.test.ts`.
