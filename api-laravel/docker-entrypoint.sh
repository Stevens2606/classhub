#!/bin/sh
set -e
cd /app

if [ ! -f artisan ]; then
  echo ">> First run: creating the Laravel skeleton (this takes a few minutes)..."
  # Clean leftovers from a previous failed attempt (composer needs an empty folder).
  find /app -mindepth 1 -delete
  composer create-project laravel/laravel . --no-interaction --prefer-dist
  # Laravel Sanctum provides the API tokens used for login.
  composer require laravel/sanctum --no-interaction
  php artisan vendor:publish --provider="Laravel\\Sanctum\\SanctumServiceProvider" --force
fi

# Copy our application code over the skeleton (also updates it on later starts).
cp -a /overlay/. /app/

# "artisan serve" ignores the container's environment variables and reads only the .env file,
# so we write the settings from docker-compose into .env on every start.
set_env() {
  grep -v -E "^#?[[:space:]]*$1=" .env > .env.tmp || true
  printf '%s=%s\n' "$1" "$2" >> .env.tmp
  mv .env.tmp .env
}
for name in APP_ENV APP_DEBUG DB_CONNECTION DB_HOST DB_PORT DB_DATABASE DB_USERNAME DB_PASSWORD \
            MAIL_MAILER MAIL_HOST MAIL_PORT MAIL_FROM_ADDRESS \
            CONTENT_SERVICE_URL CONTENT_SERVICE_KEY MIDTRANS_SERVER_KEY MIDTRANS_API_URL SEED_DEMO_DATA; do
  value="$(printenv "$name" || true)"
  if [ -n "$value" ]; then
    set_env "$name" "$value"
  fi
done

# Demo data is added only to a new database, so changes made later in the admin panel survive
# restarts. "New" means our courses table was not migrated yet (the Laravel skeleton may already
# have run its own migrations). For an existing database run:
#   docker compose exec api php artisan db:seed
if php artisan migrate:status 2> /dev/null | grep -q "create_courses_table .* Ran"; then
  new_database=0
else
  new_database=1
fi

echo ">> Running migrations..."
php artisan migrate --force
if [ "$new_database" = 1 ]; then
  echo ">> New database: adding demo data..."
  # A seeding problem is reported but does not keep the API from starting.
  php artisan db:seed --force || echo ">> Demo data could not be added; run 'php artisan db:seed' later."
fi

# Runs scheduled jobs (expiring unpaid orders) in the background next to the web server.
php artisan schedule:work &

echo ">> API ready on http://localhost:8000"
exec php artisan serve --host=0.0.0.0 --port=8000 --no-reload