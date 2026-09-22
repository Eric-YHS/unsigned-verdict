# Day 2 integration validation

Base: `fae5283dfec64a8f41ed0c487b0c8adb5f6fceca` (PR #2 original prototype commit preserved).

Run: https://github.com/Eric-YHS/unsigned-verdict/actions/runs/35682921778

The runner checked the complete transfer and every modified file before and after tests.
The clean candidate is committed only after all steps succeed; no importer is included.

| Suite | Actual result |
| --- | --- |
| npm run check / build | passed |
| Node.js 22.16.0 | 161/161, zero failed |
| normal | 22 passed / 2 mode-specific skips |
| bridge | 19 passed / 5 mode-specific skips |

The 24 distinct browser cases are covered across the two applicable modes.
No production deployment, real-model calls, player saves, font files, or credentials included.
The user's external 651-assertion probe scripts were unavailable; these are repository regression tests.
