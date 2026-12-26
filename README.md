# LogLens Pro

**A gateway returns HTTP 502. Which service should you investigate first?**

[Try the interactive replay](https://amruthavarshini111.github.io/loglens-pro/) · [Watch the 35-second demo](docs/demo.mp4) · [Explore the SQL archive](https://amruthavarshini111.github.io/loglens-pro/archive.html) · [View test results](evaluation.txt)

LogLens tracks errors and latency across four services. It uses Isolation Forest to flag unusual traffic, then matches failed requests by trace ID to identify a likely source. When the evidence points to multiple services, LogLens leaves the cause open.

[![Payment timeouts and gateway errors in the LogLens incident replay](docs/preview.jpg)](https://amruthavarshini111.github.io/loglens-pro/)

## Investigate a failure in under a minute

1. Choose **Payment timeouts** and select **Inspect trace**. The same request shows a 504 in payments and a 502 at the gateway.
2. Switch to **Inventory pool exhaustion**. The gateway still reports a 502, but the matching traces now point to inventory.
3. Open **Archive & SQL → SQL lab**. The timeout query finds **193 payment timeouts** among 42,868 synthetic events, with an average latency of 3,110 ms.

The browser demo replays 36 precomputed batches and runs SQL locally against a separate SQLite snapshot. The Docker app processes new events through FastAPI and PostgreSQL.

## Engineering decisions

| Challenge | Implementation |
| --- | --- |
| Distinguish an unusual reading from an incident | Score the 5xx error rate, mean latency and p95 latency with Isolation Forest. Require repeated slow failures before raising an alert. |
| Identify a likely source | Compare gateway and downstream spans by trace ID, duration, status and message. Require one service to meet the evidence thresholds. |
| Keep events and findings consistent | Write each batch in one PostgreSQL transaction. A composite primary key rejects duplicate spans. |
| Stream updates to the dashboard | Send recent batches over Server-Sent Events. Pausing the view keeps collection running. |
| Investigate historical logs | Run read-only SQLite queries in a Web Worker. Use `EXPLAIN QUERY PLAN` to inspect index usage. |

## Evaluation

Across **1,600 synthetic batches**, the raw model flagged 47 healthy service observations. The final alert rules filtered out all 47. The cost was lower sensitivity to milder incidents.

| Test | Batches | Affected observations detected | Recall | False alerts |
| --- | ---: | ---: | ---: | ---: |
| Severe failures | 1,200 | 1,800 / 1,800 | 100% | 0 |
| Milder failures | 400 | 298 / 600 | 49.7% | 0 |

In the milder test, LogLens named the correct service in 46 of 300 fault batches and withheld attribution in the other 254. These results measure controlled simulations. Real traffic may produce different results.

[Detection logic](engine.py) · [Evaluation script](evaluate.py) · [Negative controls](test_rules.py) · [Database schema](schema.sql)

## Run the live stack

With Docker and Compose v2 installed, run the following from the repository root.

```sh
sh verify.sh
```

The script builds the containers, waits for health checks, tests the three incident scenarios and runs the evaluation. Open [the local dashboard](http://localhost:8000) when the checks finish. Run `docker compose down` to stop it.

For the browser-only replay, run `python3 -m http.server 8080 --directory docs` and open [the replay](http://localhost:8080). To publish it with GitHub Pages, select the `main` branch and `/docs` folder.

<details>
<summary><strong>Architecture and API</strong></summary>

```mermaid
flowchart TD
  A[Simulator or HTTP input] --> B[FastAPI]
  B --> C[Isolation Forest]
  C --> D[Latency and error checks]
  B --> E[Trace matching]
  D --> F[Service attribution]
  E --> F
  F --> G[(PostgreSQL)]
  G --> H[Server-Sent Events]
  H --> I[Live dashboard]
```

## How data moves

FastAPI generates traffic roughly every three seconds. POST /api/events also accepts a JSON array of spans. Select API events only to stop automatic generation. This mode resets on restart. External callers must send a complete batch and match the four supported service names. Small batches, unusual loads or other systems can produce unreliable scores.

    curl -X POST http://localhost:8000/api/events -H 'Content-Type: application/json' -d '[{"trace":"demo01","service":"payments","status":200,"latency_ms":95,"message":"OK"},{"trace":"demo01","service":"api-gateway","status":200,"latency_ms":110,"message":"OK"}]'

Each write commits events and analysis in one PostgreSQL transaction. The composite key prevents duplicate spans within a batch. GET /api/live checks PostgreSQL every second per client and delivers the latest 45 batches via Server-Sent Events. The view can pause while collection continues. GET /api/batches/{id} returns the matching rows. Every 50 batches the service prunes IDs older than the latest 1,000 locally or 150 in public demo mode. The design targets local demos. A busy deployment would need authentication, connection pooling, a dedicated collector and shared stream fan-out.


</details>

<details>
<summary><strong>Reproduce the benchmark and inspect thresholds</strong></summary>

## Evaluation and tests

From another terminal with the app running, use these commands. The smoke test changes the traffic mode and adds synthetic rows, so run it on a demo instance.

    docker compose exec app python smoke.py
    docker compose exec app python evaluate.py

For native Python use python smoke.py and python evaluate.py in the activated environment. See evaluation.txt for the recorded run.

### Precision-first alert policy

The Isolation Forest trains on 800 normal service observations from 200 simulated batches with seed 41. Features are 5xx fraction, mean latency and p95 latency. The contamination parameter is 0.015. A negative decision margin is a candidate, not an alert. The post-filter requires at least 20 spans, a 10% error rate, a p95 of at least one second and at least four slow errors representing at least 8% of spans. A slow error takes at least one second.

Suspected origins require alerts on both gateway and downstream service, matching trace IDs, and downstream latency no greater than gateway latency. The same downstream status and message must appear on at least five correlated slow failures covering at least 80% of the service failures and 60% of the gateway failures. With multiple qualifying origins the system abstains. A diagnosis identifies the suspected service, not a verified underlying cause.

### Reproducible synthetic results

| Seed | Batches | Raw model false positives | Final false alerts | Detected / affected observations | Wrong service / diagnoses issued | Fault batches without diagnosis |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 731, original severe benchmark | 200 | 5 | 0 | 300 / 300 | 0 / 150 | 0 |
| 20261226, new severe benchmark | 1,000 | 31 | 0 | 1,500 / 1,500 | 0 / 750 | 0 |
| 123456, milder stress test | 400 | 11 | 0 | 298 / 600 | 0 / 46 | 254 |

Each batch has four observations. Every injected batch labels the chosen service and gateway as affected, independent of how many requests fail. Per-request injection probability for the chosen service is 68% in the severe test and 18% in the milder test. No fault label is passed to inference. The alert policy reached 100% observed precision on each run. Mild recall was 49.7%. A withheld diagnosis does not count as correct. These controlled tests share one generator, with distinctly slow injected faults. Real traffic, benign correlated slowdowns or incorrect instrumentation could produce false positives and incorrect attributions. No guarantees apply to future data. The policy can miss fast errors, low volumes and single-service failures.


</details>

<details>
<summary><strong>Native setup, optional hosting and file guide</strong></summary>

## Deploy on Render

Put this folder’s contents at the root of a repository, with render.yaml at its top level. Connect it through New → Blueprint in Render and review the free Singapore web service and free managed PostgreSQL database before applying. Use a fresh database exclusively for generated demo traffic. Free Render PostgreSQL expires after 30 days. Plan migration before expiry. The free web service can sleep when idle.

The Docker image defaults to PUBLIC_DEMO=1. It rotates through simulated incidents, serves read-only views and rejects scenario changes and log ingestion. Never use a database containing private data. Use one process. Run python3 public_check.py https://YOUR-SERVICE.onrender.com to check the deployed demo after it starts. The smoke test below is for local mode only.

### Native setup

With Python 3.12 and an empty PostgreSQL 16 database, set `DATABASE_URL` to your local connection string.

    python3 -m venv .venv
    source .venv/bin/activate
    python -m pip install -r requirements.txt
    PUBLIC_DEMO=0 python -m uvicorn server:app --host 127.0.0.1 --port 8000

Use one worker. The app creates its tables and indexes during startup. Use a dedicated database. The demo prunes old batches automatically. The Compose password is for this isolated local demo only. No authentication is configured. Keep it local and use synthetic or sanitized input.

## Files

- engine.py generates spans, trains the model and correlates failures.
- server.py and schema.sql implement streaming, ingestion, storage and retention.
- static/index.html and live.js implement the live monitor.
- static/archive.html, app.js, query.js and logs.db contain the historical demo. Running python seed.py replaces that snapshot. The bundled sql.js runtime licence is in static/LICENSE.txt.

- `docs/` contains the GitHub Pages replay, walkthrough and SQLite archive. Run `python make_replay.py` to regenerate the recorded batches.

</details>
