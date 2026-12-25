# ClassHub

[![CI](https://github.com/Stevens2606/classhub/actions/workflows/ci.yml/badge.svg)](https://github.com/Stevens2606/classhub/actions/workflows/ci.yml)
![Laravel](https://img.shields.io/badge/Laravel-13-FF2D20?logo=laravel&logoColor=white)
![Go](https://img.shields.io/badge/Go-1.24-00ADD8?logo=go&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

An online class platform for high school students. Students register with an **email OTP**, buy courses with a **promo code** through the **Midtrans** payment gateway (sandbox), study the materials, take **timed tryouts**, and earn a **certificate** when they finish a course. Instructors manage their own courses and admins run the platform from an **admin panel**. Course content is served by a separate **Go microservice**.

I built it as a portfolio project to practice the backend skills I used in my team projects at Institut Teknologi Del (a tutoring app with Laravel, Go, and PostgreSQL). It is a new codebase, written from scratch and published under my own account.

## Contents

- [Architecture](#architecture)
- [Features](#features)
- [Demo accounts and roles](#demo-accounts-and-roles)
- [Admin flow](#admin-flow)
- [Screenshots](#screenshots)
- [Run it locally](#run-it-locally)
- [API documentation](#api-documentation)
- [Design decisions](#design-decisions)
- [Tests](#tests)

## Architecture

```mermaid
flowchart LR
    Client["Web app / mobile<br/>(Bearer token)"] -->|REST| API

    subgraph Backend
        API["Laravel 13 API<br/>auth, roles, courses, orders,<br/>progress, certificates"]
        Content["Go content service<br/>materials, tryouts, attempts"]
        DB1[("PostgreSQL<br/>classhub")]
        DB2[("PostgreSQL<br/>classhub_content")]
    end

    API --> DB1
    API -->|"X-Internal-Key"| Content
    Content --> DB2
    API -->|Snap API| Midtrans["Midtrans (sandbox)"]
    Midtrans -->|signed webhook| API
    API -->|SMTP| Mail["Mailpit (dev inbox)"]
```

The API and the content service are separate programs with **separate databases**. If the content service goes down, only the content endpoints return `503`. Login, browsing courses, and payments keep working.

### Buying a course

```mermaid
sequenceDiagram
    actor S as Student
    participant API as Laravel API
    participant M as Midtrans (sandbox)
    participant C as Go content service

    S->>API: POST /api/orders (course_id, promo_code)
    API->>API: lock promo, compute price, create order (pending, 24 hours)
    API->>M: create Snap transaction
    M-->>API: snap token + payment URL
    API-->>S: order (pending) + payment URL
    S->>M: pays on the Midtrans page
    M->>API: POST notification (sha512 signature)
    API->>API: verify signature and amount, mark order paid (history: midtrans)
    S->>API: GET /api/courses/1/materials
    API->>C: GET /materials?course_id=1
    C-->>API: materials
    API-->>S: materials
```

An order that is not paid within 24 hours expires (a scheduled job), and a student can cancel it before that. When a payment arrives for an order that already expired while another order already paid for the course, it becomes a **refund case** for an admin instead of being lost in a log file.

### Taking a tryout

```mermaid
sequenceDiagram
    actor S as Student
    participant API as Laravel API
    participant C as Go content service
    participant DB as PostgreSQL (classhub_content)

    S->>API: POST /api/tryouts/3/start
    API->>C: GET /tryouts/3
    C-->>API: tryout (course_id, duration)
    API->>API: paid for this course? (else 403)
    API->>C: POST /tryouts/3/attempts {user_id from token}
    C->>DB: lock per student, check the attempt limit (409)
    C->>DB: one active attempt per user (partial unique index)
    C-->>API: attempt + questions, no answer key
    API-->>S: attempt, deadline, questions

    loop each answer, until the deadline
        S->>API: PUT /api/attempts/12/answers {question_id, chosen_option}
        API->>C: GET /attempts/12 (owner and paid check)
        API->>C: PUT /attempts/12/answers
        C->>DB: lock attempt, refuse if submitted or time is up (409)
        C-->>API: saved
        API-->>S: saved
    end

    S->>API: POST /api/attempts/12/submit
    API->>C: POST /attempts/12/submit
    C->>DB: grade on the server, set score and submitted_at (once)
    C-->>API: score, correct answers, explanations
    API-->>S: result
```

## Features

| Area | What it does |
| --- | --- |
| Authentication | Register, email OTP verification, login, logout with Laravel Sanctum tokens |
| OTP safety | 6 digits, valid 10 minutes, stored only as a hash, max 5 wrong attempts, rate limited |
| Account | Change name and password (other devices are signed out), forgot password with a one-time email link |
| Roles | Student, instructor and admin. Instructors only manage their own courses (a Laravel policy) |
| Admin panel | Courses with draft and published status, materials, tryouts and questions, promo codes, sales report, users and roles, refund cases |
| Courses | Public catalog of published courses; content only for students who paid |
| Learning progress | Mark materials as done, progress percentage per course, a "Belajar saya" dashboard |
| Tryouts | Timed multiple choice tryouts: answers saved as you go, graded on the server (0-100), answer key and explanations only after submit, top 10 leaderboard |
| Tryout rules | Attempt limit and pass score per tryout, one active attempt per student (unique index), no answers after submit or after the time limit, submit is idempotent |
| Certificates | Issued when every material is done and every tryout is passed; printable, with a public verification page by code |
| Promo codes | Percent or fixed discount, usage limit, expiry date, checked under a database lock |
| Payments | Midtrans Snap (sandbox), webhook with signature and amount check, orders expire after 24 hours, cancel, status history |
| Refund cases | Double payments are stored for an admin, with a "Tandai sudah di-refund" button and a badge in the admin menu |
| Microservice | Go service with its own database, protected by an internal key, graceful shutdown |
| Resilience | A content service outage only affects content endpoints |

## Demo accounts and roles

The first start fills the database with Indonesian demo data: six high school courses (five published, one draft), each with three materials and a tryout of ten questions with explanations, plus two promo codes.

| Role | Email | Password | What to try |
| --- | --- | --- | --- |
| Admin | `admin@classhub.test` | `admin12345` | Everything in the admin panel, including promos, sales report, users and refund cases |
| Instructor | `pengajar@classhub.test` | `pengajar123` | The admin panel for their own courses: edit courses, materials, tryouts and questions |
| Student | `siswa@classhub.test` | `siswa12345` | Owns Matematika (2 of 3 materials done) and Kimia (not started) |
| Student | `siswa2@classhub.test` | `siswa12345` | Owns Fisika |

Promo codes: `WELCOME10` (10% off) and `HEMAT25K` (Rp 25.000 off).

The demo data is added once, on the first start with a new database, and only when `APP_ENV` is `local`, `development` or `testing` (`SEED_DEMO_DATA=true` or `false` overrides that). A production database never gets accounts with known passwords. Changes you make later in the admin panel survive restarts: the seeder only adds what is missing and never changes an existing row.

- A database from before the demo data existed: run `docker compose exec api php artisan db:seed` once to add it next to the existing courses, or start clean with `docker compose down -v && docker compose up --build` (this deletes all local data).

What each role can do:

| | Student | Instructor | Admin |
| --- | :---: | :---: | :---: |
| Buy courses, study, take tryouts, earn certificates | yes | yes | yes |
| Create courses and manage their materials, tryouts and questions | | own courses | all courses |
| Assign a course to an instructor | | | yes |
| Promo codes, sales report, refund cases | | | yes |
| Change user roles | | | yes (not their own) |

New accounts are students. An admin promotes someone in **Panel admin → Pengguna**. The first admin of an empty database is created with `php artisan classhub:create-admin`.

## Admin flow

How a course goes from an idea to a student's certificate:

1. **Create the course** (admin or instructor) in **Panel admin → Kursus**. It starts as a **draft**: only the panel shows it. An admin picks the instructor; an instructor always owns the courses they create.
2. **Add materials** (PDF, video or article links) in the **Materi** tab, in the order students should read them.
3. **Add a tryout** in the **Tryout** tab: duration, attempt limit (0 = no limit) and pass score (default 70). Then **Kelola soal**: 4 or 5 options, the answer key and an explanation per question.
4. **Publish** the course. It now appears in the catalog and can be bought.
5. **Students buy and study.** The **sales report** shows revenue, orders per status and the best-selling courses. **Promo** creates and deactivates discount codes.
6. **Questions stay fair.** Once a student took a tryout, its answer keys and options are locked (409), but typos in the question text and explanation can still be fixed. A course that was bought cannot be deleted, only set back to draft to hide it.
7. **Refunds.** If a student paid twice for the same course, the second payment appears under **Refund** with a red badge in the menu. After sending the money back (Midtrans dashboard or transfer), the admin clicks **Tandai sudah di-refund** with an optional note; the duplicate order becomes "Dana dikembalikan" and the student keeps the course.
8. **Certificates.** When a student finished every material and passed every tryout, they claim the certificate. Anyone can check it at `#/certificates/<code>`; it shows as invalid if the course is refunded later.

## Screenshots

From a local run with the demo data. The web app is in Indonesian, built with plain JavaScript and Tailwind and served by Laravel at `http://localhost:8000`. Its design takes its cue from the exam answer sheet (lembar jawaban): answer options and the question navigator are lettered and numbered bubbles that fill in when chosen.

**Course catalog**

![Course catalog](docs/images/ui-courses.png)

**Checkout**: original price, promo discount and total

![Checkout with promo code](docs/images/ui-checkout.png)

**Belajar saya**: owned courses with their progress and certificates

![Learning dashboard](docs/images/ui-dashboard.png)

**Learning page**: progress card, materials marked as done, and a tryout tab with the pass score and attempts left

![Course materials and progress](docs/images/ui-learn.png)

**Taking a tryout**: a countdown, one question per screen, and an answer sheet that shows which questions are answered. Every choice is saved right away; the tryout submits itself when time runs out.

![Taking a tryout](docs/images/ui-tryout.png)

**Result**: the score, correct, wrong and empty counts, and a review of every question with the key and the explanation

![Tryout result](docs/images/ui-result.png)

**Leaderboard**: top 10, best score per student, your own row highlighted

![Tryout leaderboard](docs/images/ui-leaderboard.png)

**Certificate**: printable (A4 landscape) and verifiable by anyone through its link

![Certificate](docs/images/ui-certificate.png)

**Pesanan saya**: orders with their status, a countdown for unpaid ones, pay or cancel

![My orders](docs/images/ui-orders.png)

**Admin panel: courses**

![Admin courses](docs/images/ui-admin-courses.png)

**Admin panel: tryout settings**: duration, attempt limit and pass score

![Admin tryout settings](docs/images/ui-admin-tryout.png)

**Admin panel: refund cases**, with the open count as a badge in the menu

![Admin refund cases](docs/images/ui-admin-refunds.png)

**Admin panel: sales report**

![Admin sales report](docs/images/ui-admin-reports.png)

**Content service stopped.** The page explains what is unavailable, and the rest of the app keeps working.

![Content service down](docs/images/ui-service-down.png)

<details>
<summary>API screenshots (curl)</summary>

**Email OTP** (caught by Mailpit)

![OTP email in Mailpit](docs/images/01-otp-email.png)

**Price preview with a promo code**

![Promo price preview](docs/images/02-promo-price.png)

**Order created, then payment confirmed** (local `simulate-paid` endpoint)

![Order status changes from pending to paid](docs/images/03-order-paid.png)

**Course content served by the Go microservice**

![Materials from the Go service](docs/images/04-materials-go-service.png)

**Resilience: content service stopped.** Only the content endpoint returns `503`; the course list still works.

![503 for content, courses still available](docs/images/05-resilience-503.png)

</details>

## Tech stack

- **Laravel 13** (PHP 8.4), Laravel Sanctum, Laravel Mail, the Laravel scheduler
- **Go 1.24**, standard library `net/http`, `database/sql` with `lib/pq`
- **PostgreSQL 16**, one database per service
- **Plain JavaScript + Tailwind CSS** (CDN) and the Plus Jakarta Sans font for the web interface, no build step
- **Docker Compose**, Mailpit for reading emails locally
- **GitHub Actions** for Go tests, Laravel feature tests, and PHP syntax checks

## Run it locally

You need Docker and Docker Compose.

```bash
git clone https://github.com/Stevens2606/classhub.git
cd classhub
docker compose up --build
```

The first start downloads Laravel and takes a few minutes. When you see `Server running on [http://0.0.0.0:8000]`, open the web app and log in with one of the [demo accounts](#demo-accounts-and-roles).

| Service | URL |
| --- | --- |
| Web app | http://localhost:8000 |
| API | http://localhost:8000/api |
| Mailpit (OTP and password reset emails) | http://localhost:8025 |

Optional: copy `.env.example` to `.env` and add a [Midtrans sandbox](https://dashboard.sandbox.midtrans.com) server key to enable real Snap payment pages. Without a key everything else works, and the checkout page offers a local "simulate payment" button instead.

### Try it with curl

```bash
API=http://localhost:8000/api

# 1. Log in as the demo student
TOKEN=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"siswa@classhub.test","password":"siswa12345"}' | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')

# 2. Progress in an owned course (materials come from the Go service)
curl -s $API/courses/1/progress -H "Authorization: Bearer $TOKEN"

# 3. Price of another course with a promo code
curl -s -X POST $API/promos/validate -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"course_id":4,"promo_code":"WELCOME10"}'

# 4. Order it, then (local only) pretend the payment succeeded with the order_code
curl -s -X POST $API/orders -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"course_id":4,"promo_code":"WELCOME10"}'
curl -s -X POST $API/dev/orders/CH-XXXXXXXXXX/simulate-paid -H "Authorization: Bearer $TOKEN"
```

To see the resilience in action:

```bash
docker compose stop content-service
curl -i $API/courses/1/materials -H "Authorization: Bearer $TOKEN"   # 503, content only
curl -s $API/courses                                                  # still works
docker compose start content-service
```

## API documentation

- **OpenAPI 3.1**: [`docs/openapi.yaml`](docs/openapi.yaml) describes every endpoint (60), with the request fields, response shapes, roles and error codes. Open it in [Swagger Editor](https://editor.swagger.io) or any OpenAPI viewer.
- **Postman**: import [`docs/postman/ClassHub.postman_collection.json`](docs/postman/ClassHub.postman_collection.json). It uses the demo accounts, saves the tokens and ids it needs, and has a status check on every request, so the whole collection can run in order (`npx newman run docs/postman/ClassHub.postman_collection.json`). The admin folder creates a draft course and deletes it again.

An overview:

| Area | Endpoints | Who |
| --- | --- | --- |
| Auth | `POST /api/auth/register`, `verify-otp`, `resend-otp`, `login`, `logout`, `forgot-password`, `reset-password` | Everyone |
| Profile | `GET/PUT /api/auth/me`, `PUT /api/auth/password` | Logged in |
| Catalog | `GET /api/courses`, `GET /api/courses/{id}`, `GET /api/certificates/{code}` | Public |
| Content | `GET /api/courses/{id}/materials`, `GET /api/courses/{id}/tryouts` | Paid for the course |
| Learning | `GET /api/me/courses`, `GET /api/courses/{id}/progress`, `POST/DELETE /api/courses/{id}/materials/{m}/complete`, `POST /api/courses/{id}/certificate`, `GET /api/certificates` | Paid for the course |
| Tryouts | `POST /api/tryouts/{id}/start`, `GET /api/attempts/{id}`, `PUT /api/attempts/{id}/answers`, `POST /api/attempts/{id}/submit`, `GET /api/tryouts/{id}/leaderboard` | Paid, own attempts |
| Orders | `POST /api/promos/validate`, `GET/POST /api/orders`, `GET /api/orders/{code}`, `POST /api/orders/{code}/cancel` | Logged in |
| Payments | `POST /api/payments/midtrans/notification` (signed), `POST /api/dev/orders/{code}/simulate-paid` (local only) | Midtrans / local |
| Courses panel | `/api/admin/courses` and its `materials`, `tryouts`, `questions` (CRUD) | Admin, instructor (own courses) |
| Admin | `/api/admin/promos`, `/api/admin/reports/sales`, `/api/admin/refund-cases`, `/api/admin/users` | Admin |

Content service (internal, needs the `X-Internal-Key` header):

| Method | Endpoint | Description |
| --- | --- | --- |
| GET/POST | `/materials` | List (by `course_id`) or create materials |
| PUT/DELETE | `/materials/{id}` | Change or delete a material |
| GET/POST | `/tryouts` | List (by `course_id`) or create tryouts (`max_attempts`, `pass_score`) |
| GET/PUT/DELETE | `/tryouts/{id}` | One tryout; delete only when nobody took it |
| GET/POST | `/tryouts/{id}/questions` | Questions with keys, or add one (locked once the tryout was taken) |
| PUT/DELETE | `/tryouts/{id}/questions/{qid}` | After the tryout was taken only the text and explanation can change |
| DELETE | `/courses/{id}/content` | Remove all content of a deleted course |
| POST | `/tryouts/{id}/attempts` | Start an attempt for `user_id`; `201` new, `200` when one is still running, `409` when the attempts are used up |
| PUT | `/attempts/{id}/answers` | Save an answer; `409` after submit or after the time limit |
| POST | `/attempts/{id}/submit` | Grade and close the attempt (idempotent) |
| GET | `/attempts/{id}` | Attempt and questions; `correct_option` and `explanation` only after submit |
| GET | `/tryouts/{id}/leaderboard` | Top 10, best submitted score per user |
| GET | `/courses/{id}/results` | Per tryout: attempts used, best score and a running attempt, for one `user_id` |
| GET | `/healthz` | Health check (no key needed) |

## Design decisions

- **Separate content service.** Content can be developed, deployed, and fail without touching accounts or payments. Each service owns its database, so they never share tables. The demo content is added by the API's seeder through the service's own endpoints, so it goes through the same validation.
- **Roles checked in one place.** A `role` middleware guards the panel, and a `CoursePolicy` decides who may manage a course, so an instructor cannot reach another instructor's course by changing an id in the URL.
- **OTP stored as a hash.** A leaked database does not reveal valid codes. Attempts are limited and codes expire.
- **One order lifecycle.** Every status change goes through one service that allows only valid transitions, locks the order, and writes a history row with its source (checkout, Midtrans, student, scheduler, admin). A paid order never goes back to pending.
- **Webhook verification.** Every Midtrans notification is checked with its SHA-512 signature and the amount, and kept in the order history. A duplicate payment opens a refund case instead of being dropped.
- **Transaction around checkout.** Order creation, promo usage, and the gateway call succeed or roll back together. The promo row is locked so the last slot cannot be used twice.
- **Tryouts graded where the answer key lives.** The client never gets `correct_option` before submitting, and never sends a score. The user id is taken from the token by the API, not from the request.
- **Rules enforced by the database.** A partial unique index allows one unsubmitted attempt per student and tryout. Starting an attempt takes a lock per student and tryout before counting attempts, so parallel requests cannot go past the limit.
- **Certificates keep what was true.** The student's name, the course title and the score are stored when the certificate is issued, so later renames do not change it. Its validity is checked live, so a refund makes it invalid.
- **No known passwords in production.** Demo accounts are only seeded outside production; a forgotten-password request answers the same for every email.
- **Sandbox only.** Midtrans runs in sandbox mode. No real money is moved.

## Project structure

```
classhub/
├── api-laravel/
│   ├── Dockerfile
│   ├── docker-entrypoint.sh      # creates the Laravel skeleton on first run, migrates and seeds
│   └── overlay/                  # the application code
│       ├── app/Http/Controllers/ # auth, profile, courses, learning, certificates, orders, payments, Admin/
│       ├── app/Services/         # order lifecycle, Midtrans, content client, pricing, course progress
│       ├── app/Models/
│       ├── database/             # migrations, seeders (data/demo_catalog.php has the demo courses)
│       ├── public/app/           # web interface (HTML, Tailwind, JavaScript pages in js/)
│       ├── routes/               # api.php, web.php, console.php (scheduler)
│       └── tests/Feature/
├── content-service/              # Go microservice
│   ├── cmd/server/main.go
│   └── internal/
│       ├── api/                  # handlers and tests
│       └── pgstore/              # PostgreSQL store
├── docs/
│   ├── openapi.yaml              # API contract
│   ├── postman/                  # Postman collection
│   └── images/                   # screenshots
├── docker/postgres-init.sql
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Tests

**Go content service**

```bash
cd content-service
go mod tidy
go test ./...
```

Unit tests with an in-memory store cover authentication, validation, and the list, create, update and delete endpoints. The tryout tests check that the answer key never appears before submit, that the score is computed correctly (unanswered questions count as wrong), that a second submit returns the same result, that answers are refused once the time is up, the one-active-attempt rule, the attempt limit (a running attempt can always be resumed, an expired one still counts), the leaderboard, and the results per course.

**Laravel API** (with the stack running)

```bash
docker compose exec api php artisan test
```

The Laravel tests run on an in-memory SQLite database that is forced in `phpunit.xml`, so they never touch the development PostgreSQL data. Calls to the content service and Midtrans are faked. They cover:

- registration, OTP verification (hashed code, expiry, lockout after 5 wrong attempts), login, logout, profile changes, and the password reset flow
- roles: students cannot open the panel, instructors only reach their own courses, only admins manage promos, reports, refund cases and roles
- the admin panel: courses, materials, tryouts and questions, including the locked answer keys of a tryout that was taken
- orders with percent and fixed promo codes, expiry, cancel, and the order history
- the Midtrans webhook: signature and amount checks, retried notifications, late payments and refund cases
- access control: only paying students can read materials, take tryouts, and claim certificates
- progress and certificates: marking materials done, the 100% and pass score rules, public verification
- resilience: when the content service is down, content returns `503` and everything else keeps working
- the demo seeder: accounts per role, six courses with ten questions each, running twice changes nothing, nothing in production

## Roadmap

- Rate limits per endpoint, security headers, and a health endpoint that checks the database and the content service
- Caching the course list and a production Docker Compose file
- Practice questions as a third microservice

## Author

**Steven Simanjuntak**, D3 Information Technology student at Institut Teknologi Del.
[LinkedIn](https://www.linkedin.com/in/steven-simanjuntak-0b09a2418/) · [GitHub](https://github.com/Stevens2606)

## License

MIT
