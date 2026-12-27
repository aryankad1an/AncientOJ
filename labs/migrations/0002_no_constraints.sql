-- Limits are written in the input format. What older projects declared as
-- ranges, sums and facts, and printed as constraints, goes.
UPDATE labs.projects SET doc = doc - 'bounds' - 'sums' - 'facts';
