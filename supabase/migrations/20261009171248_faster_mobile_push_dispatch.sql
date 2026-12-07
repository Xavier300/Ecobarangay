-- Reduce notification queue wait without changing the protected HTTP command.
-- Existing claim_push_jobs uses FOR UPDATE SKIP LOCKED to prevent duplicate claims.
-- Rollback: restore schedule := '* * * * *' for this same named job.
DO $migration$
DECLARE
  dispatcher_job_id bigint;
BEGIN
  SELECT jobid INTO STRICT dispatcher_job_id
  FROM cron.job
  WHERE jobname = 'ecobarangay-dispatch-push-notifications';

  PERFORM cron.alter_job(dispatcher_job_id, schedule := '10 seconds');
END;
$migration$;
