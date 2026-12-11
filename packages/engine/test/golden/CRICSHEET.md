# Cricsheet data

Files named `cricsheet-*.json` in this folder are derived from ball-by-ball data published by
[Cricsheet](https://cricsheet.org/) and are used under the
[Open Data Commons Attribution License (ODC-By) v1.0](https://opendatacommons.org/licenses/by/1-0/).
Each file's `source` field gives the Cricsheet match id. The season files in `seasons/` are
derived from the same data (one `source` per match), with published tables credited in each file.

Regenerate or add cases with `pnpm golden:import add <match.json>` (see docs/testing.md).
