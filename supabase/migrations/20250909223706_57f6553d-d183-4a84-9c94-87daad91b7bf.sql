-- Enable required extensions for cron jobs
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Create cron job to check for auto-abort every 60 seconds
SELECT cron.schedule(
  'auto-abort-check',
  '* * * * *', -- every minute
  $$
  SELECT
    net.http_post(
        url:='https://mwdtotrdypexuqvnfdka.supabase.co/functions/v1/auto-abort-check',
        headers:='{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im13ZHRvdHJkeXBleHVxdm5mZGthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTI2MzY0NDEsImV4cCI6MjA2ODIxMjQ0MX0.tBHN_IqPWPWoi-kHS55fTYdTULbh6twj0sZXdv4KKe4"}'::jsonb,
        body:='{"scheduled": true}'::jsonb
    ) as request_id;
  $$
);