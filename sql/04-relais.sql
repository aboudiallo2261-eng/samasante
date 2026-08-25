-- Relais communautaire de demonstration (etape G).
--
-- Bineta NDIAYE est Bajenu Gox a Ndiaganiao. Elle suit Aicha et Fatou, qui
-- vivent dans son village. C'est elle qui recoit les alertes a leur place et
-- qui signale celles qu'on ne voit plus.

INSERT INTO health_workers (id, clinic_id, matricule, full_name, role, phone) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111',
   'REL-003','Bineta NDIAYE','relais','778889900');

INSERT INTO relais_links (relais_id, patient_id, village) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000006','bbbbbbbb-0000-0000-0000-000000000001','Ndiaganiao'),
  ('aaaaaaaa-0000-0000-0000-000000000006','bbbbbbbb-0000-0000-0000-000000000002','Ndiaganiao');
