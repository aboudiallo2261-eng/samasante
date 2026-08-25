-- Calendrier vaccinal — CONTENU PROVISOIRE.
--
-- ATTENTION. Ces lignes ne font pas autorite. Le cahier des charges est
-- formel (section 7.8) : le contenu de cette table doit etre cale sur le
-- calendrier du Programme Elargi de Vaccination en vigueur au Senegal,
-- obtenu aupres du Ministere de la Sante et NON d'une source secondaire.
-- C'est le point 2 de la liste des verifications externes.
--
-- Elles sont chargees ici pour que le mecanisme soit demontrable, et
-- marquees source = 'provisoire' pour que l'interface le dise a l'ecran.
-- Le jour ou le calendrier officiel arrive, on remplace des lignes en base :
-- aucune ligne de code ne bouge. C'est tout l'interet d'une table de regles.

DELETE FROM vaccine_rules;

INSERT INTO vaccine_rules
  (program, vaccine_code, dose_number, target_days, window_min_days, window_max_days,
   reference_point, label_fr, label_wo, source) VALUES
  ('pev_enfant','BCG',   1,   0,   0,  28, 'naissance', 'BCG a la naissance',        NULL, 'provisoire'),
  ('pev_enfant','VPO',   0,   0,   0,  14, 'naissance', 'Polio, dose de naissance',  NULL, 'provisoire'),
  ('pev_enfant','PENTA', 1,  42,  42,  70, 'naissance', 'Pentavalent 1',             NULL, 'provisoire'),
  ('pev_enfant','VPO',   1,  42,  42,  70, 'naissance', 'Polio 1',                   NULL, 'provisoire'),
  ('pev_enfant','PENTA', 2,  70,  70,  98, 'naissance', 'Pentavalent 2',             NULL, 'provisoire'),
  ('pev_enfant','VPO',   2,  70,  70,  98, 'naissance', 'Polio 2',                   NULL, 'provisoire'),
  ('pev_enfant','PENTA', 3,  98,  98, 140, 'naissance', 'Pentavalent 3',             NULL, 'provisoire'),
  ('pev_enfant','VPO',   3,  98,  98, 140, 'naissance', 'Polio 3',                   NULL, 'provisoire'),
  ('pev_enfant','VAR',   1, 270, 270, 330, 'naissance', 'Rougeole 1',                NULL, 'provisoire'),
  ('pev_enfant','VAR',   2, 450, 450, 540, 'naissance', 'Rougeole 2',                NULL, 'provisoire'),
  ('cpn_mere',  'VAT',   1,  90,  90, 180, 'lmp',       'Antitetanique 1',           NULL, 'provisoire'),
  ('cpn_mere',  'VAT',   2, 118, 118, 210, 'lmp',       'Antitetanique 2',           NULL, 'provisoire');
