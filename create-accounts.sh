#!/bin/bash
set -euo pipefail

read_password() {
    local account=$1 password confirmation LC_ALL=C

    IFS= read -rs -p "Passwort für ${account}: " password || return 1
    printf '\n' >&2
    if [[ -z $password || ${#password} -gt 72 ]]; then
        printf 'Das Passwort muss zwischen 1 und 72 Byte lang sein.\n' >&2
        return 1
    fi

    IFS= read -rs -p "Passwort für ${account} wiederholen: " confirmation || return 1
    printf '\n' >&2
    if [[ $password != "$confirmation" ]]; then
        printf 'Die Passwörter stimmen nicht überein.\n' >&2
        return 1
    fi
    printf '%s' "$password"
}

teacher_password=$(read_password lehrer)
assistant_password=$(read_password helfer)

SPORTTAG_TEACHER_PASSWORD="$teacher_password" SPORTTAG_ASSISTANT_PASSWORD="$assistant_password" \
    psql --no-psqlrc --no-password --quiet --set ON_ERROR_STOP=1 --single-transaction \
    --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --file - <<'SQL'
\getenv teacher_password SPORTTAG_TEACHER_PASSWORD
\getenv assistant_password SPORTTAG_ASSISTANT_PASSWORD
SET LOCAL log_parameter_max_length = 0;
SET LOCAL log_parameter_max_length_on_error = 0;

LOCK TABLE public.profiles IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.profiles) THEN
        RAISE EXCEPTION 'Die Startkonten können nur in einer leeren Profiltabelle angelegt werden.';
    END IF;
END
$$;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;
INSERT INTO public.profiles (username, role, password)
VALUES
    ('lehrer', 'teacher', public.crypt($1, public.gen_salt('bf', 12))),
    ('helfer', 'assistant', public.crypt($2, public.gen_salt('bf', 12)))
\bind :teacher_password :assistant_password
\g
SQL

printf 'Die Startkonten lehrer und helfer wurden angelegt.\n'
