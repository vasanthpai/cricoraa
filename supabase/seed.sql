-- Local and staging seed data. Never run against production.
-- Keep format_presets in sync with packages/schema/src/presets.ts
-- (packages/schema/src/seed-sync.test.ts fails CI if they drift).

insert into public.format_presets (key, name, conditions, sort_order) values
  ('t10', 'T10', '{
    "schemaVersion": 1, "name": "T10", "oversPerInnings": 10, "ballsPerOver": 6,
    "playersPerSide": 11, "inningsPerSide": 1, "maxOversPerBowler": 2, "partOverCountsAsOver": true, "bowlersAllowedMore": [],
    "extras": {"wideRuns": 1, "noBallRuns": 1, "wideRebowled": true, "noBallRebowled": true, "freeHitOnNoBall": true},
    "lastManStanding": false,
    "newBatterFacesNextBall": false,
    "retirement": {"retireAtRuns": null, "retiredHurtCanReturn": true},
    "powerplays": [{"fromOver": 1, "toOver": 3}], "superOverOnTie": false, "tieDecidedBy": "rules",
    "superOver": {"wickets": 2, "overs": 1, "ifTiedAgain": "repeat", "maxSuperOvers": null, "sameBowlerAgain": false}
  }', 1),
  ('t20', 'T20', '{
    "schemaVersion": 1, "name": "T20", "oversPerInnings": 20, "ballsPerOver": 6,
    "playersPerSide": 11, "inningsPerSide": 1, "maxOversPerBowler": 4, "partOverCountsAsOver": true, "bowlersAllowedMore": [],
    "extras": {"wideRuns": 1, "noBallRuns": 1, "wideRebowled": true, "noBallRebowled": true, "freeHitOnNoBall": true},
    "lastManStanding": false,
    "newBatterFacesNextBall": false,
    "retirement": {"retireAtRuns": null, "retiredHurtCanReturn": true},
    "powerplays": [{"fromOver": 1, "toOver": 6}], "superOverOnTie": true, "tieDecidedBy": "rules",
    "superOver": {"wickets": 2, "overs": 1, "ifTiedAgain": "repeat", "maxSuperOvers": null, "sameBowlerAgain": false}
  }', 2),
  ('t8TennisBall', 'T8 tennis-ball', '{
    "schemaVersion": 1, "name": "T8 tennis-ball", "oversPerInnings": 8, "ballsPerOver": 6,
    "playersPerSide": 8, "inningsPerSide": 1, "maxOversPerBowler": 2, "partOverCountsAsOver": true, "bowlersAllowedMore": [],
    "extras": {"wideRuns": 1, "noBallRuns": 1, "wideRebowled": true, "noBallRebowled": true, "freeHitOnNoBall": true},
    "lastManStanding": false,
    "newBatterFacesNextBall": false,
    "retirement": {"retireAtRuns": 30, "retiredHurtCanReturn": true},
    "powerplays": [], "superOverOnTie": false, "tieDecidedBy": "rules",
    "superOver": {"wickets": 2, "overs": 1, "ifTiedAgain": "repeat", "maxSuperOvers": null, "sameBowlerAgain": false}
  }', 3),
  ('box6', 'Box cricket 6-a-side', '{
    "schemaVersion": 1, "name": "Box cricket 6-a-side", "oversPerInnings": 6, "ballsPerOver": 6,
    "playersPerSide": 6, "inningsPerSide": 1, "maxOversPerBowler": 1, "partOverCountsAsOver": true, "bowlersAllowedMore": [],
    "extras": {"wideRuns": 1, "noBallRuns": 1, "wideRebowled": true, "noBallRebowled": true, "freeHitOnNoBall": true},
    "lastManStanding": true,
    "newBatterFacesNextBall": false,
    "retirement": {"retireAtRuns": 25, "retiredHurtCanReturn": true},
    "powerplays": [], "superOverOnTie": false, "tieDecidedBy": "rules",
    "superOver": {"wickets": 2, "overs": 1, "ifTiedAgain": "repeat", "maxSuperOvers": null, "sameBowlerAgain": false}
  }', 4)
on conflict (key) do update set conditions = excluded.conditions, name = excluded.name;
