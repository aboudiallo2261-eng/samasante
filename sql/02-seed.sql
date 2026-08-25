-- SamaSante - jeu de donnees de demonstration (section 4.2)
-- Donnees manifestement fictives, a annoncer comme telles au jury.
--
-- Les dates sont RELATIVES a la date d'execution du seed. Consequence :
-- Aicha est a 28 SA le jour de la demonstration, quelle que soit la date
-- a laquelle on recharge le jeu de donnees. Un seed a dates fixes derive
-- d'une semaine par semaine ecoulee et finit par contredire le script.
--
-- Les evenements cliniques historiques ne sont PAS inseres ici : ils sont
-- crees par api/reset.js, qui les fait passer par la meme fonction de
-- chainage SHA-256 que l'API. La chaine d'empreintes est donc authentique
-- des le premier evenement, et verifiable devant le jury.

TRUNCATE audit_logs, messages, access_sessions, appointments,
         clinical_events, pregnancies, patient_clinic_links,
         patient_phones, patients, health_workers, clinics CASCADE;

INSERT INTO clinics (id, code, name, type, district, phone) VALUES
  ('11111111-1111-1111-1111-111111111111','CS-NDIA','CS Ndiaganiao','centre','Mbour','33 957 12 04'),
  ('22222222-2222-2222-2222-222222222222','CS-MBOUR','CS Mbour','centre','Mbour','33 957 88 30'),
  ('33333333-3333-3333-3333-333333333333','PS-JOAL','Poste de sante Joal','poste','Mbour','33 957 61 77');

INSERT INTO health_workers (id, clinic_id, matricule, full_name, role) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','SF-012','Awa NDIAYE','sage_femme'),
  ('aaaaaaaa-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','INF-008','Mamadou SECK','infirmier'),
  ('aaaaaaaa-0000-0000-0000-000000000002','22222222-2222-2222-2222-222222222222','INF-024','Ousmane FALL','infirmier'),
  ('aaaaaaaa-0000-0000-0000-000000000003','33333333-3333-3333-3333-333333333333','SF-031','Coumba BA','sage_femme'),
  ('aaaaaaaa-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','RES-001','Ndeye GUEYE','responsable');

-- Aicha : personnage principal des scenes 1 a 5.
-- Fatou  : partage le telephone du mari avec Aicha, ce qui declenche
--          l'ecran de desambiguisation USSD (RG-15).
-- Mariama: groupe sanguin declare et non verifie, contraste avec Aicha (RG-12).
INSERT INTO patients (id, patient_code, first_name, last_name, birth_date, village,
                      primary_phone, blood_group, blood_group_source, blood_group_date,
                      blood_group_clinic, allergies) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001','SS-7K4M-92','Aicha','DIOP',
   (CURRENT_DATE - INTERVAL '32 years 4 months')::date,'Ndiaganiao',
   '771234567','O+','labo',(CURRENT_DATE - INTERVAL '5 months')::date,'CS Ndiaganiao','penicilline'),

  ('bbbbbbbb-0000-0000-0000-000000000002','SS-3B8P-41','Fatou','DIOP',
   (CURRENT_DATE - INTERVAL '26 years 11 months')::date,'Ndiaganiao',
   '771234567',NULL,NULL,NULL,NULL,NULL),

  ('bbbbbbbb-0000-0000-0000-000000000003','SS-9T2R-07','Mariama','SARR',
   (CURRENT_DATE - INTERVAL '29 years 7 months')::date,'Joal',
   '775558899','A-','declare',NULL,NULL,NULL);

-- Le meme numero porte deux dossiers : c'est le telephone du mari.
INSERT INTO patient_phones (patient_id, phone, owner_type, is_primary) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001','771234567','mari',TRUE),
  ('bbbbbbbb-0000-0000-0000-000000000002','771234567','mari',TRUE),
  ('bbbbbbbb-0000-0000-0000-000000000003','775558899','elle_meme',TRUE);

INSERT INTO patient_clinic_links (patient_id, clinic_id, link_type, status) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','principale','active'),
  ('bbbbbbbb-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','principale','active'),
  ('bbbbbbbb-0000-0000-0000-000000000003','33333333-3333-3333-3333-333333333333','principale','active');

-- 28 SA = 196 jours depuis les dernieres regles. Terme prevu = LMP + 280 jours.
INSERT INTO pregnancies (id, patient_id, lmp_date, estimated_due_date, gravidity, parity, risk_factors) VALUES
  ('cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001',
   (CURRENT_DATE - INTERVAL '196 days')::date,
   (CURRENT_DATE - INTERVAL '196 days' + INTERVAL '280 days')::date,
   3, 2, ARRAY['cesarienne 2023']),

  ('cccccccc-0000-0000-0000-000000000002','bbbbbbbb-0000-0000-0000-000000000002',
   (CURRENT_DATE - INTERVAL '84 days')::date,
   (CURRENT_DATE - INTERVAL '84 days' + INTERVAL '280 days')::date,
   1, 0, NULL);

-- Rendez-vous a venir, utilise par la scene 2 (USSD) et la scene 3 (rappel SMS).
INSERT INTO appointments (patient_id, clinic_id, appointment_type, scheduled_at, status) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111',
   'cpn', (CURRENT_DATE + INTERVAL '34 days' + TIME '09:00')::timestamptz, 'planifie');
