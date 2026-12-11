/**
 * Client half of `dsh-workbuddy-switch`.
 *
 * Renders the **Settings → WorkBuddy** page (account pool, credits, daily
 * check-in) and the small credits pill under the composer. Everything is plain
 * `React.createElement` because the host loads this file as a lazy client
 * module: React comes from the host module table, no JSX transform, no imports.
 *
 * Layout follows the harness settings shell geometry (188px nav + 564px content
 * column), so the page stays one screen tall with any reasonable account count.
 *
 * @module dsh-workbuddy-switch/client
 */

window.__ModuleLoader__.load({
  id: 'dsh-workbuddy-switch',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const QUOTA_ROUTE = '/llm-workbuddy/quota'
    const API = {
      quota: '/llm-workbuddy/accounts/quota',
      pin: '/llm-workbuddy/accounts/pin',
      unpin: '/llm-workbuddy/accounts/unpin',
      checkin: '/llm-workbuddy/checkin',
      remove: '/llm-workbuddy/accounts/remove',
      loginStart: '/llm-workbuddy/login/start',
      loginStatus: '/llm-workbuddy/login/status',
    }
    const PILL_REFRESH_MS = 60000
    const PAGE_REFRESH_MS = 60000
    /** Balance thresholds that colour the credits column. */
    const LOW_BALANCE = 1000
    const MID_BALANCE = 2000
    /**
     * The two realms the account pool can sign in to. Both serve the same
     * device-authorization flow; only the host differs, and the pool/store side
     * already keeps them apart (`payload.realm`).
     */
    const REALMS = [
      { id: 'cn', label: ['国内版', 'China'], short: ['国内', 'CN'], domain: 'www.workbuddy.cn' },
      { id: 'global', label: ['国际版', 'Global'], short: ['国际', 'Global'], domain: 'www.workbuddy.ai' },
    ]

    /** The realm entry for an id; unknown ids fall back to the CN realm. */
    function realmEntry(realm) {
      return REALMS.find((entry) => entry.id === realm) ?? REALMS[0]
    }

    /** The localised realm name ("国内版" / "国际版"). */
    function realmLabel(realm) {
      const entry = realmEntry(realm)
      return t(entry.label[0], entry.label[1])
    }

    /** The host a realm signs in against, shown so the choice is verifiable. */
    function realmDomain(realm) {
      return realmEntry(realm).domain
    }

    /** The chip-sized realm name ("国内" / "国际"). */
    function realmShort(realm) {
      const entry = realmEntry(realm)
      return t(entry.short[0], entry.short[1])
    }

    /** The realm of one account row, defaulting to the CN realm. */
    function accountRealm(account) {
      return account.realm === 'global' ? 'global' : 'cn'
    }

    /* ── stylesheet ─────────────────────────────────────────────── */

    const CSS_TAG = 'dsh-workbuddy-switch/settings.css'
    const CSS = `
.wb-page{display:flex;flex-direction:column;gap:12px}
.wb-toolbar{display:flex;align-items:center;height:56px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 2px rgba(15,17,21,.05)}
.wb-stat{flex:none;display:flex;align-items:baseline;gap:6px;padding:0 14px;white-space:nowrap}
.wb-stat:first-child{padding-left:16px}
.wb-stat-label{font-size:var(--dsh-content-font-size-secondary,13px);line-height:18px;color:var(--dsw-alias-label-secondary)}
.wb-stat-value{font-size:14px;font-weight:600;line-height:20px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.wb-stat-value.is-ok{color:var(--dsw-alias-state-success-primary)}
.wb-spacer{flex:1;min-width:0}
.wb-toolbar-actions{flex:none;display:flex;align-items:center;gap:6px;padding:0 12px 0 14px}
/* Buttons copy the host's settings controls: a hairline border-l3 outline for
   secondary actions, and the dedicated button tokens for a filled primary one
   (button-primary-fill / -hover / label-primary-foreground) rather than raw brand
   colours, so the button keeps its contrast in both themes. */
/* Geometry is the host's own: 36px tall, radius-md, 14px side padding, border-box
   — the sizes its settings sections use, so a button here is the same size as a
   button beside them. */
.wb-btn{box-sizing:border-box;height:36px;padding:0 14px;border-radius:var(--dsw-radius-md);border:.5px solid var(--dsw-alias-border-l3);background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px;display:inline-flex;align-items:center;justify-content:center;gap:4px;cursor:pointer}
@media (hover: hover){.wb-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.wb-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.wb-btn.is-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
@media (hover: hover){.wb-btn.is-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}}
.wb-btn.is-danger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.wb-btn:disabled{opacity:.45;cursor:not-allowed}
.wb-icon-btn{box-sizing:border-box;width:28px;height:28px;border-radius:var(--dsw-radius-sm);border:0;background:transparent;color:var(--dsw-alias-label-primary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
@media (hover: hover){.wb-icon-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.wb-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.wb-icon-btn:disabled{opacity:.45;cursor:not-allowed}
.wb-table{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 2px rgba(15,17,21,.05);overflow:hidden}
.wb-row,.wb-thead{display:flex;align-items:center;gap:8px;padding:0 12px}
.wb-thead{height:32px;font-size:12px;color:var(--dsw-alias-label-secondary);border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.wb-row{height:52px}
.wb-row + .wb-row{border-top:1px solid var(--dsw-alias-border-l1)}
.wb-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
/* The held row keeps a fill one step stronger than a hovered row, so hovering
   some other row never looks like the current one. */
.wb-row.is-current{background:var(--dsw-alias-interactive-bg-hover-solid)}
.wb-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--dsw-alias-state-success-primary)}
.wb-dot.is-warn{background:var(--dsw-alias-state-warn-primary)}
.wb-dot.is-error{background:var(--dsw-alias-state-error-primary)}
.wb-dot.is-idle{background:var(--dsw-alias-state-idle-primary)}
.wb-dot.is-hidden{visibility:hidden}
.wb-name{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:8px;overflow:hidden}
.wb-name-text{flex:0 1 auto;min-width:0;font-size:14px;font-weight:500;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wb-chip{flex:none;font-size:12px;line-height:1;padding:3px 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.wb-chip.is-on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-weight:500}
.wb-realm-col{width:44px;flex:none;text-align:center;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.wb-realm-col.is-global{color:var(--dsw-alias-state-business-primary)}
.wb-check{width:40px;flex:none;display:flex;justify-content:center;color:var(--dsw-alias-state-idle-primary)}
.wb-thead .wb-check{color:var(--dsw-alias-label-secondary)}
.wb-check.is-ok{color:var(--dsw-alias-state-success-primary)}
.wb-check.is-failed{color:var(--dsw-alias-state-error-primary)}
.wb-amount{width:74px;flex:none;text-align:center;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);white-space:nowrap}
.wb-amount.is-mid{color:var(--dsw-alias-state-warn-primary)}
.wb-amount.is-low{color:var(--dsw-alias-state-error-primary)}
.wb-trash{width:24px;height:24px;flex:none;border:0;background:none;color:var(--dsw-alias-label-secondary);border-radius:6px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.wb-trash:hover{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-state-error-primary)}
.wb-trash:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.wb-trash:disabled{opacity:.45;cursor:not-allowed}
.wb-info{width:24px;height:24px;flex:none;border:0;background:none;color:var(--dsw-alias-label-secondary);border-radius:6px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.wb-info:hover{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
.wb-info:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.wb-detail-empty{font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;color:var(--dsw-alias-label-secondary)}
/* The dialog's model list reuses the account table's own rows — same dot, same
   centred name, same right-hand column — only shorter, so the two read as one
   component. */
.wb-dialog .wb-table{max-height:320px;overflow:auto}
.wb-dialog .wb-row{height:38px}
.wb-cool{width:132px;flex:none;text-align:center;font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.wb-cool.is-on{color:var(--dsw-alias-state-warn-primary)}
/* The row that holds the choice needs no column of its own: the current account
   is marked by style — brand-coloured name, tinted row, left accent — so the
   table keeps one column per fact and none for an action. */
.wb-row{position:relative}
.wb-row.is-current .wb-name-text{font-weight:600}
.wb-row.is-current::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--dsw-alias-brand-primary)}
/* Clicking the row is the switch, so the row itself is the control: pointer
   cursor, a focus ring drawn inside the table's clipped edge, and the hover wash
   the row already has. */
.wb-row.is-clickable{cursor:pointer}
.wb-row.is-clickable:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
.wb-row.is-clickable:active{background:var(--dsw-alias-interactive-bg-active)}
.wb-row.is-pending{opacity:.6;cursor:progress}
/* Spend is history beside the balance, so it reads quieter than the number the
   pool selects on, and keeps two decimals in fixed-width digits. */
.wb-today{width:64px;flex:none;text-align:center;font-size:13px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.wb-banner{font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;border-radius:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2)}
.wb-banner.is-error{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.wb-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);padding:28px 20px;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:14px}
.wb-empty-title{font-size:15px;color:var(--dsw-alias-label-primary)}
.wb-skeleton{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);overflow:hidden}
.wb-skeleton span{display:block;height:52px;background:var(--dsw-alias-bg-layer-1)}
.wb-skeleton span + span{border-top:1px solid var(--dsw-alias-border-l1)}
.wb-overlay{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(0,0,0,.45)}
.wb-dialog{position:relative;width:440px;max-width:calc(100vw - 32px);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;box-shadow:0 24px 60px rgba(0,0,0,.28)}
.wb-dialog-close{position:absolute;top:10px;right:10px;width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.wb-dialog-close:hover{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
.wb-dialog-close:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.wb-dialog-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.wb-dialog-text{font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.6;color:var(--dsw-alias-label-secondary)}
.wb-dialog-actions{display:flex;justify-content:flex-end;gap:8px}
/* Dialog footer buttons follow the host dialogs rather than the page's boxed
   buttons: text only, brand colour, no border, 32px tall. */
.wb-dialog-btn{height:32px;padding:0 12px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-brand-primary);font-family:inherit;font-size:14px;line-height:32px;cursor:pointer}
.wb-dialog-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wb-dialog-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.wb-dialog-btn.is-quiet{color:var(--dsw-alias-label-secondary)}
.wb-dialog-btn.is-quiet:hover{color:var(--dsw-alias-label-primary)}
.wb-dialog-btn.is-danger{color:var(--dsw-alias-state-error-primary)}
.wb-realm-list{display:flex;flex-direction:column;gap:8px}
.wb-realm-item{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
.wb-realm-item:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-state-business-primary)}
.wb-realm-item:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.wb-realm-name{font-size:14px;font-weight:500}
.wb-realm-domain{margin-left:auto;font-size:12px;color:var(--dsw-alias-label-secondary)}
.wb-auth-input{width:100%;box-sizing:border-box;font-size:12px;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.wb-pill{display:flex;align-items:center;gap:4px;margin-right:8px;font-size:var(--dsh-content-font-size-secondary,13px);line-height:1;opacity:.72;white-space:nowrap;font-variant-numeric:tabular-nums;user-select:none}
.wb-pill-dot{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.55}
@media (max-width: 640px){.wb-realm-col{width:36px}.wb-amount{width:64px}.wb-today{width:56px}}
`

    function ensureStylesheet() {
      if (typeof document === 'undefined') return
      if (document.querySelector('style[data-plugin-css="' + CSS_TAG + '"]') !== null) return
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-workbuddy-switch'
      tag.dataset.pluginCss = CSS_TAG
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    /* ── helpers ────────────────────────────────────────────────── */

    function isZh() {
      return /^zh/iu.test(document.documentElement.lang || '')
    }

    function t(zh, en) {
      return isZh() ? zh : en
    }

    /** Fixed-width credits: thousands separators, rounded to whole credits. */
    function formatCredits(value) {
      if (typeof value !== 'number' || Number.isFinite(value) !== true) return '—'
      return Math.round(value).toLocaleString('en-US')
    }

    /** Session spend keeps two decimals. */
    function formatSpend(value) {
      if (typeof value !== 'number' || Number.isFinite(value) !== true) return '—'
      return String(Math.round(value * 100) / 100)
    }

    function pad(value) {
      return String(value).padStart(2, '0')
    }

    function clockOf(date) {
      return pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    /** Full local wall clock for the dialog: YYYY-MM-DD HH:mm. */
    function stampOf(iso) {
      if (typeof iso !== 'string' || iso.length === 0) return '—'
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return '—'
      return String(date.getFullYear()) + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + clockOf(date)
    }

    /**
     * The catalog entries one edition serves. The catalog is per realm, not per
     * account, so two accounts on the same edition share this list. An entry with
     * no realm tag predates discovery and applies to both.
     */
    function modelsFor(models, realm) {
      if (Array.isArray(models) !== true) return []
      return models.filter((entry) => Array.isArray(entry.realms) !== true || entry.realms.includes(realm))
    }

    /**
     * The price one account's channel charges for a model. Both channels sell
     * the same ids at their own prices, so the dialog must not show the other
     * channel's label.
     */
    function priceLabelFor(entry, realm) {
      const prices = entry?.realmPrices
      const own = typeof prices === 'object' && prices !== null && typeof prices[realm] === 'string' ? prices[realm] : undefined
      return own ?? entry?.priceLabel
    }

    function shortTime(iso) {
      if (typeof iso !== 'string' || iso.length === 0) return undefined
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return undefined
      return clockOf(date)
    }


    function usable(account) {
      const quota = account === null || account === undefined ? undefined : account.quota
      return quota !== undefined && quota.supported !== false && Number.isFinite(quota.remaining)
    }

    function balanceTone(account) {
      if (usable(account) !== true) return ''
      if (account.quota.remaining < LOW_BALANCE) return 'is-low'
      if (account.quota.remaining < MID_BALANCE) return 'is-mid'
      return ''
    }

    function accountName(account) {
      const nickname = typeof account.nickname === 'string' ? account.nickname.trim() : ''
      return nickname.length > 0 ? nickname : account.id
    }

    function statusTone(account) {
      if (account.cooling === true) return 'is-warn'
      if (account.error !== undefined) return 'is-error'
      if (account.quota !== undefined && account.quota.supported === false) return 'is-idle'
      return ''
    }

    async function api(path, options) {
      const response = await fetch(path, {
        ...options,
        headers: {
          accept: 'application/json',
          ...(options !== undefined && options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
      })
      const parsed = await response.json().catch(() => undefined)
      // A route may answer HTML (a proxy error page) or a non-object body; neither
      // may reach the UI as [object Object] or crash a `.map` downstream.
      const data = typeof parsed === 'object' && parsed !== null ? parsed : {}
      if (response.ok !== true) {
        const detail = typeof data.error === 'string' && data.error.length > 0 ? data.error : 'HTTP ' + response.status
        throw new Error(detail)
      }
      return data
    }

    /**
     * One URL worth opening in a new tab, or undefined.
     *
     * `authUrl` is upstream text; only an http(s) URL may be handed to
     * `window.open`, so a `javascript:` or `file:` value cannot run here.
     */
    function safeExternalUrl(value) {
      if (typeof value !== 'string' || value.length === 0) return undefined
      try {
        const url = new URL(value)
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
      } catch {
        return undefined
      }
    }

    /* ── icons (16px, 1.5px stroke, currentColor) ───────────────── */

    function svg(children, size) {
      return h(
        'svg',
        {
          width: size === undefined ? 16 : size,
          height: size === undefined ? 16 : size,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        children,
      )
    }

    function IconRefresh() {
      return svg([h('path', { key: 'a', d: 'M13.2 6.6A5.4 5.4 0 1 0 13.4 9' }), h('path', { key: 'b', d: 'M13.4 2.9v3.9H9.5' })])
    }

    function IconCheckin() {
      return svg([
        h('rect', { key: 'a', x: 2.5, y: 3.5, width: 11, height: 10, rx: 2 }),
        h('path', { key: 'b', d: 'M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2' }),
        h('path', { key: 'c', d: 'M6 9.4l1.5 1.5 2.6-2.8' }),
      ])
    }

    function IconCheck() {
      return svg(h('path', { d: 'M3.6 8.4l2.9 2.9 5.9-6.6' }))
    }

    function IconPlus() {
      return svg(h('path', { d: 'M8 3.5v9M3.5 8h9' }))
    }

    function IconTrash() {
      return svg([
        h('path', { key: 'a', d: 'M3 4.5h10' }),
        h('path', { key: 'b', d: 'M6.5 4.5V3.2h3v1.3' }),
        h('path', { key: 'c', d: 'M4.6 4.5l.6 7.8a1.2 1.2 0 0 0 1.2 1.1h3.2a1.2 1.2 0 0 0 1.2-1.1l.6-7.8' }),
      ])
    }

    function IconAlert() {
      return svg([h('path', { key: 'a', d: 'M8 3.2v5.6' }), h('path', { key: 'b', d: 'M8 11.6v.4' })])
    }

    function IconDash() {
      return svg(h('path', { d: 'M4 8h8' }))
    }

    function IconClose() {
      return svg([
        h('path', { key: 'a', d: 'M4.6 4.6l6.8 6.8' }),
        h('path', { key: 'b', d: 'M11.4 4.6l-6.8 6.8' }),
      ])
    }

    function IconInfo() {
      return svg([
        h('circle', { key: 'a', cx: 8, cy: 8, r: 5.6 }),
        h('path', { key: 'b', d: 'M8 7.3v4.1' }),
        h('path', { key: 'c', d: 'M8 4.8v.4' }),
      ])
    }

    /* ── data hook ──────────────────────────────────────────────── */

    function useAccounts(sessionId) {
      const [state, setState] = React.useState({ data: null, loading: true, error: null, busy: false })
      const load = React.useCallback(
        async (force) => {
          try {
            const data =
              force === true
                ? await api(API.quota, { method: 'POST', body: '{}' })
                : await api(QUOTA_ROUTE + (sessionId === undefined ? '' : '?session=' + encodeURIComponent(sessionId)))
            setState((previous) => ({ ...previous, data, loading: false, error: null }))
          } catch (error) {
            setState((previous) => ({ ...previous, loading: false, error: error.message }))
          }
        },
        [sessionId],
      )
      React.useEffect(() => {
        let cancelled = false
        const run = () => {
          if (cancelled !== true) load(false)
        }
        run()
        const timer = setInterval(run, PAGE_REFRESH_MS)
        return () => {
          cancelled = true
          clearInterval(timer)
        }
      }, [load])
      const run = React.useCallback(
        async (action) => {
          setState((previous) => ({ ...previous, busy: true, error: null }))
          try {
            const data = await action()
            if (data !== undefined) setState((previous) => ({ ...previous, data, busy: false }))
            else {
              await load(false)
              setState((previous) => ({ ...previous, busy: false }))
            }
            return true
          } catch (error) {
            setState((previous) => ({ ...previous, busy: false, error: error.message }))
            return false
          }
        },
        [load],
      )
      return { ...state, run }
    }

    function sessionIdOf(props) {
      if (props !== undefined && props !== null && typeof props.sessionId === 'string' && props.sessionId.length > 0) return props.sessionId
      const match = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/iu.exec(window.location.href)
      return match === null ? undefined : match[1]
    }

    /* ── dialogs ────────────────────────────────────────────────── */

    function Dialog({ title, description, children, actions, onClose }) {
      const ref = React.useRef(null)
      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', onKey)
        const previous = document.activeElement
        if (ref.current !== null) {
          const focusable = ref.current.querySelector('button, input, [tabindex]')
          if (focusable !== null) focusable.focus()
        }
        return () => {
          document.removeEventListener('keydown', onKey)
          if (previous !== null && typeof previous.focus === 'function') previous.focus()
        }
      }, [onClose])
      return h(
        'div',
        {
          className: 'wb-overlay',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) onClose()
          },
        },
        h(
          'div',
          { className: 'wb-dialog', role: 'dialog', 'aria-modal': 'true', ref },
          h(
            'button',
            {
              className: 'wb-dialog-close',
              type: 'button',
              title: t('关闭', 'close'),
              'aria-label': t('关闭', 'close'),
              onClick: onClose,
            },
            h(IconClose),
          ),
          title === undefined ? null : h('div', { className: 'wb-dialog-title' }, title),
          description === undefined ? null : h('div', { className: 'wb-dialog-text' }, description),
          children,
          actions === undefined ? null : h('div', { className: 'wb-dialog-actions' }, actions),
        ),
      )
    }

    /**
     * Step zero of adding an account: pick the realm. Both realms run the same
     * device-authorization flow, so the choice only decides which host the
     * browser link points at — and a wrong pick costs a full 15-minute
     * authorization round, which is why it is a choose-first dialog and not a
     * checkbox buried in the login one.
     */
    function RealmPicker({ onClose, onPick }) {
      return h(
        Dialog,
        {
          title: t('添加 WorkBuddy 账号', 'Add a WorkBuddy account'),
          description: t(
            '先选择账号所属的版本，授权链接会指向对应的站点。两个版本可以同时登录，互不影响。',
            'Pick the edition the account belongs to; the authorization link points at that site. Both editions can be signed in side by side.',
          ),
          onClose,
          actions: h('button', { className: 'wb-dialog-btn is-quiet', type: 'button', onClick: onClose }, t('取消', 'cancel')),
        },
        h(
          'div',
          { className: 'wb-realm-list' },
          REALMS.map((entry) =>
            h(
              'button',
              {
                key: entry.id,
                className: 'wb-realm-item',
                type: 'button',
                onClick: () => onPick(entry.id),
              },
              h('span', { className: 'wb-realm-name' }, t(entry.label[0], entry.label[1])),
              h('span', { className: 'wb-realm-domain' }, entry.domain),
            ),
          ),
        ),
      )
    }

    function LoginDialog({ realm, onClose, onDone, onBack }) {
      const [phase, setPhase] = React.useState('starting')
      const [auth, setAuth] = React.useState(null)
      const [error, setError] = React.useState(null)
      // The parent passes a fresh arrow on every render; reading it through a ref
      // keeps the poll effect below from restarting (and resetting its window) on
      // every unrelated re-render.
      const onDoneRef = React.useRef(onDone)
      React.useEffect(() => {
        onDoneRef.current = onDone
      }, [onDone])
      /** Pending "copied" reset, cleared on unmount so it cannot set state late. */
      const copiedTimer = React.useRef(undefined)
      React.useEffect(
        () => () => {
          if (copiedTimer.current !== undefined) clearTimeout(copiedTimer.current)
        },
        [],
      )
      const [copied, setCopied] = React.useState(false)
      const stateRef = React.useRef(undefined)

      React.useEffect(() => {
        let cancelled = false
        api(API.loginStart, { method: 'POST', body: JSON.stringify({ realm }) })
          .then((started) => {
            if (cancelled === true) return
            stateRef.current = started.state
            setAuth(started)
            setPhase('waiting')
          })
          .catch((failure) => {
            if (cancelled === true) return
            setError(failure.message)
            setPhase('failed')
          })
        return () => {
          cancelled = true
        }
      }, [realm])

      React.useEffect(() => {
        if (phase !== 'waiting') return undefined
        // The authorization link lives 15 minutes; poll until then and then stop
        // with a reason, instead of leaving the dialog spinning forever. One probe
        // at a time: a slow answer used to overlap with the next tick and handle
        // `connected` twice.
        const deadline = Date.now() + 15 * 60 * 1000
        let busy = false
        let failures = 0
        let stopped = false
        const timer = setInterval(async () => {
          if (busy || stopped) return
          if (Date.now() >= deadline) {
            stopped = true
            clearInterval(timer)
            setPhase('failed')
            return
          }
          const state = stateRef.current
          if (state === undefined) return
          busy = true
          try {
            const result = await api(API.loginStatus + '?state=' + encodeURIComponent(state))
            if (result.status === 'connected') {
              stopped = true
              clearInterval(timer)
              setPhase('connected')
              onDoneRef.current(result.nickname === undefined ? '' : result.nickname)
            }
            failures = 0
          } catch {
            // A transient probe failure is not terminal: keep polling, but give up
            // after a run of failures rather than pretending the dialog is alive.
            failures += 1
            if (failures >= 15) {
              stopped = true
              clearInterval(timer)
              setPhase('failed')
            }
          } finally {
            busy = false
          }
        }, 2000)
        return () => {
          stopped = true
          clearInterval(timer)
        }
      }, [phase])

      const copy = async () => {
        try {
          await navigator.clipboard.writeText(auth.authUrl)
          setCopied(true)
          if (copiedTimer.current !== undefined) clearTimeout(copiedTimer.current)
          copiedTimer.current = setTimeout(() => {
            copiedTimer.current = undefined
            setCopied(false)
          }, 1500)
        } catch {
          // Clipboard may be blocked; the link stays selectable.
        }
      }

      return h(
        Dialog,
        {
          title: t('添加 WorkBuddy ' + realmLabel(realm) + '账号', 'Add a WorkBuddy ' + realmLabel(realm) + ' account'),
          description: t(
            '在浏览器打开下面的授权链接并登录（' + realmDomain(realm) + '），授权完成后本窗口会自动关闭。链接 15 分钟内有效。',
            'Open the link below and sign in (' + realmDomain(realm) + '). This dialog closes automatically once the account is authorized. The link expires in 15 minutes.',
          ),
          onClose,
          actions: h(
            'div',
            { style: { display: 'flex', gap: 8 } },
            onBack === undefined
              ? null
              : h('button', { className: 'wb-dialog-btn is-quiet', type: 'button', onClick: onBack }, t('返回', 'back')),
            h('button', { className: 'wb-dialog-btn is-quiet', type: 'button', onClick: onClose }, t('取消', 'cancel')),
          ),
        },
        phase === 'starting'
          ? h('div', { className: 'wb-dialog-text' }, t('正在创建授权链接…', 'Creating the authorization link…'))
          : null,
        auth === null
          ? null
          : h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
              h('input', { className: 'wb-auth-input', readOnly: true, value: auth.authUrl, onFocus: (event) => event.target.select() }),
              h(
                'div',
                { style: { display: 'flex', gap: 8, alignItems: 'center' } },
                h('button', { className: 'wb-btn is-primary', type: 'button', onClick: copy }, copied === true ? t('已复制', 'copied') : t('复制链接', 'copy link')),
                h(
                  'button',
                  {
                    className: 'wb-btn',
                    type: 'button',
                    onClick: () => {
                      const target = safeExternalUrl(auth.authUrl)
                      if (target !== undefined) window.open(target, '_blank', 'noopener')
                    },
                  },
                  t('打开授权页', 'open'),
                ),
                h(
                  'span',
                  { className: 'wb-dialog-text', style: { marginLeft: 'auto' } },
                  phase === 'connected'
                    ? t('已连接', 'connected')
                    : phase === 'failed'
                      ? t('授权链接已失效，请关闭后重试', 'the link expired — close and try again')
                      : t('等待授权…', 'waiting for authorization…'),
                ),
              ),
            ),
        error === null ? null : h('div', { className: 'wb-banner is-error' }, error),
      )
    }

    function ConfirmDialog({ title, description, confirmLabel, onCancel, onConfirm }) {
      return h(
        Dialog,
        {
          title,
          description,
          onClose: onCancel,
          actions: [
            h('button', { key: 'cancel', className: 'wb-dialog-btn is-quiet', type: 'button', onClick: onCancel }, t('取消', 'cancel')),
            h('button', { key: 'ok', className: 'wb-dialog-btn is-danger', type: 'button', onClick: onConfirm }, confirmLabel),
          ],
        },
      )
    }

    /**
     * One account in full: the models its edition serves and every cooldown
     * window it is under. The table keeps a count and a warning dot; the
     * timestamps a person needs in order to wait it out live here.
     */
    function AccountDetailDialog({ account, models, onClose }) {
      const realm = accountRealm(account)
      const cooldown = account.cooldown
      const limited = cooldown !== undefined && Array.isArray(cooldown.models) ? cooldown.models : []
      return h(
        Dialog,
        {
          // No title: the identity line below already names the account, and the
          // × in the corner is the only control a read-only dialog needs.
          description:
            accountName(account) +
            ' · ' +
            realmLabel(realm) +
            ' · ' +
            realmDomain(realm) +
            // The account-wide window has no row of its own any more, so it rides
            // on the identity line, and only while there is one.
            (cooldown === undefined || cooldown.until === undefined
              ? ''
              : ' · ' + t('冷却至 ', 'cooling until ') + stampOf(cooldown.until) + (cooldown.reason === undefined ? '' : '（' + cooldown.reason + '）')),
          onClose,
        },
        // The models use the account pool's own table: dot, name, right-hand
        // column. Same classes, so the two tables stay in step.
        models.length === 0
          ? h('div', { className: 'wb-detail-empty' }, t('模型目录尚未加载，打开一次模型选择器后再看', 'the catalog is not loaded yet — open the model picker once'))
          : h(
              'div',
              { className: 'wb-table' },
              h(
                'div',
                { className: 'wb-thead' },
                h('span', { className: 'wb-dot is-hidden' }),
                h('span', { className: 'wb-name' }, t('模型', 'model')),
                h('span', { className: 'wb-cool' }, t('冷却', 'cooldown')),
              ),
              models.map((entry) => {
                const limit = limited.find((row) => row.model === entry.id)
                const until = limit === undefined ? undefined : limit.until
                const price = priceLabelFor(entry, realm)
                return h(
                  'div',
                  { key: entry.id, className: 'wb-row' },
                  h('span', {
                    className: 'wb-dot' + (until === undefined ? '' : ' is-warn'),
                    title: until === undefined ? t('可用', 'available') : t('冷却中', 'cooling'),
                  }),
                  h(
                    'span',
                    { className: 'wb-name' },
                    h(
                      'span',
                      {
                        className: 'wb-name-text',
                        title: entry.id + (price === undefined ? '' : ' · ' + price),
                      },
                      entry.name === undefined ? entry.id : entry.name,
                    ),
                  ),
                  h('span', { className: 'wb-cool' + (until === undefined ? '' : ' is-on') }, until === undefined ? '—' : stampOf(until)),
                )
              }),
            ),
      )
    }

    /* ── account table ──────────────────────────────────────────── */

    function checkinViewFor(checkin, id) {
      if (checkin === undefined || Array.isArray(checkin.accounts) !== true) return undefined
      return checkin.accounts.find((view) => view.accountId === id)
    }

    function checkinCell(view) {
      if (view === undefined) return { node: h(IconDash), tone: '', title: t('未签到', 'not signed in yet') }
      const at = shortTime(view.at)
      const detail = []
      if (at !== undefined) detail.push(t('今日 ', 'today ') + at + t(' 签到', ''))
      if (Number.isFinite(view.credit)) detail.push('+' + formatCredits(view.credit) + t(' 分', ' credits'))
      if (Number.isFinite(view.streakDays)) detail.push(t('连登 ', 'streak ') + view.streakDays + t(' 天', ' days'))
      if (view.status === 'ok' || view.status === 'already') {
        return { node: h(IconCheck), tone: 'is-ok', title: detail.length === 0 ? t('今日已签到', 'signed in today') : detail.join(' · ') }
      }
      if (view.status === 'failed') {
        return { node: h(IconAlert), tone: 'is-failed', title: (view.error === undefined ? t('签到失败', 'check-in failed') : view.error) + (view.attempts === undefined ? '' : ` (attempt ${view.attempts})`) }
      }
      if (view.status === 'unsupported') {
        return { node: h(IconDash), tone: '', title: view.reason === undefined ? t('无需签到', 'not applicable') : view.reason }
      }
      return { node: h(IconDash), tone: '', title: t('未签到', 'not signed in yet') }
    }

    /**
     * One account, and the switch itself: the whole row is the control. The row
     * that holds the choice — the pinned account or, while there is no usable pin,
     * the one the pool would pick — is marked by style alone (stronger row fill,
     * left accent, bold name and the `当前` chip), so the table needs no switch
     * column. Clicking a row pins it; clicking the row that holds the pin clears
     * it. The same move is available as `workbuddy_account action="use"`/("auto").
     */
    function AccountRow({ account, checkin, today, current, pinned, pending, busy, onRemove, onDetail, onSwitch }) {
      const tone = statusTone(account)
      const cell = checkinCell(checkin)
      // Clicking the row is the whole switch. A row that can serve takes the
      // choice; the row that holds the pin gives it back, so the pool picks by
      // credit again for conversations started from now on. Clearing works even
      // while that account is cooling, since giving up a pin needs no request.
      const pinnedHere = pinned === true
      const cooling = account.cooling === true
      const clickable = busy !== true && (cooling !== true || pinnedHere === true)
      const hint =
        pending === true
          ? t('正在切换…', 'switching…')
          : busy === true
            ? t('正在刷新账号状态，稍等片刻再点击切换', 'refreshing the accounts — click again in a moment')
            : pinnedHere === true
              ? cooling === true
                ? t('固定的账号（冷却中）· 点击取消固定，新建会话回到账号池挑选', 'pinned, but cooling down — click to unpin, so the pool picks again')
                : t('当前账号 · 点击取消固定，新建会话回到账号池挑选', 'current account — click to unpin, so the pool picks again')
              : cooling === true
                ? t('冷却中，暂时不能切换到这个账号', 'cooling down — cannot switch to it yet')
                : current === true
                  ? t('账号池按积分会挑的账号 · 点击固定它', 'the pool’s pick by credit balance — click to pin it')
                  : t('点击切换：之后新建的会话使用此账号，已开始的会话保持原账号', 'click to switch: new conversations use this account; ones under way keep theirs')
      const onRowClick = () => {
        // Selecting a number to copy must not pin an account.
        const selection = typeof window.getSelection === 'function' ? window.getSelection() : null
        if (selection !== null && selection.toString().length > 0) return
        onSwitch()
      }
      const onRowKeyDown = (event) => {
        // Only the row itself: Enter or Space pressed on the detail / remove
        // button belongs to that button, and a preventDefault here would swallow
        // its activation.
        if (event.target !== event.currentTarget) return
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onSwitch()
      }
      // The two buttons in the row must not switch an account on their way.
      const keep = (action) => (event) => {
        event.stopPropagation()
        action()
      }
      const spent = Number.isFinite(today) && today > 0 ? formatSpend(today) : '—'
      const spentTitle =
        Number.isFinite(today) && today > 0
          ? t('今日（UTC+8）消耗 ' + formatSpend(today) + ' 分', 'spent today (UTC+8): ' + formatSpend(today) + ' credits')
          : t('今日（UTC+8）未消耗积分', 'no credits spent today (UTC+8)')
      const currentTitle =
        pinned === true
          ? t('固定的账号：新建会话使用它，已开始的会话保持原账号', 'pinned — new conversations use it; ones already under way keep theirs')
          : t('账号池按积分挑选的账号：新建会话使用它', 'the pool picks by credit balance — new conversations use it')
      return h(
        'div',
        {
          className:
            'wb-row' +
            (current === true ? ' is-current' : '') +
            (clickable === true ? ' is-clickable' : '') +
            (pending === true ? ' is-pending' : ''),
          title: hint,
          // No role="button": a button's children count as presentational, which
          // would hide the two real buttons inside the row from assistive tech.
          // The row is focusable and answers Enter / Space instead, and
          // aria-current carries the state that the tint carries visually.
          'aria-current': current === true ? 'true' : undefined,
          tabIndex: clickable === true ? 0 : undefined,
          onClick: clickable === true ? onRowClick : undefined,
          onKeyDown: clickable === true ? onRowKeyDown : undefined,
        },
        h('span', { className: 'wb-dot ' + tone }),
        h(
          'span',
          { className: 'wb-name' },
          h('span', { className: 'wb-name-text' }, accountName(account)),
          current === true ? h('span', { className: 'wb-chip is-on', title: currentTitle }, t('当前', 'current')) : null,
          pinned === true && current !== true ? h('span', { className: 'wb-chip' }, t('已固定', 'pinned')) : null,
        ),
        // The edition has its own column: the pool can hold both realms side by
        // side, and a person needs that answer for every row, not only when two
        // realms happen to coexist.
        h(
          'span',
          {
            className: 'wb-realm-col' + (accountRealm(account) === 'global' ? ' is-global' : ''),
            title: realmDomain(accountRealm(account)),
          },
          realmShort(accountRealm(account)),
        ),
        h('span', { className: 'wb-check ' + cell.tone, title: cell.title }, cell.node),
        h('span', { className: 'wb-amount ' + balanceTone(account), title: account.error }, usable(account) ? formatCredits(account.quota.remaining) : '—'),
        h('span', { className: 'wb-today', title: spentTitle }, spent),
        h(
          'button',
          {
            className: 'wb-info',
            type: 'button',
            title: t('账号详情：模型列表与冷却时间', 'account details: models and cooldown'),
            'aria-label': t('查看账号详情 ', 'account details ') + accountName(account),
            onClick: keep(onDetail),
          },
          h(IconInfo),
        ),
        h(
          'button',
          {
            className: 'wb-trash',
            type: 'button',
            disabled: busy,
            title: t('删除账号', 'remove account'),
            'aria-label': t('删除账号 ', 'remove account ') + accountName(account),
            onClick: keep(onRemove),
          },
          h(IconTrash),
        ),
      )
    }

    /* ── settings page ──────────────────────────────────────────── */

    function WorkBuddyPage(props) {
      const sessionId = sessionIdOf(props)
      const { data, loading, error, busy, run } = useAccounts(sessionId)
      const [loginOpen, setLoginOpen] = React.useState(false)
      /** Which realm the open login flow signs in to; null = still choosing. */
      const [loginRealm, setLoginRealm] = React.useState(null)
      const [confirming, setConfirming] = React.useState(null)
      /** Id of the account whose detail dialog is open, or null. */
      const [detailId, setDetailId] = React.useState(null)
      /** Account id whose switch is in flight, so that row says so. */
      const [pendingId, setPendingId] = React.useState(null)

      // Adding an account starts by choosing the realm: the dialog after it is
      // bound to one host, so the pick cannot live inside that dialog.
      const openLogin = () => {
        setLoginRealm(null)
        setLoginOpen(true)
      }
      const closeLogin = () => {
        setLoginOpen(false)
        setLoginRealm(null)
      }

      const accounts = data === null || Array.isArray(data.accounts) !== true ? [] : data.accounts
      const checkin = data === null ? undefined : data.checkin
      // Today's spend per account, on the upstream's UTC+8 day. The ledger is the
      // same durable store the pill's session number comes from, so a restart keeps
      // the day's numbers instead of starting the column over at zero.
      const today = data === null || data.today === undefined ? undefined : data.today
      const todayAccounts = today === undefined || typeof today.accounts !== 'object' || today.accounts === null ? {} : today.accounts
      const todayTotal = today !== undefined && Number.isFinite(today.total) ? today.total : undefined
      const spentToday = (id) => (Number.isFinite(todayAccounts[id]) ? todayAccounts[id] : 0)
      // The check-in column carries its own score, so its header reads "2/3" and
      // the toolbar no longer spends a statistic repeating it.
      const checkinLabel = checkin === undefined ? '—' : String(checkin.signed) + '/' + String(checkin.total)
      const checkinSettled = checkin !== undefined && checkin.failed === 0 && checkin.pending === 0
      const checkinTone = checkinSettled !== true || checkin.total === 0 ? '' : ' is-ok'
      const checkinTitle = checkin === undefined ? t('今日签到', 'daily check-in') : t('今日签到 ' + checkinLabel, 'check-ins today ' + checkinLabel)
      // The catalog is per edition: the detail dialog filters it by the row's realm.
      // The table itself shows the realm and leaves the model count to the dialog.
      const catalog = data === null || Array.isArray(data.models) !== true ? [] : data.models
      // Two answers to "which account": the pin (policy for conversations started
      // from now on) and who the pool would pick while the pin cannot serve.
      const pinnedId = data === null || typeof data.pinnedAccountId !== 'string' || data.pinnedAccountId.length === 0 ? undefined : data.pinnedAccountId
      const autoId = data === null || typeof data.autoAccountId !== 'string' || data.autoAccountId.length === 0 ? undefined : data.autoAccountId
      const pinnedRow = pinnedId === undefined ? undefined : accounts.find((account) => account.id === pinnedId)
      const pinnedAvailable = pinnedRow !== undefined && pinnedRow.cooling !== true
      // A pin that cannot serve leaves the pool's pick marked, so the row shown as
      // current is always one a new conversation can reach.
      const currentId = pinnedAvailable === true ? pinnedId : autoId
      const known = accounts.filter(usable)
      const totalRemaining = known.reduce((sum, account) => sum + account.quota.remaining, 0)
      const sorted = accounts.slice().sort((left, right) => {
        const leftValue = usable(left) ? left.quota.remaining : -1
        const rightValue = usable(right) ? right.quota.remaining : -1
        if (leftValue !== rightValue) return rightValue - leftValue
        return accountName(left).localeCompare(accountName(right), 'zh-Hans-CN')
      })

      // Refresh and check-in report through the table itself: busy disables the
      // buttons and the numbers change. A transient banner on top of that only
      // repeats what the page already says, so these actions stay silent.
      const onRefreshAll = () => run(() => api(API.quota, { method: 'POST', body: '{}' }))
      const onCheckin = () => run(() => api(API.checkin, { method: 'POST', body: '{}' }))
      /**
       * One click moves the choice: pin the row's account, or — for the row that
       * already holds it — clear the pin so the pool picks by credit again. Both
       * only decide who serves conversations started from now on.
       */
      const onSwitch = async (account) => {
        if (busy === true) return
        const clearing = account.id === pinnedId
        // A cooling account cannot take the choice (pinning it would land back on
        // "pinned but unavailable"), but giving the pin up needs no request.
        if (clearing !== true && account.cooling === true) return
        setPendingId(account.id)
        await run(() =>
          clearing
            ? api(API.unpin, { method: 'POST', body: '{}' })
            : api(API.pin, { method: 'POST', body: JSON.stringify({ accountId: account.id }) }),
        )
        setPendingId(null)
      }
      const onRemove = (account) => setConfirming(account)
      const confirmRemove = () => {
        const account = confirming
        setConfirming(null)
        if (account === null) return
        run(() => api(API.remove, { method: 'POST', body: JSON.stringify({ accountId: account.id }) }))
      }

      const toolbar = h(
        'section',
        { className: 'wb-toolbar' },
        h('div', { className: 'wb-stat' }, h('span', { className: 'wb-stat-label' }, t('账号总数', 'accounts')), h('span', { className: 'wb-stat-value' }, String(accounts.length))),
        h('div', { className: 'wb-stat' }, h('span', { className: 'wb-stat-label' }, t('积分总计', 'credits')), h('span', { className: 'wb-stat-value' }, formatCredits(totalRemaining))),
        h(
          'div',
          { className: 'wb-stat' },
          h('span', { className: 'wb-stat-label' }, t('今日消耗', 'spent today')),
          h(
            'span',
            {
              className: 'wb-stat-value',
              title: t('本机各账号今日（UTC+8）消耗的积分总计', 'credits every account on this machine spent today (UTC+8)'),
            },
            todayTotal === undefined ? '—' : formatSpend(todayTotal),
          ),
        ),
        h('span', { className: 'wb-spacer' }),
        h(
          'div',
          { className: 'wb-toolbar-actions' },
          h(
            'button',
            {
              className: 'wb-icon-btn',
              type: 'button',
              disabled: busy,
              title: t('刷新全部账号积分', 'refresh every account'),
              onClick: onRefreshAll,
            },
            h(IconRefresh),
          ),
          h(
            'button',
            {
              className: 'wb-icon-btn',
              type: 'button',
              disabled: busy || accounts.length === 0,
              title: checkin !== undefined && checkin.auto !== undefined && checkin.auto.enabled === true
                ? t('立即签到（每日 ' + String(checkin.auto.hour).padStart(2, '0') + ':00 后自动执行）', 'check in now (runs daily after ' + String(checkin.auto.hour).padStart(2, '0') + ':00)')
                : t('立即签到', 'check in now'),
              onClick: onCheckin,
            },
            h(IconCheckin),
          ),
          h(
            'button',
            {
              className: 'wb-icon-btn',
              type: 'button',
              title: t('添加账号', 'add account'),
              'aria-label': t('添加账号', 'add account'),
              onClick: openLogin,
            },
            h(IconPlus),
          ),
        ),
      )

      // loading is only ever true before the first payload lands, so it already
      // covers the cold start on its own.
      function renderBody() {
        if (loading === true) {
          return h('div', { className: 'wb-skeleton' }, [0, 1, 2, 3].map((index) => h('span', { key: 'skeleton-' + index })))
        }
        if (accounts.length === 0) {
          return h(
            'div',
            { className: 'wb-empty' },
            h('div', { className: 'wb-empty-title' }, t('尚未添加 WorkBuddy 账号', 'No WorkBuddy account yet')),
            h('div', null, t('添加账号后可查看积分、可用模型、冷却时间与每日签到状态。', 'Add an account to see credits, models, cooldowns, and daily check-in status.')),
            h('button', { className: 'wb-btn is-primary', type: 'button', onClick: openLogin }, t('添加账号', 'add account')),
          )
        }
        return h(
          'div',
          { className: 'wb-table' },
          h(
            'div',
            { className: 'wb-thead' },
            h('span', { className: 'wb-dot is-hidden' }),
            h('span', { className: 'wb-name' }, t('账号', 'account')),
            h('span', { className: 'wb-realm-col' }, t('版本', 'edition')),
            h('span', { className: 'wb-check' + checkinTone, title: checkinTitle }, checkinLabel),
            h('span', { className: 'wb-amount' }, t('积分', 'credits')),
            h('span', { className: 'wb-today', title: t('今日（UTC+8）消耗积分', 'credits spent today (UTC+8)') }, t('今日', 'today')),
            h('span', { style: { width: 24 } }),
            h('span', { style: { width: 24 } }),
          ),
          sorted.map((account) =>
            h(AccountRow, {
              key: account.id,
              account,
              checkin: checkinViewFor(checkin, account.id),
              today: spentToday(account.id),
              current: account.id === currentId,
              pinned: account.id === pinnedId,
              pending: account.id === pendingId,
              busy,
              onRemove: () => onRemove(account),
              onDetail: () => setDetailId(account.id),
              onSwitch: () => onSwitch(account),
            }),
          ),
        )
      }

      const body = renderBody()
      // Resolved on every render, so an open dialog follows the 60s poll instead
      // of freezing the snapshot it was opened with.
      const detailAccount = detailId === null ? undefined : accounts.find((account) => account.id === detailId)

      return h(
        'div',
        { className: 'wb-page' },
        toolbar,
        error === null ? null : h('div', { className: 'wb-banner is-error' }, error),
        body,
        loginOpen === true
          ? loginRealm === null
            ? h(RealmPicker, { onClose: closeLogin, onPick: setLoginRealm })
            : h(LoginDialog, {
                realm: loginRealm,
                onClose: closeLogin,
                onBack: () => setLoginRealm(null),
                onDone: () => {
                  closeLogin()
                  onRefreshAll()
                },
              })
          : null,
        detailAccount === undefined
          ? null
          : h(AccountDetailDialog, {
              account: detailAccount,
              models: modelsFor(catalog, accountRealm(detailAccount)),
              onClose: () => setDetailId(null),
            }),
        confirming === null
          ? null
          : h(ConfirmDialog, {
              title: t('删除账号', 'Remove account'),
              description:
                t('将从本机移除 ', 'This removes the local credential for ') +
                accountName(confirming) +
                t(' 的凭据，之后需要重新登录才能使用。', '. Sign in again to use it.'),
              confirmLabel: t('删除', 'remove'),
              onCancel: () => setConfirming(null),
              onConfirm: confirmRemove,
            }),
      )
    }

    /* ── composer pill ──────────────────────────────────────────── */

    function QuotaPill(props) {
      const sessionId = sessionIdOf(props)
      const [state, setState] = React.useState(null)
      React.useEffect(() => {
        let cancelled = false
        const query = sessionId === undefined ? '' : '?session=' + encodeURIComponent(sessionId)
        const load = async () => {
          try {
            const response = await fetch(QUOTA_ROUTE + query, { headers: { accept: 'application/json' } })
            if (response.ok !== true) return
            const data = await response.json()
            if (cancelled !== true) setState(data)
          } catch {
            // Keep the previous reading: a transient failure leaves the pill as it was.
          }
        }
        load()
        const timer = setInterval(load, PILL_REFRESH_MS)
        return () => {
          cancelled = true
          clearInterval(timer)
        }
      }, [sessionId])
      if (state === null || Array.isArray(state.accounts) !== true) return null
      const rows = state.accounts.filter(usable)
      if (state.accounts.length === 0) return null
      // Only a live lock names this conversation's account. The durable spend
      // record is history: it can name an account of the other channel, while the
      // pill presents pairs that belong to one channel.
      const sessionLockId =
        sessionId === undefined
          ? undefined
          : typeof state.sessionAccountId === 'string' && state.sessionAccountId.length > 0
            ? state.sessionAccountId
            : undefined
      const advertisedId = typeof state.advertisedAccountId === 'string' && state.advertisedAccountId.length > 0 ? state.advertisedAccountId : undefined
      const pinnedId = typeof state.pinnedAccountId === 'string' && state.pinnedAccountId.length > 0 ? state.pinnedAccountId : undefined
      // The pool's own pick is what the model list advertises when nothing is
      // pinned, so the pill names it too: one channel on screen and in the
      // picker.
      const autoId = typeof state.autoAccountId === 'string' && state.autoAccountId.length > 0 ? state.autoAccountId : undefined
      const lastUsedId = typeof state.lastUsedAccountId === 'string' ? state.lastUsedAccountId : undefined
      // Every row is a candidate, not only the ones whose balance was readable:
      // the account serving this chat must keep its name beside its own tooltip.
      const pick = (id) => (id === undefined ? undefined : state.accounts.find((row) => row.id === id))
      const pinnedRow = pick(pinnedId)
      // Who serves this conversation: a live lock while it holds, otherwise the
      // account whose channel the model list advertises. Both come from the same
      // channel, so the name here and the models above always agree.
      const current =
        pick(sessionLockId) ??
        pick(advertisedId) ??
        (pinnedRow !== undefined && pinnedRow.cooling !== true ? pinnedRow : undefined) ??
        pick(autoId) ??
        pick(lastUsedId) ??
        pinnedRow ??
        rows[0] ??
        state.accounts[0]
      const name = accountName(current)
      // Without a session id the durable record belongs to some other chat, so the
      // pill leaves the spend out and names only the account.
      const spent =
        sessionId === undefined || state.session === undefined || Number.isFinite(state.session.credits) !== true
          ? undefined
          : state.session.credits
      const balance = usable(current) ? formatCredits(current.quota.remaining) : '—'
      const head = isZh() ? name + ' · 剩 ' + balance : name + ' · ' + balance + ' left'
      const text = spent === undefined ? head : head + (isZh() ? ' · 本会话 ' : ' · session ') + formatSpend(spent)
      const detail = state.accounts
        .map((row) => {
          const who = accountName(row)
          const mark =
            row.id === sessionLockId
              ? t('（本会话）', ' (this chat)')
              : row.id === advertisedId
                ? t('（当前）', ' (serving)')
                : row.id === pinnedId
                  ? t('（新会话）', ' (new chats)')
                  : ''
          if (usable(row) !== true) return who + mark + ': ' + (row.error === undefined ? 'unknown' : row.error)
          const reset = typeof row.quota.resetAt === 'string' ? ', resets ' + row.quota.resetAt : ''
          return who + mark + ': ' + formatCredits(row.quota.remaining) + reset
        })
        .join('\n')
      return h(
        'div',
        { className: 'wb-pill', title: (isZh() ? 'WorkBuddy 积分' : 'WorkBuddy credits') + '\n' + detail, 'aria-label': text },
        h('span', { className: 'wb-pill-dot', 'aria-hidden': true }),
        text,
      )
    }

    /* ── registration ───────────────────────────────────────────── */

    return {
      inject: ['slots'],
      apply(ctx) {
        ensureStylesheet()
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register({ name: 'conversation.composer.dock', id: 'llm-workbuddy-credits', order: -1 }, QuotaPill),
        )
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'workbuddy',
              order: 12,
              label: () => 'WorkBuddy',
            },
            WorkBuddyPage,
          ),
        )
      },
    }
  },
})
