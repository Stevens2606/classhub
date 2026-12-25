# ClassHub

[![CI](https://github.com/Stevens2606/classhub/actions/workflows/ci.yml/badge.svg)](https://github.com/Stevens2606/classhub/actions/workflows/ci.yml)
![Laravel](https://img.shields.io/badge/Laravel-13-FF2D20?logo=laravel&logoColor=white)
![Go](https://img.shields.io/badge/Go-1.24-00ADD8?logo=go&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

Backend of an online class platform. Students register with an **email OTP**, buy courses with a **promo code** through the **Midtrans** payment gateway (sandbox), and read course content that is served by a separate **Go microservice**.

I built it as a portfolio project to practice the backend skills I used in my team projects at Institut Teknologi Del (a tutoring app with Laravel, Go, and PostgreSQL). It is a new codebase, written from scratch and published under my own account.

## Architecture

```mermaid
flowchart LR
    Client["Client<br/>(mobile / web)"] -->|REST + Bearer token| API

    subgraph Backend
        API["Laravel 13 API<br/>auth, courses, promo, orders"]
        Content["Go content service<br/>materials, tryouts"]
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
    API->>API: lock promo, compute price, create order
    API->>M: create Snap transaction
    M-->>API: snap token + payment URL
    API-->>S: order (pending) + payment URL
    S->>M: pays on the Midtrans page
    M->>API: POST notification (sha512 signature)
    API->>API: verify signature and amount, mark order paid
    S->>API: GET /api/courses/1/materials
    API->>C: GET /materials?course_id=1
    C-->>API: materials
    API-->>S: materials
```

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
    API->>C: GET /attempts/12 (owner and paid check)
    API->>C: POST /attempts/12/submit
    C->>DB: grade on the server, set score and submitted_at (once)
    C-->>API: score, correct answers, explanations
    API-->>S: result
    S->>API: GET /api/tryouts/3/leaderboard
    API-->>S: top 10, best score per student
```

## Features

| Area | What it does |
| --- | --- |
| Authentication | Register, email OTP verification, login, logout with Laravel Sanctum tokens |
| OTP safety | 6 digits, valid 10 minutes, stored only as a hash, max 5 wrong attempts, rate limited |
| Courses | Public course list; content only for students who paid |
| Tryouts | Timed multiple choice tryouts: answers saved as you go, graded on the server (0-100), answer key and explanations shown only after submit, top 10 leaderboard |
| Tryout rules | One active attempt per student (database unique index), no answers after submit or after the time limit, submit is idempotent, students only see their own attempts |
| Promo codes | Percent or fixed discount, usage limit, expiry date, checked under a database lock |
| Payments | Midtrans Snap (sandbox), webhook with signature and amount check, idempotent handling |
| Microservice | Go service with its own database, protected by an internal key, graceful shutdown |
| Resilience | Content service outage only affects content endpoints |

## Demo

Screenshots from a local run with Docker Compose.

**1. Email OTP** (caught by Mailpit)

![OTP email in Mailpit](docs/images/01-otp-email.png)

**2. Price preview with a promo code** (`WELCOME10`: 150,000 becomes 135,000)

![Promo price preview](docs/images/02-promo-price.png)

**3. Order created, then payment confirmed** (local `simulate-paid` endpoint)

![Order status changes from pending to paid](docs/images/03-order-paid.png)

**4. Course content served by the Go microservice**

![Materials from the Go service](docs/images/04-materials-go-service.png)

**5. Resilience: content service stopped.** Only the content endpoint returns `503`; the course list still works.

![503 for content, courses still available](docs/images/05-resilience-503.png)

### Web interface

A web app in Indonesian on top of the same API (plain JavaScript and Tailwind, served by Laravel at `http://localhost:8000`). The design takes its cue from the exam answer sheet (lembar jawaban): answer options and the question navigator are lettered and numbered bubbles that fill in when chosen.

**Course list**: a short introduction, then the courses, with the ones you own marked

![Course list](docs/images/ui-courses.png)

**Checkout**: original price, promo discount and total, with a clear valid or invalid promo message

![Checkout with promo code](docs/images/ui-checkout.png)

**Learning page**: materials in a sidebar, with separate tabs for materials and tryouts

![Course materials and tryouts](docs/images/ui-learn.png)

**Taking a tryout**: a countdown that turns red under 5 minutes, one question per screen, and an answer sheet that shows which questions are answered. Every choice is saved right away, and the tryout is submitted by itself when time runs out.

![Taking a tryout](docs/images/ui-tryout.png)

**Result**: the score, correct, wrong and empty counts, and a review of every question (your answer, the key and the explanation)

![Tryout result](docs/images/ui-result.png)

**Leaderboard**: top 10, best score per student, with your own row highlighted

![Tryout leaderboard](docs/images/ui-leaderboard.png)

**Content service stopped.** The page explains what is unavailable, and the rest of the app keeps working.

![Content service down](docs/images/ui-service-down.png)

## Tech stack

- **Laravel 13** (PHP 8.4), Laravel Sanctum, Laravel Mail
- **Go 1.24**, standard library `net/http`, `database/sql` with `lib/pq`
- **PostgreSQL 16**, one database per service
- **Plain JavaScript + Tailwind CSS** (CDN) and the Plus Jakarta Sans font for the web interface, no build step
- **Docker Compose**, Mailpit for reading OTP emails locally
- **GitHub Actions** for Go tests, Laravel feature tests, and PHP syntax checks

## Run it locally

You need Docker and Docker Compose.

```bash
git clone https://github.com/Stevens2606/classhub.git
cd classhub
docker compose up --build
```

The first start downloads Laravel and takes a few minutes. When you see `API ready on http://localhost:8000`, the API is running.

| Service | URL |
| --- | --- |
| Web app | http://localhost:8000 |
| API | http://localhost:8000/api |
| Mailpit (OTP emails) | http://localhost:8025 |

Optional: copy `.env.example` to `.env` and add a [Midtrans sandbox](https://dashboard.sandbox.midtrans.com) server key to enable real Snap payment pages. Without a key everything else works, and you can use the local-only `simulate-paid` endpoint shown below.

## Web interface

Open **http://localhost:8000** after the stack is running. The web app covers the whole flow:

1. Sign up and verify the email OTP in six boxes (read the code in Mailpit; pasting the code also works)
2. Browse courses and open a course page
3. Checkout with a promo code and see the price update
4. Place the order, then pay (Midtrans sandbox page, or the local `simulate-paid` button when no key is set)
5. Open the course to read materials, then start a tryout from the Tryout tab
6. Answer the questions before the timer runs out, submit, read the review, and check the leaderboard

It is a single page app in `api-laravel/overlay/public/app` (`app.js` is the router, the pages live in `js/`). It works at phone and laptop widths, can be used with the keyboard, and escapes all data from the API before showing it.

## Try it with curl

```bash
API=http://localhost:8000/api

# 1. Register, then open http://localhost:8025 and copy the 6-digit code
curl -s -X POST $API/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Demo Student","email":"demo@example.com","password":"password123"}'

# 2. Verify the code to get a token
TOKEN=$(curl -s -X POST $API/auth/verify-otp -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","otp":"123456"}' | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')

# 3. See the price with a promo code
curl -s -X POST $API/promos/validate -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"course_id":1,"promo_code":"WELCOME10"}'

# 4. Create an order
curl -s -X POST $API/orders -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"course_id":1,"promo_code":"WELCOME10"}'

# 5. Local only: pretend the payment succeeded (use the order_code from step 4)
curl -s -X POST $API/dev/orders/CH-XXXXXXXXXX/simulate-paid -H "Authorization: Bearer $TOKEN"

# 6. Read the course content (served by the Go service)
curl -s $API/courses/1/materials -H "Authorization: Bearer $TOKEN"
```

Demo promo codes: `WELCOME10` (10% off) and `HEMAT25K` (Rp 25.000 off).

### See the resilience in action

```bash
docker compose stop content-service
curl -i $API/courses/1/materials -H "Authorization: Bearer $TOKEN"   # 503, content only
curl -s $API/courses                                                  # still works
docker compose start content-service
```

## API overview

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | - | Create an account and email an OTP |
| POST | `/api/auth/verify-otp` | - | Verify the code, returns a token |
| POST | `/api/auth/resend-otp` | - | Send a new code |
| POST | `/api/auth/login` | - | Login (verified accounts only) |
| POST | `/api/auth/logout` | Token | Revoke the current token |
| GET | `/api/auth/me` | Token | Current user |
| GET | `/api/courses` | - | List courses |
| GET | `/api/courses/{id}` | - | Course detail |
| GET | `/api/courses/{id}/materials` | Token, paid | Materials (Go service) |
| GET | `/api/courses/{id}/tryouts` | Token, paid | Tryouts (Go service) |
| POST | `/api/tryouts/{id}/start` | Token, paid | Start a tryout, or resume the running attempt |
| PUT | `/api/attempts/{id}/answers` | Token, owner | Save or change one answer (`question_id`, `chosen_option` A-E) |
| POST | `/api/attempts/{id}/submit` | Token, owner | Submit and get the score (submitting twice gives the same result) |
| GET | `/api/attempts/{id}` | Token, owner | Attempt with time left; answer key only after submit |
| GET | `/api/tryouts/{id}/leaderboard` | Token, paid | Top 10, best score per student |
| POST | `/api/promos/validate` | Token | Price preview with a promo code |
| POST | `/api/orders` | Token | Create an order, returns the Midtrans payment URL |
| GET | `/api/orders` | Token | My orders |
| GET | `/api/orders/{order_code}` | Token | One order |
| POST | `/api/payments/midtrans/notification` | Signature | Midtrans webhook |

Content service (internal, needs the `X-Internal-Key` header):

| Method | Endpoint | Description |
| --- | --- | --- |
| GET/POST | `/materials` | List (by `course_id`) or create materials |
| GET/POST | `/tryouts` | List (by `course_id`) or create tryouts |
| GET | `/tryouts/{id}` | One tryout (the API reads its `course_id` for the paid check) |
| POST | `/tryouts/{id}/questions` | Add a question: `body`, `options` (4 or 5), `correct_option`, `explanation`, `position` |
| POST | `/tryouts/{id}/attempts` | Start an attempt for `user_id`; `201` new, `200` when one is still running |
| PUT | `/attempts/{id}/answers` | Save an answer; `409` after submit or after the time limit |
| POST | `/attempts/{id}/submit` | Grade and close the attempt (idempotent) |
| GET | `/attempts/{id}` | Attempt and questions; `correct_option` and `explanation` only after submit |
| GET | `/tryouts/{id}/leaderboard` | Top 10, best submitted score per user |
| GET | `/healthz` | Health check (no key needed) |

The demo data includes **Algebra practice tryout** (course 1, 15 minutes, 10 questions).

## Design decisions

- **Separate content service.** Content can be developed, deployed, and fail without touching accounts or payments. Each service owns its database, so they never share tables.
- **OTP stored as a hash.** A leaked database does not reveal valid codes. Attempts are limited and codes expire.
- **Webhook verification.** Every Midtrans notification is checked with its SHA-512 signature and the amount. A paid order is never changed again if Midtrans retries.
- **Transaction around checkout.** Order creation, promo usage, and the gateway call succeed or roll back together. The promo row is locked so the last slot cannot be used twice.
- **Tryouts graded where the answer key lives.** The client never gets `correct_option` before submitting, and never sends a score. The user id is taken from the token by the API, not from the request.
- **Rules enforced by the database.** A partial unique index allows one unsubmitted attempt per student and tryout, so two parallel "start" requests cannot create two attempts. Saving an answer and submitting lock the attempt row, so they never interleave.
- **Sandbox only.** Midtrans runs in sandbox mode. No real money is moved.

## Project structure

```
classhub/
├── api-laravel/
│   ├── Dockerfile
│   ├── docker-entrypoint.sh      # creates the Laravel skeleton on first run
│   └── overlay/                  # the application code
│       ├── app/Http/Controllers/ # Auth, Course, Order, Promo, PaymentWebhook
│       ├── app/Services/         # Midtrans, content client, pricing
│       ├── app/Models/
│       ├── database/             # migrations and seeder
│       ├── public/app/           # web interface (HTML, Tailwind, JavaScript pages in js/)
│       └── routes/              # api.php and web.php
├── content-service/              # Go microservice
│   ├── cmd/server/main.go
│   └── internal/
│       ├── api/                  # handlers and tests
│       └── pgstore/              # PostgreSQL store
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

The Go service has unit tests for authentication, validation, and the list and create endpoints, using an in-memory store. The tryout tests check that the answer key never appears before submit, that the score is computed correctly (unanswered questions count as wrong), that a second submit returns the same result, that answers are refused once the time is up, and the one-active-attempt and leaderboard rules.

**Laravel API** (with the stack running)

```bash
docker compose exec api php artisan test
```

The Laravel tests run on an in-memory SQLite database that is forced in `phpunit.xml`, so they never touch the development PostgreSQL data. They cover:

- registration, OTP verification (hashed code, expiry, lockout after 5 wrong attempts), login, and logout
- orders with percent and fixed promo codes, fully discounted orders, and the rule that a course cannot be bought twice
- the Midtrans payment page request, and a rollback of the order and promo use when Midtrans fails
- the Midtrans webhook: signature check, amount check, retried notifications, and paid orders that never go back
- access control: only paying students can read materials and tryouts
- resilience: when the content service is down, content returns `503` and everything else keeps working
- tryouts: students who have not paid get `403`, nobody can read or change another student's attempt, the user id always comes from the token, and a content service outage gives `503`

## Roadmap

- Admin endpoints to manage courses, promos, and content
- OpenAPI documentation
- Practice questions as a third microservice

## Author

**Steven Simanjuntak**, D3 Information Technology student at Institut Teknologi Del.
[LinkedIn](https://www.linkedin.com/in/steven-simanjuntak-0b09a2418/) · [GitHub](https://github.com/Stevens2606)

## License

MIT
