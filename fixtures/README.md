# Fixtures

These files are a real Canopy API answer for an Environment whose branding is fully customized, for the "brand" variant of the screenshot tests on iOS, Android and Flutter.
They were captured on December 15, 2026 against a local API: an Environment on the Pro plan was branded through `PATCH /portal/v1/accounts/:accountSlug/applications/:appSlug/environments/:envSlug/branding` with the body in `brand-branding.json`, after `brand-logo.png` was uploaded through `POST …/environments/:envSlug/branding/images` with the slot `logo`.
`brand-theme.json` is the `data` of `GET /v1/identity/auth/config/theme`, and `brand-config-branding.json` is the `branding` object of `GET /v1/identity/auth/config`, both read with the Environment's native publishable key as an SDK reads them.
The logo addresses in the answers point at the local API that served them (`http://localhost:8180`), so tests load `brand-logo.png` from this folder instead.
