"""Generate service traces and score request batches without scenario labels."""
from collections import Counter, defaultdict
from random import Random
from statistics import mean
from uuid import uuid4

import numpy as np
from sklearn.ensemble import IsolationForest

SERVICES = ['payments', 'inventory', 'auth-service']
FAULTS = {
    'payments': (504, 'Provider deadline exceeded', 'Check payment provider latency and timeout settings.'),
    'inventory': (503, 'Database pool exhausted', 'Inspect active connections and slow inventory queries.'),
    'auth-service': (502, 'Identity upstream unavailable', 'Check the identity endpoint and upstream health.'),
}


def generate(rng, fault='normal', n=30, probability=.68):
    rows = []
    for service in SERVICES:
        for _ in range(n):
            trace = uuid4().hex[:12]
            latency = int(rng.lognormvariate(4.45, .48))
            status, message = (500, 'Internal error') if rng.random() < .018 else (200, 'OK')
            if fault == service and rng.random() < probability:
                status, message, _ = FAULTS[service]
                latency += rng.randint(1100, 3200)
            rows.append((trace, service, status, latency, message))
            rows.append((trace, 'api-gateway', 502 if status >= 500 else 200,
                         latency + rng.randint(6, 24), 'Downstream failure' if status >= 500 else 'OK'))
    return rows


def features(rows):
    times = [r[3] for r in rows]
    return [mean(r[2] >= 500 for r in rows), mean(times), float(np.percentile(times, 95))]


def grouped(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row[1]].append(row)
    return groups


def train():
    rng = Random(41)
    normal = [features(g) for _ in range(200) for g in grouped(generate(rng)).values()]
    return IsolationForest(n_estimators=100, contamination=.015, random_state=41).fit(normal)


def analyze(model, rows):
    groups = grouped(rows)
    values = [features(g) for g in groups.values()]
    margins = model.decision_function(values)
    return decide(rows, groups, values, margins)


def decide(rows, groups, values, margins):
    """Confirm joint degradation. No simulator metadata or scenario label is used."""
    metrics = []
    for service, (rate, avg, p95), margin in zip(groups, values, margins):
        size = len(groups[service])
        slow_errors = sum(r[2] >= 500 and r[3] >= 1000 for r in groups[service])
        alert = (margin < 0 and size >= 20 and rate >= .10 and p95 >= 1000
                 and slow_errors >= max(4, .08 * size))
        metrics.append(dict(service=service, errors=round(rate*100, 1), avg=round(avg),
                            p95=round(p95), anomaly=bool(alert), slow_errors=slow_errors,
                            margin=round(float(margin), 4), count=size))
    # Both ends of the trace must show a confirmed incident.
    if not any(m['service']=='api-gateway' and m['anomaly'] for m in metrics):
        return metrics, []
    gateway = {t:ms for t,s,code,ms,_ in rows if s=='api-gateway' and code>=500}
    candidates = []
    for m in metrics:
        service = m['service']
        if service not in FAULTS or not m['anomaly']:
            continue
        failed = [r for r in groups[service] if r[2]>=500]
        evidence = [r for r in failed if r[0] in gateway and 1000 <= r[3] <= gateway[r[0]]]
        if not evidence:
            continue
        (code, reason), hits = Counter((r[2],r[4]) for r in evidence).most_common(1)[0]
        if hits < 5 or hits < .8*len(failed) or hits < .6*len(gateway):
            continue
        advice = (FAULTS[service][2] if (code, reason)==FAULTS[service][:2]
                  else 'Inspect the matched spans. The underlying cause is unknown.')
        candidates.append(dict(service=service, reason=reason, status=code, hits=hits,
                               total=len(gateway), advice=advice,
                               trace=next(r[0] for r in evidence if (r[2],r[4])==(code,reason))))
    return metrics, candidates if len(candidates)==1 else []
