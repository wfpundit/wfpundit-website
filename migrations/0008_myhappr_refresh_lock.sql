-- Prevent concurrent use of MyHappr's single-use rotating refresh token.
ALTER TABLE myhappr_oauth_tokens ADD COLUMN refresh_lock_until TEXT;
