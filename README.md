# FixMate API

Express API for FixMate, Assignment 9, Category 006. The API manages technician listings, repair requests, BetterAuth sessions and verified Stripe test payments.

**Client repository** — https://github.com/imamul-dev/fixmate-a9-client  
**Live URL** — pending production configuration and verification.

## Run and seed

Use Node.js 22.16+ or 24 and a MongoDB instance. Copy .env.example to .env. Set MONGODB_URI, DB_NAME, PUBLIC_ORIGIN (the exact frontend origin), BETTER_AUTH_SECRET and JWT_SECRET (independent random secrets). Set IMGBB_KEY for image uploads. Set STRIPE_SECRET_KEY to a test secret and STRIPE_WEBHOOK_SECRET to the signing secret of this endpoint.

```sh
npm ci
npm run seed
npm start
```

The default API listens on port 4000. GET /api/health provides a health check. Use the new FixMate database. The seed creates four user accounts, twelve approved listings and five connected jobs. Rerunning it preserves existing records. The app uses BetterAuth's user collection plus services, bookings and payments. BetterAuth manages its session, account and verification data.

| Role | Email | Assignment demo seed setting |
| --- | --- | --- |
| Admin | admin@fixmate.example | SEED_ADMIN_PASSWORD |
| Technician | farhana@fixmate.example | SEED_TECH_PASSWORD |
| Technician | tanvir@fixmate.example | SEED_TECH_PASSWORD |
| Customer | rafi@fixmate.example | SEED_CUSTOMER_PASSWORD |

Use these assignment-only accounts with the sample data. The seed script reads passwords from environment variables.

## Request and payment flow

Customers request an available approved listing. A partial unique index enforces one active request per customer and service. Atomic updates restrict changes to the owner and prior state. Rejected and cancelled jobs are terminal. Checkout uses the completed job's stored price. The success verifier and signed webhook reconcile a unique payment record and mark the booking paid.

Configure a Stripe **test** webhook at the deployed API origin followed by /api/payments/webhook. Subscribe to checkout.session.completed and checkout.session.async_payment_succeeded. The frontend proxies /api to this service. Its origin must match PUBLIC_ORIGIN for BetterAuth and CORS.

## Integration tests

Point TEST_MONGO_URI at a disposable MongoDB instance and run the test command. The suite creates a uniquely named database, seeds it twice, starts the actual Express server, exercises the HTTP endpoints, then removes only that generated database.

```sh
TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm test
```

The suite checks BetterAuth login and JWT ownership, role changes, moderation and availability, concurrent duplicate requests, status transitions and a Stripe-signed test fixture. Real provider Checkout, image uploads and delivery from Stripe require their test credentials and deployed callback URL.

## Packages

Express, cors, MongoDB Node driver, BetterAuth, @better-auth/mongo-adapter, jsonwebtoken and Stripe. Integration tests use Node's built-in test runner.
