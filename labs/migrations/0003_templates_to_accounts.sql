-- Templates are kept in the account, for every project of its owner's to start
-- from. Those that projects hold move to their owners. This is the one time
-- Labs writes a table of the API's, whose migrations have run by now: taking
-- them from the one place and putting them in the other is one transaction, so
-- none is lost. Somebody may come out over the limit; that only stops new ones.
DO $$
DECLARE
    t record;
    label text;
    n integer;
BEGIN
    FOR t IN
        SELECT * FROM (
            -- a copy of a project brought copies of its templates, which are one here
            SELECT DISTINCT ON (owner, kind, lang, name, code) * FROM (
                SELECT p.owner_id AS owner, p.created_at, e.at,
                       e.x->>'kind' AS kind, e.x->>'lang' AS lang, e.x->>'code' AS code,
                       left(btrim(regexp_replace(e.x->>'name', '\s+', ' ', 'g')), 60) AS name,
                       left(btrim(regexp_replace(coalesce(e.x->>'about', ''), '\s+', ' ', 'g')), 140) AS about
                FROM labs.projects p
                JOIN public.users u ON u.id = p.owner_id
                CROSS JOIN LATERAL jsonb_array_elements(p.doc->'templates') WITH ORDINALITY AS e(x, at)
                WHERE p.doc ? 'templates'
            ) held
            ORDER BY owner, kind, lang, name, code, created_at, at
        ) once
        ORDER BY created_at, at
    LOOP
        label := t.name;
        n := 1;
        WHILE EXISTS (
            SELECT 1 FROM public.code_templates c
            WHERE c.user_id = t.owner AND c.kind = t.kind AND c.language = t.lang AND lower(c.name) = lower(label)
        ) LOOP
            n := n + 1;
            label := left(t.name, 60 - length(n::text) - 3) || ' (' || n || ')';
        END LOOP;
        INSERT INTO public.code_templates (user_id, kind, language, name, about, source)
        VALUES (t.owner, t.kind, t.lang, label, t.about, t.code);
    END LOOP;
END $$;

UPDATE labs.projects SET doc = doc - 'templates' WHERE doc ? 'templates';
