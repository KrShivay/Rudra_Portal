CREATE INDEX "audit_log_login_activity_idx" ON "audit_log" USING btree ("actor_id","at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "audit_log"."actor_id" is not null and "audit_log"."action" in (
        'auth.login.denied', 'auth.factor.accepted', 'auth.factor.denied',
        'auth.logout', 'auth.sessions.revoked'
      );