# Deploying a Web App: Research Notes

Researched December 2026. Prices and free-tier limits change often, and some figures below come from third-party summaries rather than the providers' own pages; confirm on the provider's pricing page before relying on a number. Sources are listed at the end.

This document is general reference material. The last section describes how it relates to Grapht, without making decisions; those belong in the spec (`specs/`).

---

## 1. The pieces of a deployed web app

A typical small web app has four parts that each need a home:

| Part | What it is | Where it usually runs |
|---|---|---|
| Frontend | Built static files (HTML, JS, CSS) from a framework like React | A static host or CDN |
| Backend / API | A long-running server process (e.g. FastAPI under uvicorn) | A PaaS, a container platform, or a server |
| Database | Where data lives; must survive redeploys | A managed database service |
| Domain + DNS | The name users type, and the records that point it at the hosts | A registrar plus a DNS provider |

Everything else (CI/CD, monitoring, backups) exists to keep those four working.

---

## 2. Core concepts

### Origins and CORS
- An **origin** is scheme + host + port: `https://app.example.com` and `https://api.example.com` are different origins.
- Browsers let a page read responses only from its own origin, unless the other server opts in with **CORS** headers (`Access-Control-Allow-Origin`, etc.).
- With **no** CORS configuration, the browser's default applies: other sites cannot read the API's responses. That is the most restrictive setting.
- **Same-origin setups need no CORS.** If the frontend host forwards `/api/*` to the backend (a rewrite or reverse proxy), the browser only ever talks to one origin. Dev servers like Vite do the same with a proxy.
- **Cross-origin setups** (frontend on one domain, API on another) need `CORSMiddleware` (or equivalent) that allows only the exact frontend origin(s), never `*` for an authenticated API.
- **CORS is not API security.** It only governs what browsers allow pages to read. Scripts, curl and other servers can call the API directly; authentication, authorization and rate limiting protect it.
- **CSRF** (cross-site request forgery) is a risk when auth travels in cookies, which browsers attach automatically. Bearer tokens sent in an `Authorization` header are not attached automatically, so CSRF does not apply to them (though tokens in `localStorage` can be read by injected scripts, an XSS concern).

### Reverse proxies and client IPs
When a request passes through a proxy, CDN or platform load balancer, the app sees the proxy's IP address. The real client IP arrives in a header such as `X-Forwarded-For`. Servers must be told to trust it (uvicorn: `--proxy-headers` and `--forwarded-allow-ips`), or anything keyed by IP, like rate limiting, treats all users as one.

### Domains, DNS and HTTPS
1. **Registrar → registry.** You rent a domain yearly from a registrar (Cloudflare, Porkbun, Namecheap, GoDaddy...), which registers it with the registry that runs the ending (Verisign for `.com`, Google for `.app`).
2. **DNS records** point the name at hosts:
   - `A` / `AAAA`: name → IP address
   - `CNAME`: name → another name (e.g. `www` → `myapp.onrender.com`)
   - The bare root domain (`example.com`) cannot use a plain CNAME; providers offer `ALIAS` / "CNAME flattening" or ask for A records.
   - Nameserver (`NS`) records decide which DNS provider answers for the domain.
3. **HTTPS certificates** are free and automatic on essentially every modern host (Let's Encrypt or the platform's own CA). You add the domain in the host's dashboard and set the DNS record it asks for.
4. `.app` and `.dev` are on the browser HSTS preload list: they only work over HTTPS.

### Containers and Docker
- A **Dockerfile** is a recipe; building it produces an **image** (a frozen snapshot of a small Linux system with the runtime, dependencies and code installed); a **container** is a running copy of an image.
- Typical Dockerfile steps: base image (`FROM`), working folder (`WORKDIR`), copy dependency list and install, copy code, run as a non-root user, document the port (`EXPOSE`), start command (`CMD`).
- **Layer caching:** each instruction is a cached layer. Copying the dependency list and installing *before* copying code means code-only changes rebuild in seconds.
- **`.dockerignore`** keeps `.env`, virtualenvs, caches and tests out of the build context, so secrets don't end up in the image.
- **Secrets never go in the image.** They are passed as environment variables at run time.
- Listen on `0.0.0.0` (not `localhost`) inside the container, and read the port from `$PORT` when the platform supplies one (Cloud Run, Render and others do).
- **Multi-stage builds** use one stage to build (e.g. Node running `npm run build`) and copy only the output into a slimmer final stage.
- Containers are not VMs: they share the host kernel and start in about a second. They are also disposable: anything written inside is lost when one is replaced, so data belongs in an external database or volume.
- The main benefit is **portability**: any container host runs the same image the same way, so switching hosts doesn't mean redoing build setup.

### Cold starts and scale-to-zero
Free and serverless tiers often stop the app when idle and start it on the next request. The first visitor waits for the start ("cold start"): from a few seconds (serverless containers) to about a minute (some free PaaS tiers). Anything the app does at startup (connecting to the database, creating indexes) adds to it, and if a dependency is down at startup the app may fail to start at all.

---

## 3. Hosting models

| Model | Examples | You manage | Good for | Trade-offs |
|---|---|---|---|---|
| **PaaS** (push code, it runs) | Render, Railway, Koyeb, Heroku | Almost nothing | Getting live quickly | Free tiers sleep; less control; build config is platform-specific unless you use a Dockerfile |
| **Container platform / serverless containers** | Google Cloud Run, Fly.io, AWS App Runner, Azure Container Apps | A Dockerfile and a few settings | Portable deploys, scale-to-zero, pay-per-use | Needs Docker knowledge; cloud consoles are more complex |
| **Static host / CDN** | Cloudflare (Workers static assets / Pages), Netlify, Vercel, Firebase Hosting, GitHub Pages | Build output | Frontends: fast worldwide, usually free | Static files only; API calls need a rewrite/proxy or CORS |
| **Single service** | Backend also serves the built frontend | One app | One origin, no CORS, one thing to deploy | Mixed Node + Python build; every frontend change redeploys the backend; no CDN caching |
| **VPS** (virtual private server) | Hetzner, DigitalOcean, Oracle Cloud Always Free | OS patching, TLS, restarts, backups, firewall | Learning, full control, low fixed cost | You are the ops team |
| **Kubernetes** | GKE, EKS, self-managed | Clusters, manifests, networking | Large teams, many services | Far more than a small app needs |

---

## 4. Provider notes (December 2026)

### Render
- Static sites are free. Free web services: 512 MB RAM, 0.1 CPU.
- Free web services sleep after **15 minutes** without traffic; waking takes about **a minute**.
- 750 free instance hours per workspace per month; when used up, free services are suspended until the next month.
- Bandwidth reported as 5 GB/month on free (down from 100 GB after an April 2026 change, per a third-party source).
- Custom domains with managed TLS are supported on free plans (exact domain-count limits vary by source).
- Render's own docs say free instances are not for production. Paid instances (e.g. Starter) do not sleep.
- Supports infrastructure-as-code via a `render.yaml` Blueprint and static-site rewrite rules.

### Google Cloud Run
- Runs any container image; scales to zero; cold starts typically a few seconds.
- **Always-free tier** (per billing account, monthly): 2 million requests, 180,000 vCPU-seconds, 360,000 GiB-seconds (request-based billing; instance-based billing pages list 240,000 vCPU-seconds / 450,000 GiB-seconds). Free quotas are priced on us-central1 rates.
- **Egress:** 1 GiB/month free to the internet within North America; transfer to Google Cloud resources in the same region is free.
- **Requires a billing account with a card.** Usage past the free tier is billed; budget alerts notify but do not stop spending. `--max-instances` caps how far a service can scale (and therefore cost).
- Related services: Artifact Registry (stores images; small free storage allowance, so set a cleanup policy), Secret Manager (secrets as env vars), Cloud Build (optional; images can also be built in GitHub Actions).
- Deploy from GitHub Actions using **Workload Identity Federation** instead of storing a service-account key.

### Firebase Hosting (Google)
- Static hosting on Google's CDN with SPA fallback rules and free custom domains + HTTPS.
- Can **rewrite paths to a Cloud Run service** (e.g. `/api/**`), giving a same-origin frontend + backend.
- Linking a Cloud Billing account (needed for Cloud Run) moves the Firebase project to the pay-as-you-go **Blaze** plan, which keeps the free quotas.
- Responses from Cloud Run can be cached by the CDN depending on `Cache-Control`; authenticated API responses should send `Cache-Control: no-store` (or `private`).

### Fly.io
- Runs containers ("Machines") in many regions; can auto-stop and auto-start.
- Legacy Hobby plan (3 free small VMs) stopped being sold in October 2024. Recent reports (late November 2026) say a Free plan returned with about **$5/month** of usage once a card is on file; older sources say no free tier. Verify on fly.io/pricing.
- Cheapest machine reported at about $2/month (256 MB, shared CPU).

### Railway
- Official docs: Hobby plan **$5/month** including $5 of usage; new users get a one-time trial credit. Railway's pricing page also lists a Free plan with about $1/month of usage. Sources conflict on details; verify on railway.com/pricing.

### Koyeb
- One free instance per organization: 512 MB RAM, 0.1 vCPU, 2 GB SSD; **scales to zero after 1 hour** idle (not configurable).
- Reported (third-party, unverified): acquired by Mistral AI in February 2026; card requirements for the free plan are disputed.

### Cloudflare (static frontends)
- New static sites are steered to **Workers with static assets** (Pages still exists). Static asset requests are free.
- SPA fallback must be set explicitly: `assets.not_found_handling = "single-page-application"`.
- A Worker can also forward `/api/*` to a backend elsewhere, keeping a single origin.

### Other static hosts
- Netlify and GitHub Pages offer free static hosting.
- Vercel's free Hobby plan is restricted to personal, non-commercial use under its terms (not re-verified in this research).

### Neo4j AuraDB Free (as an example of a free managed database)
- Limits per the official quotas page: **200,000 nodes, 400,000 relationships**, one database.
- **Pauses automatically after 72 hours of inactivity**; cannot be paused manually.
- A paused Free instance is **deleted after 30 days** (an older blog post said 90). Deleted instances cannot be recovered, including snapshots.
- Takeaway for any free database tier: check pause/deletion rules and backup options before real users' data lives there.

---

## 5. Domains and registrars

- `.com` at a cost-price registrar costs about **$10.11–10.46/year** (Cloudflare Registrar charges registry + ICANN fees with no markup, including renewals). Porkbun and Namecheap are common alternatives; watch for cheap first years with expensive renewals.
- Other endings cost more (rough ranges): `.co` ~$25–30, `.family` ~$25–35, `.io` ~$40–60, `.app` ~$14. Some names are marked "premium" and cost more.
- **Free options** are limited to the host's own subdomain (`*.onrender.com`, `*.pages.dev`, `*.fly.dev`, `*.web.app`, `*.run.app`) or community subdomains like `is-a.dev`, which are meant for personal developer sites. Free-TLD schemes such as Freenom are gone.
- **Taken domains** can only be bought from the owner (directly or via a broker such as Sedo, Namecheap or GoDaddy), at whatever price they set. Short brandable `.com`s typically go for hundreds to thousands of dollars, if they are for sale at all.
- Common workarounds when the `.com` is taken: prefixes/suffixes (`getX.com`, `useX.com`, `Xapp.com`) or a different ending.
- **Checking availability:** the registry's RDAP service (e.g. `https://rdap.verisign.com/com/v1/domain/<name>`, or `https://rdap.org/domain/<name>` for any ending) shows whether a domain is registered, when, through which registrar, and until when, without revealing your search to a reseller.
- Before committing to a brand name, search it alongside your product category and check the trademark database (USPTO in the US).
- Keeping DNS at a neutral provider (e.g. Cloudflare) makes changing hosts a DNS edit rather than a migration.

---

## 6. DevOps practices for a small app going live

- **Configuration in environment variables**, never in code or images ("12-factor" config).
- **Infrastructure as code:** describe the deployment in files (`render.yaml`, `Dockerfile`, `firebase.json`, workflow YAML) rather than dashboard clicks.
- **CI gates CD:** deploy automatically from the main branch only after tests pass.
- **Environments:** local → staging or per-PR preview → production, each with its own database and secrets.
- **Pinned dependencies,** with test/dev tools kept out of production installs, plus automated update PRs (e.g. Dependabot).
- **Health checks** that test real dependencies (e.g. a query against the database), not just "the process is up".
- **Observability:** an uptime monitor (UptimeRobot, Better Stack free tiers) and error tracking (e.g. Sentry's free tier), so problems are noticed before users report them.
- **Backups with a tested restore.** An untested backup isn't a backup.
- **Rollbacks:** know how to redeploy the previous version quickly on your host.
- **Cost safety on pay-as-you-go clouds:** budget alerts plus hard caps such as maximum instance counts.
- **Security basics:** HTTPS everywhere, secrets in a secrets manager or the host's env settings, rate limiting on auth endpoints, least-privilege deploy credentials (short-lived tokens over stored keys).
- **Privacy and legal:** apps storing personal data need a privacy policy and a way to delete accounts and data (GDPR applies to EU users).
- **Choose boring technology:** managed services and a single region first; add complexity when real usage demands it.

### A common path for getting a new project off the ground
1. Live on free tiers with a platform subdomain, to prove the deploy works end to end.
2. Containerize (Dockerfile) so the app is portable between hosts.
3. Buy a domain; keep DNS somewhere neutral.
4. Add CI-gated deploys, a real health check, uptime monitoring and error tracking.
5. Before inviting real users: remove sleep/cold-start pain where it matters, and make sure the database has backups and won't be paused or deleted.
6. Add staging/preview environments as the number of changes grows.
7. Pay for capacity (always-on instances, paid database tier) when usage justifies it.

---

## 7. How this relates to Grapht

A description of where Grapht stands against the topics above, as of December 2026. Decisions belong in the spec.

- **Current deployment:** a Render Blueprint (`render.yaml`) with two services: `grapht-api` (FastAPI, free web service) and `grapht` (React static site). The static site rewrites `/api/*` to `https://grapht-api.onrender.com/api/*` and serves `index.html` for all other paths. The public URL is `grapht.onrender.com`.
- **CORS:** none configured. The app is same-origin by design in both environments: the Render rewrite in production and the Vite dev proxy locally, with every backend route under `/api`. The backend URL is still directly reachable, so JWT auth (and the planned rate limiting) is what protects the API. Auth uses bearer tokens in `localStorage`, so CSRF does not apply.
- **Client IPs:** requests reach the backend through a proxy (the Render rewrite today; Firebase Hosting or another CDN in other setups), which matters for the planned IP-based rate limiting.
- **Cold starts:** the free Render backend sleeps after 15 idle minutes. The FastAPI `lifespan` runs schema setup queries (`ensure_person_indexes`, `ensure_user_constraints`, `ensure_relationship_ids`) on every start, so cold starts include those, and a paused database would block startup.
- **Health check:** `GET /` returns `{"status": "ok"}` without querying Neo4j.
- **Database:** AuraDB Free, subject to the 72-hour pause and 30-day deletion rules; no backups exist in the repo.
- **Dependencies:** `backend/requirements.txt` is unpinned and includes test tools (`pytest`, `httpx`).
- **Containerization:** no Dockerfile yet (planned as Task 5.2).
- **CI:** `.github/workflows/ci.yml` runs unit tests and integration tests (against a throwaway `neo4j:5` service). It has no Docker build or frontend job, and deploys are not gated on it.
- **Domains:** as of 2026-12-07, `grapht.com` (registered 2005, through 2028) and `pardes.com` (registered 1998, through 2029) are taken, as are `grapht.app`, `grapht.dev`, `pardes.app` and `pardesapp.com`. Registry lookups found no registration for `getgrapht.com`, `graphtapp.com`, `grapht.io`, `grapht.co`, `grapht.family`, `getpardes.com`, `pardes.family`, `pardes.co` and `pardes.io`.
- **Topics discussed but not yet decided:** running the backend container on Google Cloud Run with the frontend on Firebase Hosting (rewriting `/api/**` to Cloud Run), and revising Phase 5 of `specs/tasks.md` accordingly.

---

## Sources

- Render: [hostafrica](https://hostafrica.co.za/blog/web-development/render-free-tier-hcode/), [srvrlss.io](https://www.srvrlss.io/provider/render/), [toolpick](https://www.toolpick.dev/reviews/render-review), [justinmckelvey.com](https://justinmckelvey.com/blog/is-render-free)
- Google Cloud Run: [pricing](https://cloud.google.com/run/pricing), [locations](https://docs.cloud.google.com/run/docs/locations?hl=en), [serverless overview](https://cloud.google.com/serverless)
- Firebase Hosting: [pair Cloud Run with Firebase Hosting](https://firebase.google.com/docs/hosting/cloud-run.md.txt), [Cloud Run + Firebase Hosting custom domain](https://cloud.google.com/run/docs/integrate/firebase-hosting?hl=ja), [App Hosting costs](https://firebase.google.com/docs/app-hosting/costs)
- Fly.io: [srvrlss.io](https://www.srvrlss.io/blog/fly-io-pay-as-you-go/), [toolpick](https://www.toolpick.dev/reviews/fly-io-review)
- Railway: [plans docs](https://docs.railway.com/pricing/plans), [pricing](https://railway.com/pricing.md)
- Koyeb: [scale to zero](https://www.koyeb.com/docs/run-and-scale/scale-to-zero), [instances](https://www.koyeb.com/docs/reference/instances)
- Cloudflare: [Workers static assets](https://developers.cloudflare.com/workers/static-assets/), [SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/), [migrate from Pages](https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/), [Registrar](https://www.cloudflare.com/products/registrar/)
- Domains: [cheap domain registration (allaboutcookies)](https://allaboutcookies.org/cheap-domain-registration)
- Neo4j AuraDB: [quotas and limits](https://neo4j.com/docs/aura/quotas-and-limits/), [GraphAcademy: understanding costs](https://graphacademy.neo4j.com/courses/aura-fundamentals/1-introduction/3-understand-costs)
