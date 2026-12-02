-- Run against the intended production DB after configuring Vault and the worker.
select cron.schedule('wbos-campaign-dispatch','* * * * *', $job$
 select net.http_post(
   url := (select decrypted_secret from vault.decrypted_secrets where name='wbos_campaign_worker_url'),
   headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='wbos_campaign_worker_secret')),
   body := '{}'::jsonb, timeout_milliseconds := 60000
 );
$job$);