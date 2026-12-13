-- Migration 006: Admin Weather Cancellation Mass Call support under unclear weather.
ALTER TABLE voice_campaigns ADD COLUMN IF NOT EXISTS campaign_kind TEXT NOT NULL DEFAULT 'ARRIVAL';
ALTER TABLE voice_campaigns ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_trigger_reason_check;
ALTER TABLE voice_campaigns ADD CONSTRAINT voice_campaigns_trigger_reason_check
  CHECK (trigger_reason IN ('ETA', 'GEOFENCE', 'MANUAL', 'WEATHER_UNCLEAR'));

ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_campaign_kind_check;
ALTER TABLE voice_campaigns ADD CONSTRAINT voice_campaigns_campaign_kind_check
  CHECK (campaign_kind IN ('ARRIVAL', 'WEATHER_CANCELLATION'));

ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_departure_id_stop_id_key;
ALTER TABLE voice_campaigns ADD CONSTRAINT voice_campaigns_departure_stop_kind_key
  UNIQUE (departure_id, stop_id, campaign_kind);

ALTER TABLE admin_alerts DROP CONSTRAINT IF EXISTS admin_alerts_alert_type_check;
ALTER TABLE admin_alerts ADD CONSTRAINT admin_alerts_alert_type_check
  CHECK (alert_type IN ('MISSING_GUIDE_30M', 'WEATHER_RISK', 'LEGACY_DEAD_LETTER', 'VOICE_RESPONSE', 'WEATHER_MASS_CALL'));

INSERT INTO voice_templates (id, language, key, text, version) VALUES
  ('22222222-2222-4222-8222-222222222211', 'en', 'weather_cancellation', 'Important TideWatch weather notice: Hello {{firstName}}, your {{tour}} trip has been cancelled due to unclear and unsafe weather ({{reason}}). Open your TideWatch pass to reschedule or claim a full refund in one tap. Press 1 to confirm you heard this notice, or 2 to request callback help.', 1),
  ('22222222-2222-4222-8222-222222222212', 'ml', 'weather_cancellation', 'പ്രധാന TideWatch കാലാവസ്ഥാ അറിയിപ്പ്: നമസ്കാരം {{firstName}}, അനിശ്ചിതവും സുരക്ഷിതമല്ലാത്തതുമായ കാലാവസ്ഥ ({{reason}}) കാരണം നിങ്ങളുടെ {{tour}} യാത്ര റദ്ദാക്കിയിരിക്കുന്നു. മറ്റൊരു സമയത്തേക്ക് മാറ്റാനോ റീഫണ്ടിനോ TideWatch തുറക്കുക. സ്ഥിരീകരിക്കാൻ 1 അമർത്തുക, സഹായത്തിനായി 2 അമർത്തുക.', 1),
  ('22222222-2222-4222-8222-222222222213', 'hi', 'weather_cancellation', 'महत्वपूर्ण TideWatch मौसम सूचना: नमस्ते {{firstName}}, अनिश्चित और असुरक्षित मौसम ({{reason}}) के कारण आपकी {{tour}} यात्रा रद्द कर दी गई है। रीशेड्यूल या तुरंत रिफंड के लिए TideWatch खोलें। पुष्टि के लिए 1 दबाएँ, सहायता के लिए 2 दबाएँ।', 1),
  ('22222222-2222-4222-8222-222222222214', 'fr', 'weather_cancellation', 'Avis météo TideWatch important : Bonjour {{firstName}}, votre excursion {{tour}} est annulée en raison d''une météo incertaine ({{reason}}). Ouvrez TideWatch pour reprogrammer ou obtenir un remboursement immédiat. Tapez 1 pour confirmer, 2 pour demander de l''aide.', 1)
ON CONFLICT (language, key, version) DO NOTHING;
