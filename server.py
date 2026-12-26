"""Single-process FastAPI demo. PostgreSQL is the source of live results."""
import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from random import Random
from typing import Literal

import psycopg
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from engine import generate, analyze, train

ROOT = Path(__file__).parent
rng = Random(82)
public = os.getenv('PUBLIC_DEMO','1') != '0'
mode = 'normal'
cycle = ['normal','payments','normal','inventory','normal','auth-service']


async def connect():
    return await psycopg.AsyncConnection.connect(os.environ['DATABASE_URL'], row_factory=dict_row)


async def record(rows, source):
    metrics, findings = await asyncio.to_thread(analyze, model, rows)
    async with await connect() as db:
        cur = await db.execute('INSERT INTO batches(source,metrics,findings) VALUES (%s,%s,%s) RETURNING id',
                               (source, Jsonb(metrics), Jsonb(findings)))
        key = (await cur.fetchone())['id']
        async with db.cursor() as cursor:
            await cursor.executemany('INSERT INTO events VALUES (%s,%s,%s,%s,%s,%s)',
                                     [(key,*row) for row in rows])
        if key % 50 == 0:
            await db.execute('DELETE FROM batches WHERE id <= %s', (key-(150 if public else 1000),))
    return key


async def producer():
    global mode
    tick = 0
    while True:
        await asyncio.sleep(3)
        if public:
            tick += 1
            mode = cycle[(tick // 3) % len(cycle)]
        if mode != 'external':
            try:
                await record(generate(rng, mode), 'simulator')
            except Exception:
                logging.exception('Batch failed')


@asynccontextmanager
async def lifespan(app):
    global model
    model = await asyncio.to_thread(train)
    async with await connect() as db:
        await db.execute((ROOT/'schema.sql').read_text())
    await record(generate(rng), 'simulator')
    task = asyncio.create_task(producer())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(lifespan=lifespan, openapi_url=None if public else '/openapi.json')


@app.post('/api/scenario/{name}')
async def scenario(name: Literal['normal','payments','inventory','auth-service','external']):
    global mode
    if public:
        raise HTTPException(403,'Read-only demo')
    mode = name
    return {'mode':mode}


class Event(BaseModel):
    trace: str = Field(pattern=r'^[a-zA-Z0-9_-]{1,64}$')
    service: Literal['payments','inventory','auth-service','api-gateway']
    status: int = Field(ge=100,le=599)
    latency_ms: int = Field(ge=0,le=3600000)
    message: str = Field(min_length=1,max_length=160)


@app.post('/api/events')
async def ingest(events: list[Event]):
    if public:
        raise HTTPException(403,'Read-only demo')
    if not 1 <= len(events) <= 2000 or len({(e.trace,e.service) for e in events}) != len(events):
        raise HTTPException(422,'Supply 1–2000 unique trace/service pairs')
    rows = [(e.trace,e.service,e.status,e.latency_ms,e.message) for e in events]
    return {'id':await record(rows,'API')}


@app.get('/api/batches/{key}')
async def detail(key:int):
    async with await connect() as db:
        row = await (await db.execute('SELECT * FROM batches WHERE id=%s',(key,))).fetchone()
        if not row:
            raise HTTPException(404,'Batch expired')
        row['events'] = await (await db.execute(
            'SELECT * FROM events WHERE batch_id=%s ORDER BY status<500,trace,service DESC',(key,))).fetchall()
        return row


@app.get('/health')
async def health():
    async with await connect() as db:
        await db.execute('SELECT id FROM batches ORDER BY id DESC LIMIT 1')
    return {'status':'ok'}


@app.get('/api/live')
async def live():
    async def stream():
        previous = None
        idle = 0
        while True:
            async with await connect() as db:
                history = await (await db.execute('SELECT * FROM batches ORDER BY id DESC LIMIT 45')).fetchall()
            token = (history[0]['id'],mode)
            if token != previous or idle >= 12:
                yield 'data: '+json.dumps(dict(history=history,mode=mode,public=public),default=str)+'\n\n'
                previous, idle = token, 0
            idle += 1
            await asyncio.sleep(1)
    return StreamingResponse(stream(),media_type='text/event-stream',
                             headers={'Cache-Control':'no-cache','X-Accel-Buffering':'no'})


app.mount('/', StaticFiles(directory=ROOT/'static',html=True))
