# Kollab API

Base URL: `http://localhost:5000/api`

## Authentication

`POST /auth/register` and `POST /auth/login` accept `{ "name": "Ada", "email": "ada@example.com", "password": "password123" }` (login omits `name`). They return a safe `user`, a 15-minute `accessToken`, and a CSRF token. The refresh token is set as an HttpOnly cookie.

Send the access token as `Authorization: Bearer <token>` for protected routes. `POST /auth/refresh` rotates the refresh cookie and requires `X-CSRF-Token` matching the non-HttpOnly CSRF cookie. `POST /auth/logout` revokes the current refresh token and clears cookies. `GET /auth/me` returns the authenticated safe user.

The access token is short-lived and used for APIs. The refresh token lasts seven days, is stored only as a hash, and is revoked atomically whenever rotated. This limits replay after token theft.

## Postman

1. Create a local environment with `baseUrl=http://localhost:5000/api`.
2. Register or login and enable Postman cookie persistence.
3. Copy the returned `accessToken` into a Bearer Token authorization tab.
4. For refresh/logout, send the CSRF cookie value in `X-CSRF-Token`.

The health check is `GET /health` and returns `{ "status": "ok", "service": "Kollab API" }`.
