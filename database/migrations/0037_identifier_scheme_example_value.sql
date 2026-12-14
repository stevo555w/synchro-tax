ALTER TABLE public.identifier_schemes
  ADD COLUMN example_value text;

UPDATE public.identifier_schemes
   SET example_value = CASE code
     WHEN 'cm_niu' THEN 'M000000000000X'
     WHEN 'ohada_rccm' THEN 'RC/EXEMPLE/2026/B/000000'
   END
 WHERE example_value IS NULL
   AND code IN ('cm_niu', 'ohada_rccm');

COMMENT ON COLUMN public.identifier_schemes.example_value IS
  'Exemple fictif de valeur pour illustrer le format attendu. Ne pas renseigner de donnée personnelle réelle.';
