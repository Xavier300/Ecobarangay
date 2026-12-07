-- Standardize account, schedule, announcement, and service-area labels on Zone 1 through Zone 6.
-- Letter-based Zone A-D data remains semantically compatible through normalized_zone().
CREATE OR REPLACE FUNCTION public.normalized_zone(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN value IS NULL THEN NULL
    WHEN lower(btrim(value)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?[a-f]$' THEN
      'zone ' || (ascii(substring(lower(btrim(value)) FROM '([a-f])$')) - 96)::text
    WHEN lower(btrim(value)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?[1-6]$' THEN
      'zone ' || substring(lower(btrim(value)) FROM '([1-6])$')
    ELSE lower(btrim(value))
  END
$$;
REVOKE ALL ON FUNCTION public.normalized_zone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalized_zone(text) TO authenticated, service_role;

DROP TABLE IF EXISTS zone_service_area_merge;
CREATE TEMP TABLE zone_service_area_merge AS
SELECT
  'Zone ' || CASE
    WHEN lower(btrim(zone)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?[a-f]$'
      THEN (ascii(substring(lower(btrim(zone)) FROM '([a-f])$')) - 96)::text
    ELSE substring(lower(btrim(zone)) FROM '([1-6])$')
  END AS zone,
  purok,
  bool_or(active) AS active
FROM public.service_areas
WHERE lower(btrim(zone)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?([a-f]|[1-6])$'
GROUP BY 1, purok;

DELETE FROM public.service_areas
WHERE lower(btrim(zone)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?([a-f]|[1-6])$';

INSERT INTO public.service_areas (zone, purok, active)
SELECT zone, purok, active FROM zone_service_area_merge
ON CONFLICT (zone, purok) DO UPDATE SET active = EXCLUDED.active;

DROP TABLE zone_service_area_merge;

INSERT INTO public.service_areas (zone, purok, active)
SELECT 'Zone ' || number, '', true
FROM generate_series(1, 6) AS number
ON CONFLICT (zone, purok) DO UPDATE SET active = true;

UPDATE public.profiles
SET zone = initcap(public.normalized_zone(zone))
WHERE public.normalized_zone(zone) ~ '^zone [1-6]$';

UPDATE public.schedules
SET zone = initcap(public.normalized_zone(zone))
WHERE public.normalized_zone(zone) ~ '^zone [1-6]$';

UPDATE public.announcements
SET audience = 'Zone:' || initcap(public.normalized_zone(substring(audience FROM 6)))
WHERE audience ILIKE 'Zone:%'
  AND public.normalized_zone(substring(audience FROM 6)) ~ '^zone [1-6]$';

UPDATE public.households
SET zone = initcap(public.normalized_zone(zone))
WHERE public.normalized_zone(zone) ~ '^zone [1-6]$';

UPDATE public.waste_entries
SET zone = initcap(public.normalized_zone(zone))
WHERE public.normalized_zone(zone) ~ '^zone [1-6]$';