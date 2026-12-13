-- @tbdhdev/auth-session looks sessions up by unpadded base64url SHA-256; rows held hex. Converting keeps everyone signed in.
UPDATE "app"."sessions"
SET "token_hash" = rtrim(translate(encode(decode("token_hash", 'hex'), 'base64'), '+/', '-_'), '=')
WHERE "token_hash" ~ '^[0-9a-f]{64}$';
