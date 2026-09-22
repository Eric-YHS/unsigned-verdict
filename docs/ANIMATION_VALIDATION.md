# Animated presentation validation

Base: `6432ecc8a031a6139ee5a990f6d83c527b6595e3`.

Integration run: https://github.com/Eric-YHS/unsigned-verdict/actions/runs/35690822137

| Suite | Actual result |
| --- | --- |
| JavaScript check / build | 39 modules / passed |
| Node.js 22.16.0 | 195/195 |
| normal | 22 passed / 2 mode-specific skips |
| bridge | 19 passed / 5 mode-specific skips |
| animated-normal | 11 passed / 1 mode-specific skips |
| animated-bridge | 11 passed / 1 mode-specific skips |

24 retained reading scenarios and 12 distinct animated scenarios are covered across the appropriate normal/bridge modes.
All gameplay regressions, source-integrity and clean-working-tree checks ran on the complete pinned repository.
No production deployment, player data, live model calls, font files, or importer in this candidate.
Local layout probes are not substituted for this real API/browser validation.
