-- Deployment credential is provisioned separately in Vault and Edge secrets.
-- Never put the dispatcher credential in migration history or the Cron command.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

SELECT cron.schedule(
  'ecobarangay-dispatch-push-notifications',
  '* * * * *',
  $job$
    SELECT net.http_post(
      url := 'https://cbyrpmknmcgujiioaoxs.supabase.co/functions/v1/dispatch-push-notifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-secret', credential.decrypted_secret
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    )
    FROM vault.decrypted_secrets credential
    WHERE credential.name = 'ecobarangay_push_dispatch_secret'
      AND to_regclass('public.push_notification_jobs') IS NOT NULL;
  $job$
);
