## Setup

1. Copy `.env.example` to `.env` and fill in the placeholders. Generate the JWT secret locally with `openssl rand -hex 32`.
2. Start the containers.

   ```sh
   docker compose up -d --build
   ```

3. Create the Sporttag accounts in the new database.

   ```sh
   docker compose exec db bash /usr/local/bin/sporttag-create-accounts
   ```

   Enter and confirm a fresh password for each account. Sign in as `lehrer` for the teacher role or `helfer` for the assistant role. The command requires an empty `profiles` table.

- App on localhost:3000
- DB on localhost:5432
- pgAdmin on localhost:5050
