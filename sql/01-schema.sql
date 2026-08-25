-- SamaSante - schema du prototype (section 4.1)
-- 11 tables. PostgreSQL standard uniquement : aucune fonction propriétaire (NF-07).
-- gen_random_uuid() est dans le coeur de PostgreSQL depuis la version 13,
-- l'extension pgcrypto n'est donc pas nécessaire.

-- Le schema doit rester rejouable a l'identique : `npm run db:reset` tourne
-- avant chaque repetition. Toute table ajoutee plus bas doit figurer ici.
DROP TABLE IF EXISTS audit_logs, messages, access_sessions, appointments,
                     clinical_events, pregnancies, patient_clinic_links,
                     patient_phones, ussd_sessions, vaccine_rules, children,
                     relais_links,
                     patients, health_workers, clinics CASCADE;

CREATE TABLE clinics (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code          TEXT UNIQUE NOT NULL,
    name          TEXT NOT NULL,
    type          TEXT NOT NULL,
    district      TEXT,
    phone         TEXT
);

CREATE TABLE health_workers (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id     UUID NOT NULL REFERENCES clinics(id),
    matricule     TEXT UNIQUE NOT NULL,
    full_name     TEXT NOT NULL,
    role          TEXT NOT NULL
);

CREATE TABLE patients (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_code       TEXT UNIQUE NOT NULL,
    first_name         TEXT NOT NULL,
    last_name          TEXT NOT NULL,
    birth_date         DATE,
    village            TEXT,
    primary_phone      TEXT,
    blood_group        TEXT,
    blood_group_source TEXT,           -- labo | declare
    blood_group_date   DATE,
    blood_group_clinic TEXT,
    allergies          TEXT,
    is_provisional     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE patient_phones (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id    UUID NOT NULL REFERENCES patients(id),
    phone         TEXT NOT NULL,
    owner_type    TEXT NOT NULL,
    is_primary    BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_patient_phones_phone ON patient_phones(phone);

CREATE TABLE patient_clinic_links (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id    UUID NOT NULL REFERENCES patients(id),
    clinic_id     UUID NOT NULL REFERENCES clinics(id),
    link_type     TEXT NOT NULL,       -- principale | secondaire
    status        TEXT NOT NULL,       -- active | terminee
    started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at      TIMESTAMPTZ
);

CREATE TABLE pregnancies (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id         UUID NOT NULL REFERENCES patients(id),
    lmp_date           DATE,
    estimated_due_date DATE NOT NULL,
    gravidity          INTEGER,
    parity             INTEGER,
    risk_factors       TEXT[],
    status             TEXT NOT NULL DEFAULT 'en_cours'
);

CREATE TABLE clinical_events (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id    UUID NOT NULL REFERENCES patients(id),
    pregnancy_id  UUID REFERENCES pregnancies(id),
    event_type    TEXT NOT NULL,
    payload       JSONB NOT NULL,
    occurred_at   TIMESTAMPTZ NOT NULL,
    clinic_id     UUID NOT NULL REFERENCES clinics(id),
    worker_id     UUID NOT NULL REFERENCES health_workers(id),
    prev_hash     TEXT,
    event_hash    TEXT NOT NULL,
    recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_events_patient ON clinical_events(patient_id, occurred_at DESC);

-- RG-02 : aucun UPDATE ni DELETE sur le journal clinique.
-- Une correction est un evenement supplementaire, jamais une modification.
CREATE RULE no_update_events AS ON UPDATE TO clinical_events DO INSTEAD NOTHING;
CREATE RULE no_delete_events AS ON DELETE TO clinical_events DO INSTEAD NOTHING;

CREATE TABLE appointments (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id       UUID NOT NULL REFERENCES patients(id),
    clinic_id        UUID NOT NULL REFERENCES clinics(id),
    appointment_type TEXT NOT NULL,
    scheduled_at     TIMESTAMPTZ NOT NULL,
    status           TEXT NOT NULL DEFAULT 'planifie'
);

CREATE INDEX idx_appointments_date ON appointments(scheduled_at, status);

CREATE TABLE access_sessions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id    UUID NOT NULL REFERENCES patients(id),
    clinic_id     UUID NOT NULL REFERENCES clinics(id),
    worker_id     UUID NOT NULL REFERENCES health_workers(id),
    access_type   TEXT NOT NULL,       -- consentement | urgence
    scope         TEXT NOT NULL,       -- episode_de_soin | fiche_urgence
    reason        TEXT NOT NULL,
    otp_code      TEXT,
    otp_attempts  INTEGER NOT NULL DEFAULT 0,
    status        TEXT NOT NULL,       -- en_attente | active | expiree | refusee
    granted_at    TIMESTAMPTZ,
    expires_at    TIMESTAMPTZ NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_access_sessions_patient ON access_sessions(patient_id, status);

-- Remplace la passerelle SMS : un SMS envoye est une ligne inseree.
CREATE TABLE messages (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone         TEXT NOT NULL,
    body          TEXT NOT NULL,
    template      TEXT,
    sent_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_messages_phone ON messages(phone, sent_at DESC);

CREATE TABLE audit_logs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id    UUID REFERENCES patients(id),
    clinic_id     UUID REFERENCES clinics(id),
    worker_id     UUID REFERENCES health_workers(id),
    action        TEXT NOT NULL,
    severity      TEXT NOT NULL DEFAULT 'normal',  -- normal | urgence
    detail        JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_patient ON audit_logs(patient_id, created_at DESC);
CREATE INDEX idx_audit_urgence ON audit_logs(severity, created_at DESC);

-- ===========================================================================
-- ETAPE A — Completion du modele vers le cahier des charges complet (section 7)
--
-- Le prototype tenait en 11 tables. Le cahier des charges en decrit 14, des
-- sections 7.1 a 7.12. Cette partie ajoute les trois manquantes, enrichit la
-- table des messages en table de notifications, et complete les colonnes.
-- ===========================================================================

-- --- Colonnes manquantes sur les tables existantes -------------------------

ALTER TABLE clinics
  ADD COLUMN latitude   NUMERIC(9,6),
  ADD COLUMN longitude  NUMERIC(9,6),
  ADD COLUMN is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE health_workers
  ADD COLUMN phone         TEXT,
  ADD COLUMN password_hash TEXT,            -- bcrypt, cout 12
  ADD COLUMN is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN created_at    TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE patients
  ADD COLUMN birth_year_approx  INTEGER,    -- si date inconnue, frequent en rural
  ADD COLUMN sex                CHAR(1) NOT NULL DEFAULT 'F',
  ADD COLUMN commune            TEXT,
  ADD COLUMN district           TEXT,
  ADD COLUMN phone_owner        TEXT,       -- elle_meme, mari, belle_mere, voisin, relais
  ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'fr',  -- fr, wo
  ADD COLUMN is_deceased        BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN merged_into        UUID REFERENCES patients(id),
  ADD COLUMN created_by_clinic  UUID REFERENCES clinics(id);

ALTER TABLE patient_phones
  ADD COLUMN verified_at TIMESTAMPTZ,
  ADD COLUMN created_at  TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE patient_clinic_links
  ADD COLUMN reason TEXT;

ALTER TABLE pregnancies
  ADD COLUMN risk_level       TEXT DEFAULT 'standard',  -- standard, eleve
  ADD COLUMN outcome_date     DATE,
  ADD COLUMN opened_by_clinic UUID REFERENCES clinics(id),
  ADD COLUMN created_at       TIMESTAMPTZ NOT NULL DEFAULT now();

-- child_id relie un evenement a l'enfant ; corrects_event porte les corrections
-- (RG-02 : une correction est un evenement de plus, jamais une modification).
ALTER TABLE clinical_events
  ADD COLUMN child_id       UUID,
  ADD COLUMN corrects_event UUID REFERENCES clinical_events(id),
  ADD COLUMN synced_at      TIMESTAMPTZ;

ALTER TABLE access_sessions
  ADD COLUMN otp_verified_at TIMESTAMPTZ;

ALTER TABLE audit_logs
  ADD COLUMN session_id UUID REFERENCES access_sessions(id),
  ADD COLUMN ip_address TEXT;

-- --- 7.7 Enfants -----------------------------------------------------------
--
-- L'enfant n'est pas une annexe du dossier de sa mere : c'est un dossier
-- patient a part entiere, avec son propre code, relie a elle par cette table.
-- Apres la naissance, la grossesse se clot et l'enfant poursuit sa vie avec
-- son identifiant propre. Aucun cas particulier dans le reste du modele.

CREATE TABLE children (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id     UUID NOT NULL REFERENCES patients(id),  -- dossier propre de l'enfant
    mother_id      UUID NOT NULL REFERENCES patients(id),
    pregnancy_id   UUID REFERENCES pregnancies(id),
    birth_date     DATE NOT NULL,
    birth_weight_g INTEGER,
    birth_place    UUID REFERENCES clinics(id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_children_mother ON children(mother_id);
CREATE UNIQUE INDEX idx_children_patient ON children(patient_id);

ALTER TABLE clinical_events
  ADD CONSTRAINT fk_events_child FOREIGN KEY (child_id) REFERENCES children(id);

-- --- 7.8 Calendrier vaccinal parametrable ----------------------------------
--
-- Le calendrier n'est JAMAIS ecrit dans le code. C'est une table de regles
-- modifiable, parce que le calendrier du Programme Elargi de Vaccination
-- evolue. Son contenu doit etre cale sur le PEV en vigueur, obtenu aupres du
-- Ministere de la Sante et non d'une source secondaire.

CREATE TABLE vaccine_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    program         TEXT NOT NULL,      -- pev_enfant, cpn_mere
    vaccine_code    TEXT NOT NULL,      -- BCG, VPO, PENTA, VAR, VAT
    dose_number     INTEGER NOT NULL,
    target_days     INTEGER NOT NULL,   -- jours apres la reference
    window_min_days INTEGER NOT NULL,
    window_max_days INTEGER NOT NULL,
    reference_point TEXT NOT NULL,      -- naissance, lmp
    label_fr        TEXT NOT NULL,
    label_wo        TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_vaccine_rules_prog ON vaccine_rules(program, is_active);

-- --- 7.10 Notifications ----------------------------------------------------
--
-- Remplace la table messages du prototype, qui ne portait que le corps et le
-- numero. Le prototype continue d'y inserer ses SMS ; les colonnes en plus
-- servent l'ordonnanceur de rappels et le suivi de distribution.

ALTER TABLE messages
  ADD COLUMN patient_id      UUID REFERENCES patients(id),
  ADD COLUMN appointment_id  UUID REFERENCES appointments(id),
  ADD COLUMN recipient_type  TEXT NOT NULL DEFAULT 'patiente',  -- patiente, relais, clinique
  ADD COLUMN channel         TEXT NOT NULL DEFAULT 'sms',       -- sms, push
  ADD COLUMN language        TEXT NOT NULL DEFAULT 'fr',
  ADD COLUMN scheduled_for   TIMESTAMPTZ,
  ADD COLUMN status          TEXT NOT NULL DEFAULT 'envoye',    -- en_attente, envoye, echec
  ADD COLUMN provider_ref    TEXT,
  ADD COLUMN created_at      TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX idx_messages_statut ON messages(status, scheduled_for);

-- --- 7.12 Sessions USSD ----------------------------------------------------
--
-- Le prototype porte l'etat de la session dans la saisie cumulee, comme le
-- fait un agregateur. Cette table permet de la persister cote serveur quand
-- la passerelle reelle prendra le relais.

CREATE TABLE ussd_sessions (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_ref  TEXT NOT NULL,       -- fourni par l'agregateur
    phone        TEXT NOT NULL,
    patient_id   UUID REFERENCES patients(id),
    current_menu TEXT NOT NULL DEFAULT 'accueil',
    context      JSONB NOT NULL DEFAULT '{}',
    language     TEXT NOT NULL DEFAULT 'fr',
    started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at     TIMESTAMPTZ
);

CREATE INDEX idx_ussd_sessions_ref ON ussd_sessions(session_ref);

-- --- Provenance du calendrier vaccinal -------------------------------------
--
-- Extension au modele du cahier des charges. Une table de reference medicale
-- sans provenance est une table qu'on ne peut pas auditer : il faut pouvoir
-- dire d'ou vient chaque ligne et si elle a ete validee.
ALTER TABLE vaccine_rules
  ADD COLUMN source        TEXT NOT NULL DEFAULT 'provisoire',
  ADD COLUMN validated_at  DATE,
  ADD COLUMN validated_by  TEXT;

-- ===========================================================================
-- ETAPE G — Le relais communautaire (F-31 a F-34)
--
-- Extension au modele du cahier des charges, qui decrit le role dans le
-- tableau des acteurs mais ne donne pas sa table. Le relais — la Bajenu Gox —
-- suit un groupe de femmes de son village, recoit les alertes a leur place,
-- et signale celles qu'on ne voit plus.
--
-- Le document est net sur son importance : « c'est le canal reel
-- d'accompagnement des femmes enceintes au Senegal. Il constitue le levier
-- d'adoption le plus solide du projet. »
-- ===========================================================================

CREATE TABLE relais_links (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    relais_id  UUID NOT NULL REFERENCES health_workers(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    village    TEXT,
    status     TEXT NOT NULL DEFAULT 'actif',   -- actif | termine
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at   TIMESTAMPTZ
);

CREATE INDEX idx_relais_links_relais ON relais_links(relais_id, status);

-- Une patiente n'est rattachee qu'une fois a un meme relais.
CREATE UNIQUE INDEX idx_relais_links_unique
  ON relais_links(relais_id, patient_id) WHERE status = 'actif';
