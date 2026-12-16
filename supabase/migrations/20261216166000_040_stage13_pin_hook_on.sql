-- Stage 13 Part F: switch on the PostgREST pre-request hook that refuses guarded calls
-- (money, approvals, settings) for a parent who has a PIN but has not entered it in the last 5 minutes.
-- hooks.pre_request() (migrations 035, 036, 039) does nothing for teens or for parents without a PIN,
-- so phones running 0.8.x behave exactly as before.
alter role authenticator set pgrst.db_pre_request = 'hooks.pre_request';
notify pgrst, 'reload config';
