/**
 * Per-session credit spend with a durable copy.
 *
 * The footer pill reads one number per session ("本会话 3.2"): the sum of the
 * `usage.credit` every completion reports. It used to live in a single in-memory
 * Map, so restarting DSH threw the whole statistic away and a resumed session
 * started from 0 again. This store keeps the same view but writes it to the
 * plugin's own settings record, the way the check-in record is kept: only the
 * session id, the accumulated credits, the account and model that spent them,
 * and a timestamp; token material stays in the credential store.
 *
 * Freshness rules, all applied on write so the record stays bounded:
 * at most `max` sessions and nothing whose last spend is older than `keepMs`.
 *
 * The same `add()` also feeds a per-day, per-account ledger, which is what the
 * Settings page's "today" column and its total read. A session bucket cannot
 * answer that question: a conversation that spans midnight would put every credit
 * it ever spent on the day it was last touched. The ledger keeps one bucket per
 * UTC+8 calendar day (the upstream's own day boundary, shared with the daily
 * check-in) for the last `MAX_DAYS` days, and nothing else.
 *
 * @module dsh-workbuddy-switch/session-credits
 */

import { REALM_UTC_OFFSET_MS } from './config.js'

/** Sessions kept in the record; the least recently active is dropped first. */
const MAX_SESSIONS = 200
/** A session whose last spend is older than this is pruned when the record is rewritten. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000
/** Session keys are harness session ids; only those earn a record slot. */
const SESSION_KEY_PATTERN = /^[\w.:-]{1,200}$/u
/** Bucket used when the harness hands over no session id at all. */
const FALLBACK_KEY = 'unknown'
/** Window that coalesces spend writes: one record rewrite per window, not per turn. */
const SAVE_DEBOUNCE_MS = 2000
/** Days kept in the ledger; the settings page only ever reads today's bucket. */
const MAX_DAYS = 10
/** A ledger day key is the upstream's UTC+8 calendar day. */
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u
/** Ledger account keys are account ids; anything else was not written by us. */
const ACCOUNT_KEY_PATTERN = /^[\w.:-]{1,200}$/u
/** Ledger bucket for a turn whose account is not known. */
const FALLBACK_ACCOUNT = 'unknown'

/** Read a record payload as an object (the store may hand back JSON text). */
function payloadObject(record) {
  if (record === undefined || record === null) return undefined
  const payload = record.payload
  if (typeof payload === 'string') {
    try {
      const parsed = JSON.parse(payload)
      return typeof parsed === 'object' && parsed !== null ? parsed : undefined
    } catch {
      return undefined
    }
  }
  return typeof payload === 'object' && payload !== null ? payload : undefined
}

/** Credits are shown with two decimals; keep the stored value on that grid. */
function round2(value) {
  return Math.round(value * 100) / 100
}

/** Bucket key for one session id; an unexpected shape still yields a key. */
function keyOf(sessionId) {
  if (sessionId === undefined || sessionId === null) return FALLBACK_KEY
  const raw = String(sessionId)
  return SESSION_KEY_PATTERN.test(raw) ? raw : FALLBACK_KEY
}

/** A stored object, or an empty one when the record holds something else. */
function objectOf(value) {
  return typeof value === 'object' && value !== null ? value : {}
}

/**
 * The upstream calendar day (`YYYY-MM-DD`, UTC+8) one instant belongs to. The
 * ledger shares this boundary with the daily check-in, so "today" means the same
 * day in the table's check-in column and in its spend column.
 */
function dayKeyOf(at) {
  return new Date(at + REALM_UTC_OFFSET_MS).toISOString().slice(0, 10)
}

/** One day ledger as the record stores it: `{dayKey: {accountId: credits}}`. */
function ledgerPayload(daily) {
  const payload = {}
  for (const [day, bucket] of daily) {
    const accounts = {}
    for (const [id, credits] of bucket) accounts[id] = credits
    payload[day] = accounts
  }
  return payload
}

/**
 * Merge two day ledgers. Both sides count spend that already happened — this
 * process recorded some of it, another process or DSH profile the rest — so the
 * larger number per day and account is the merged truth; summing would count the
 * same turn twice.
 */
function mergeDaily(existing, incoming) {
  const left = objectOf(existing)
  const right = objectOf(incoming)
  const merged = {}
  for (const day of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (DAY_KEY_PATTERN.test(day) !== true) continue
    const accounts = {}
    for (const [id, credits] of Object.entries(objectOf(left[day]))) {
      if (ACCOUNT_KEY_PATTERN.test(id) !== true) continue
      if (Number.isFinite(credits) === true && credits > 0) accounts[id] = credits
    }
    for (const [id, credits] of Object.entries(objectOf(right[day]))) {
      if (ACCOUNT_KEY_PATTERN.test(id) !== true) continue
      if (Number.isFinite(credits) !== true || credits <= 0) continue
      accounts[id] = Math.max(accounts[id] ?? 0, credits)
    }
    merged[day] = accounts
  }
  return merged
}

export class SessionCredits {
  /** @type {Map<string, {credits: number, accountId?: string, model?: string, updatedAt: number}>} */
  #entries = new Map()
  /** Most recently active bucket, for a reader that has no session id. */
  #latest
  /**
   * Per-day, per-account spend, keyed by the UTC+8 day key. Bounded by
   * `MAX_DAYS`: the ledger is a display aid, not an accounting record.
   * @type {Map<string, Map<string, number>>}
   */
  #daily = new Map()
  /** Durable-copy reader, record key, logger and retention knobs. */
  #credentials
  #key
  #logger
  #now
  #max
  #keepMs
  #loaded = false
  #loading
  #saving
  #saveTimer

  /**
   * @param {object} input
   * @param {() => object | undefined} [input.credentials] live credential store reader.
   * @param {string} input.key credential-record key holding the durable copy.
   * @param {{warn?: (message: string) => void}} [input.logger] cordis logger.
   * @param {() => number} [input.now] clock, for tests.
   * @param {number} [input.max] session cap, for tests.
   * @param {number} [input.keepMs] retention window, for tests.
   */
  constructor({ credentials, key, logger, now = Date.now, max = MAX_SESSIONS, keepMs = KEEP_MS } = {}) {
    if (typeof key !== 'string' || key.length === 0) throw new TypeError('SessionCredits needs a record key')
    this.#credentials = credentials
    this.#key = key
    this.#logger = logger
    this.#now = now
    this.#max = max
    this.#keepMs = keepMs
  }

  /** Resolves once the durable copy has been read; it always resolves. */
  get ready() {
    return this.#load()
  }

  /**
   * Accumulate one request's spend into its session bucket and schedule the
   * durable copy. Resolves immediately: the write happens in a coalesced window
   * and `flush()` waits for it. Failures are logged and swallowed, so a bookkeeping
   * miss leaves the already-streamed completion untouched.
   *
   * @param {string | undefined} sessionId harness session id.
   * @param {{credit: number, accountId?: string, model?: string}} spend
   */
  async add(sessionId, { credit, accountId, model }) {
    await this.#load()
    const key = keyOf(sessionId)
    const entry = this.#entries.get(key) ?? { credits: 0, accountId: undefined, model: undefined, updatedAt: 0 }
    const gained = Number.isFinite(credit) && credit > 0
    if (gained) {
      entry.credits += credit
      this.#recordDaily(credit, accountId)
    }
    entry.accountId = accountId ?? entry.accountId
    entry.model = model ?? entry.model
    entry.updatedAt = this.#now()
    this.#entries.set(key, entry)
    this.#latest = key
    this.#prune()
    // A zero-spend turn skips the disk write.
    if (gained) this.#scheduleSave()
  }

  /**
   * Coalesce durable writes.
   *
   * Every spent turn used to rewrite the whole (up to 200-session) record and
   * wait for that write to land, so the caller's latency tracked the store and N
   * turns produced N whole-record writes. One write per window is enough: the
   * pill re-reads the in-memory number, not the record.
   */
  #scheduleSave() {
    if (this.#saveTimer !== undefined) return
    this.#saveTimer = setTimeout(() => {
      this.#saveTimer = undefined
      void this.#queueSave()
    }, SAVE_DEBOUNCE_MS)
    // Deliberately NOT unref'ed: the pending write must land even when the
    // process is on its way out, and it costs at most one debounce window.
  }

  /** Write any pending spend now and wait for it (plugin teardown). */
  async flush() {
    if (this.#saveTimer !== undefined) {
      clearTimeout(this.#saveTimer)
      this.#saveTimer = undefined
      void this.#queueSave()
    }
    await this.#saving
  }

  /**
   * One session's accumulated spend, restoring the durable copy first so a cold
   * process answers with the numbers the previous process recorded.
   *
   * @param {string | undefined} sessionId harness session id; omitted means "the
   *   most recently active session".
   * @returns {Promise<{sessionId: string, credits: number, accountId?: string, model?: string, updatedAt?: string} | undefined>}
   */
  async usage(sessionId) {
    await this.#load()
    const key = sessionId === undefined || sessionId === null || sessionId === '' ? this.#latest : keyOf(sessionId)
    if (key === undefined) return undefined
    const entry = this.#entries.get(key)
    if (entry === undefined) return { sessionId: key, credits: 0 }
    return {
      sessionId: key,
      credits: round2(entry.credits),
      ...(entry.accountId === undefined ? {} : { accountId: entry.accountId }),
      ...(entry.model === undefined ? {} : { model: entry.model }),
      ...(entry.updatedAt > 0 ? { updatedAt: new Date(entry.updatedAt).toISOString() } : {}),
    }
  }

  /**
   * What every account spent on one day, for the Settings page's "today" column
   * and the total in its toolbar. Restores the durable copy first, so a cold
   * process answers with the days the previous process recorded.
   *
   * @param {string} [dayKey] `YYYY-MM-DD`; omitted means the current UTC+8 day.
   * @returns {Promise<{day: string, total: number, accounts: Record<string, number>}>}
   */
  async daily(dayKey) {
    await this.#load()
    const day = typeof dayKey === 'string' && DAY_KEY_PATTERN.test(dayKey) === true ? dayKey : dayKeyOf(this.#now())
    const bucket = this.#daily.get(day)
    if (bucket === undefined) return { day, total: 0, accounts: {} }
    let total = 0
    const accounts = {}
    for (const [id, credits] of bucket) {
      const shown = round2(credits)
      accounts[id] = shown
      total += shown
    }
    return { day, total: round2(total), accounts }
  }

  /** Add one turn's spend to the day ledger of the current UTC+8 day. */
  #recordDaily(credit, accountId) {
    const day = dayKeyOf(this.#now())
    const bucket = this.#daily.get(day) ?? new Map()
    const id = typeof accountId === 'string' && accountId.length > 0 ? accountId : FALLBACK_ACCOUNT
    bucket.set(id, (bucket.get(id) ?? 0) + credit)
    this.#daily.set(day, bucket)
    this.#pruneDaily()
  }

  /** Keep only the newest `MAX_DAYS` day buckets. */
  #pruneDaily() {
    if (this.#daily.size <= MAX_DAYS) return
    const ordered = [...this.#daily.keys()].sort()
    for (const day of ordered.slice(0, ordered.length - MAX_DAYS)) this.#daily.delete(day)
  }

  /** Drop everything that is outside the retention window or above the cap. */
  #prune() {
    const cutoff = this.#now() - this.#keepMs
    for (const [key, entry] of this.#entries) {
      if (entry.updatedAt < cutoff) this.#entries.delete(key)
    }
    if (this.#entries.size <= this.#max) return
    const ordered = [...this.#entries.entries()].sort((left, right) => left[1].updatedAt - right[1].updatedAt)
    for (const [key] of ordered.slice(0, this.#entries.size - this.#max)) this.#entries.delete(key)
  }

  /** Serialize the durable copy behind any in-flight write. */
  #queueSave() {
    const run = async () => {
      const credentials = this.#credentials?.()
      if (credentials === undefined) return
      this.#prune()
      const sessions = {}
      for (const [key, entry] of this.#entries) {
        sessions[key] = {
          // Store the exact sum: rounding here would let a few thousand turns
          // drift away from the number the process actually accumulated.
          credits: entry.credits,
          updatedAt: entry.updatedAt,
          ...(entry.accountId === undefined ? {} : { accountId: entry.accountId }),
          ...(entry.model === undefined ? {} : { model: entry.model }),
        }
      }
      this.#pruneDaily()
      const daily = ledgerPayload(this.#daily)
      const payload = {
        version: 2,
        updatedAt: this.#now(),
        ...(this.#latest === undefined ? {} : { latestSessionId: this.#latest }),
        sessions,
        daily,
      }
      // Merge under the provider's lock: another process (or a second DSH
      // profile) may have recorded its own sessions since this one loaded, and a
      // whole-record replace erased them.
      await credentials.modifyRecord(this.#key, async (current) => {
        const stored = payloadObject(current)
        const existing = stored?.sessions
        const merged = typeof existing === 'object' && existing !== null ? { ...existing, ...sessions } : sessions
        return { kind: 'grant', payload: { ...payload, sessions: merged, daily: mergeDaily(stored?.daily, daily) } }
      })
    }
    this.#saving = (this.#saving ?? Promise.resolve())
      .then(run, run)
      .catch((error) => this.#logger?.warn?.(`llm-workbuddy: could not persist the session spend: ${error.message}`))
    return this.#saving
  }

  /** Read the durable copy once per process; a bad record reads as "nothing stored". */
  #load() {
    if (this.#loaded) return Promise.resolve()
    if (this.#loading !== undefined) return this.#loading
    this.#loading = (async () => {
      const credentials = this.#credentials?.()
      if (credentials === undefined) {
        this.#loaded = true
        return
      }
      let stored
      try {
        const records = await credentials.listRecords()
        const hit = records.find((record) => String(record.key) === this.#key)
        if (hit !== undefined) stored = payloadObject(await credentials.readRecord(hit.key))
      } catch (error) {
        this.#logger?.warn?.(`llm-workbuddy: could not read the session spend: ${error.message}`)
      }
      this.#restore(stored)
      this.#loaded = true
    })()
    return this.#loading
  }

  /** Merge the stored day ledger into the in-memory one, dropping what expired. */
  #restoreDaily(stored) {
    const days = objectOf(stored?.daily)
    for (const [day, accounts] of Object.entries(days)) {
      if (DAY_KEY_PATTERN.test(day) !== true) continue
      const bucket = new Map()
      for (const [id, credits] of Object.entries(objectOf(accounts))) {
        if (ACCOUNT_KEY_PATTERN.test(id) !== true) continue
        if (Number.isFinite(credits) !== true || credits <= 0) continue
        bucket.set(id, credits)
      }
      // A day this process already spent on keeps its own (larger) numbers.
      const mine = this.#daily.get(day)
      if (mine !== undefined) {
        for (const [id, credits] of bucket) mine.set(id, Math.max(mine.get(id) ?? 0, credits))
      } else if (bucket.size > 0) this.#daily.set(day, bucket)
    }
    this.#pruneDaily()
  }

  /** Merge one stored payload into the in-memory map. */
  #restore(stored) {
    const sessions = typeof stored?.sessions === 'object' && stored.sessions !== null ? stored.sessions : {}
    const cutoff = this.#now() - this.#keepMs
    for (const [key, entry] of Object.entries(sessions)) {
      if (SESSION_KEY_PATTERN.test(key) !== true) continue
      if (typeof entry !== 'object' || entry === null) continue
      const credits = Number.isFinite(entry.credits) && entry.credits > 0 ? entry.credits : 0
      const updatedAt = Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0
      if (updatedAt < cutoff) continue
      this.#entries.set(key, {
        credits,
        updatedAt,
        ...(typeof entry.accountId === 'string' && entry.accountId.length > 0 ? { accountId: entry.accountId } : {}),
        ...(typeof entry.model === 'string' && entry.model.length > 0 ? { model: entry.model } : {}),
      })
    }
    this.#prune()
    this.#restoreDaily(stored)
    const storedLatest = typeof stored?.latestSessionId === 'string' ? stored.latestSessionId : undefined
    this.#latest =
      storedLatest !== undefined && this.#entries.has(storedLatest)
        ? storedLatest
        : [...this.#entries.entries()].sort((left, right) => right[1].updatedAt - left[1].updatedAt)[0]?.[0]
  }
}

