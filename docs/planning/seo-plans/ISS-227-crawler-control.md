# ISS-227 — Crawler control: robots.txt `Host`, `/spec`, and `alternateLocale`

**Severity:** L · **Release:** R4 · **Epic:** EPIC-015
**Register row:** [`ISS-227`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO11`, `F-SEO12`, `F-SEO13`
**Plan status:** reviewed

---

## 1. Goal

robots.txt contains only directives that do something, `/spec` has a documented
indexation decision, and OG metadata tells consumers about the alternate locale.

## 2. Current state

```
$ curl -s /robots.txt | tail -3
Host: http://localhost:3000/
Sitemap: http://localhost:3000/sitemap.xml

$ grep -c spec /robots.txt          -> 0
$ curl -s -o /dev/null -w '%{http_code}' /spec        -> 200  (application/json)
$ curl -s -o /dev/null -w '%{http_code}' /spec/agent  -> 200  (markdown)
```

- `src/app/robots.ts` returns `{ rules, sitemap, host }`; `host` is a Yandex
  directive Google ignores.
- `runtime.specPublicEnabled` is an admin setting — publishing `/spec` is a
  deliberate operator action, so what crawlers do with it should be deliberate too.
- `buildPageMetadata` (`metadata.ts`) sets `openGraph.locale` but never
  `openGraph.alternateLocale`.

## 3. Constraints

- **Do not break the sensitive-route policy** — robots currently disallows
  admin/api/checkout/login/account/orders/cart/register across both locale
  prefixes **and** the unprefixed fallback. That is correct and must survive.
- **`/spec` is a product feature** (`ISS-119`), not an accident. The decision is
  about indexation, not removal.
- `alternateLocale` is advisory; it must be derived from `routing.locales`, not
  hardcoded.

## 4. Design

**Decision 1 — remove `Host`.** No Yandex target market (`en` + `es-MX`). If one
were ever added, the directive returns with a comment explaining why.

**Decision 2 — `/spec` policy: `noindex` via header, not `Disallow`.**
Reasoning: `Disallow` prevents _crawling_, which paradoxically can still allow
_indexing_ of the bare URL, and it prevents the `noindex` header from being read.
The correct control for "reachable but not indexed" is
`X-Robots-Tag: noindex` on the two routes, applied **only when
`runtime.specPublicEnabled` is true**.

When it is false the routes are **not** public: `src/app/spec/route.ts:9-25`
returns `401 unauthorized` to an anonymous request and `403 forbidden` to a
non-staff user. They are auth-gated, not 404 — the plan's first draft said 404,
which is wrong and would have made the test assert an unreachable state.

**Decision 3 — `alternateLocale` from `routing.locales`.** Emit every other
locale as `alternateLocale: ["es_MX"]`, reusing the existing `toOgLocale`
mapping so `en_US`/`es_MX` stay consistent.

## 5. Steps

| #   | Step                                                                 | Files                         | Done when                                                            |
| --- | -------------------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------- |
| 1   | Drop `host` from `robots()`                                          | `src/app/robots.ts`           | No `Host:` line; `Sitemap:` intact                                   |
| 2   | Add `X-Robots-Tag: noindex` to `/spec` and `/spec/agent` when public | the two route handlers        | Header present when enabled; absent when disabled (which is 401/403) |
| 3   | Set `openGraph.alternateLocale` in `buildPageMetadata`               | `src/modules/seo/metadata.ts` | Other locales listed                                                 |
| 4   | Keep the sensitive-route assertions                                  | test                          | Unchanged policy green                                               |

## 6. Step evaluation against §1

- Step 2 is the one with a real decision in it: `Disallow` was the obvious
  choice and is the wrong tool for "public but not indexed". The plan documents
  the reasoning in the code so it is not "fixed" back to `Disallow` later.
- Step 3 is a two-line change; the value is the test that keeps `es-MX` and `en`
  in sync as locales are added.

## 7. Edge cases

| Case                                  | Handling                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `specPublicEnabled=false`             | Routes are auth-gated (**401/403**, verified in `route.ts:9-25`); no header needed                  |
| A crawler that ignores `X-Robots-Tag` | Out of our control; `noindex` is the standard                                                       |
| Single-locale deployment              | `alternateLocale` omitted (no others)                                                               |
| `robots.txt` cached by a CDN          | `robots.ts` is static; a redeploy refreshes it                                                      |
| New sensitive route added             | The existing policy test catches it only if listed — noted; `ISS-230`'s sweep does not cover robots |

## 8. Test plan

| Level | File                                      | Asserts                                                                                 |
| ----- | ----------------------------------------- | --------------------------------------------------------------------------------------- |
| Unit  | `tests/unit/seo.test.ts` (extend)         | `alternateLocale` for both locales                                                      |
| E2E   | `tests/e2e/seo-metadata.spec.ts` (extend) | robots has no `Host`; `/spec` carries `X-Robots-Tag`; sensitive routes still disallowed |

## 9. Rollback

Two-line reverts in `robots.ts` and `metadata.ts`; header removal in the spec
routes.

## 10. Acceptance criteria

- `AC-01` `robots.txt` contains no `Host:` directive.
- `AC-02` The existing disallow set (8 routes × 3 prefixes) is unchanged.
- `AC-03` `/spec` and `/spec/agent` return `X-Robots-Tag: noindex` when
  `runtime.specPublicEnabled` is true.
- `AC-04` `openGraph.alternateLocale` lists every other routed locale.
- `AC-05` The reasoning for header-over-`Disallow` is recorded in the code.

## 11. Review outcome

The adversarial pass changed one decision:

1. **`Disallow: /spec` was the first draft.** It is the intuitive answer and the
   wrong one: `Disallow` blocks crawling, which prevents the `noindex` header
   from being seen and can still leave the URL indexed without a snippet. The
   plan uses `X-Robots-Tag` and records _why_, because the next reviewer will
   otherwise "simplify" it back.
