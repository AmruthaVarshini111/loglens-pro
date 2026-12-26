"""Score the same decision function as live inference, vectorizing forest scoring."""
from random import Random
from collections import Counter
from engine import train, generate, grouped, features, decide, SERVICES

def evaluate(model, seed, count, probability):
    rng = Random(seed)
    counts = Counter(TP=0, TN=0, FP=0, FN=0)
    for fault in ['normal', *SERVICES]:
        batches = []
        data = []
        for _ in range(count):
            rows = generate(rng, fault, probability=probability)
            groups = grouped(rows)
            values = [features(g) for g in groups.values()]
            batches.append((rows,groups,values))
            data.extend(values)
        scores = model.decision_function(data).reshape(count,4)
        for (rows,groups,values), margins in zip(batches,scores):
            metrics, findings = decide(rows,groups,values,margins)
            for item, margin in zip(metrics,margins):
                truth = fault!='normal' and item['service'] in (fault,'api-gateway')
                counts['raw FP'] += int(margin < 0 and not truth)
                flag = item['anomaly']
                counts['TP' if flag and truth else 'FP' if flag else 'FN' if truth else 'TN'] += 1
            counts['wrong diagnoses'] += sum(f['service']!=fault for f in findings)
            counts['correct diagnoses'] += sum(f['service']==fault for f in findings)
            counts['abstained on fault'] += int(fault!='normal' and not findings)
    print(f'Seed {seed}, {count*4} batches, injection probability {probability}')
    print(dict(counts))
    tp=counts['TP']
    print('Precision',tp/(tp+counts['FP']) if tp+counts['FP'] else 'undefined','Recall',tp/(tp+counts['FN']))
    return counts

if __name__=='__main__':
    model=train()
    evaluate(model,731,50,.68)
    evaluate(model,20261226,250,.68)
    evaluate(model,123456,100,.18)
