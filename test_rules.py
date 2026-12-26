"""Negative controls including high latencies and conflicting evidence."""
from random import Random
from engine import train,analyze,generate

model=train()
rows=generate(Random(9),'payments')
def check(events, expect_alert=False, expect_cause=False):
    metrics, findings=analyze(model,events)
    assert any(m['anomaly'] for m in metrics)==expect_alert
    assert bool(findings)==expect_cause
check(rows,True,True)
check([(t,s,c,80,m) for t,s,c,l,m in rows])
check([(t,s,200,l,m) for t,s,c,l,m in rows])
check(rows[:12])
check([(t+'x' if s=='api-gateway' else t,s,c,l,m) for t,s,c,l,m in rows],True)
check([(t,s,c,l,t) for t,s,c,l,m in rows],True)
check(rows+[(t,'inventory',c,l,m) for t,s,c,l,m in rows if s=='payments'],True)
print('Passed 1 positive and 6 negative controls')
