export type AppTemplateOptions = {
  botUsername: string;
  siteUrl: string;
};

/**
 * Portale della casa: una sola pagina (login Telegram, attivita', registro, coinquilini).
 * Il codice client evita template literal e backslash per poter vivere dentro questa stringa.
 */
export const PORTAL_TAB_PATHS = {
  tasks: "/attivita",
  habits: "/abitudini",
  stats: "/bilancio",
  members: "/membri",
  messages: "/messaggi",
  log: "/registro",
} as const;

const portalPagePaths = new Set<string>([
  "/",
  "/login",
  "/attivita",
  "/tasks",
  "/abitudini",
  "/habits",
  "/bilancio",
  "/stats",
  "/membri",
  "/members",
  "/messaggi",
  "/messages",
  "/registro",
  "/log",
]);

/** True se il pathname corrisponde al portale (home, login o uno dei tab). */
export function isPortalPath(pathname: string): boolean {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return portalPagePaths.has(clean.toLowerCase());
}

export function renderAppPage({ botUsername }: AppTemplateOptions): string {
  return PAGE_TEMPLATE.replace("__BOT_USERNAME__", JSON.stringify(botUsername));
}

const PAGE_TEMPLATE = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>ShameBot - La casa</title>
<link rel="icon" href="/favicon.png">
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  :root {
    --bg: #f5f4f1; --card: #ffffff; --text: #1d1d1f; --muted: #6b6b70; --line: #e4e2dc;
    --accent: #2f6f5e; --accent-text: #ffffff; --ok: #2f6f5e; --warn: #b7791f; --late: #c0392b;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #151618; --card: #202226; --text: #f0f0f2; --muted: #9a9aa2; --line: #31343a; --accent: #5fb89f; --accent-text: #0c1512; --ok: #5fb89f; --warn: #e0a84a; --late: #ef7b6f; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.4 -apple-system, system-ui, "Segoe UI", sans-serif; }
  main { max-width: 640px; margin: 0 auto; padding: 16px 16px 80px; }
  @media (min-width: 760px) {
    main { max-width: 960px; padding: 20px 24px 80px; }
  }
  @media (min-width: 1100px) {
    main { max-width: 1140px; }
  }
  h1 { font-size: 1.4rem; margin: 8px 0 4px; }
  h2 { font-size: 1.05rem; margin: 20px 0 8px; }
  .muted { color: var(--muted); font-size: .9rem; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px; margin: 10px 0; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .grow { flex: 1; min-width: 0; }
  button, select, input[type=text], input[type=number] { font: inherit; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--text); padding: 9px 12px; }
  button { cursor: pointer; }
  button:disabled { opacity: .45; cursor: default; }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: transparent; font-weight: 600; }
  button.danger { color: var(--late); }
  button.ghost { background: transparent; }
  .login-code { font-size: 32px; font-weight: 700; letter-spacing: 6px; text-align: center; margin: 8px 0; font-variant-numeric: tabular-nums; user-select: all; }
  input[type=text] { width: 100%; }
  input[type=number] { width: 80px; }
  nav { display: flex; gap: 6px; margin: 12px 0; overflow-x: auto; }
  nav button { flex: 1; }
  nav button.minor { flex: 0 0 auto; background: transparent; color: var(--muted); font-size: .85rem; padding: 9px 10px; }
  nav button.minor.active { background: var(--card); color: var(--text); border-color: var(--line); }
  @media (max-width: 480px) { nav button.minor .lbl { display: none; } }
  .member { display: flex; align-items: center; gap: 8px; }
  .member .grow small { color: var(--muted); font-size: .8rem; margin-left: 4px; }
  .badge { font-size: .75rem; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--line); color: var(--muted); white-space: nowrap; }
  .badge.out { border-color: var(--warn); color: var(--warn); }
  nav button.active { background: var(--accent); color: var(--accent-text); border-color: transparent; }
  .task-name { font-weight: 600; }
  .row.tight { gap: 6px; flex-wrap: nowrap; }
  .tag { font-size: .75rem; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--line); color: var(--muted); }
  .tag.high { color: var(--late); border-color: var(--late); }
  label.check { display: flex; gap: 8px; align-items: center; font-size: .92rem; }
  .error { color: var(--late); margin: 8px 0; }
  .hidden { display: none; }
  ul.plain { list-style: none; margin: 0; padding: 0; }
  ul.plain li { padding: 8px 0; border-bottom: 1px solid var(--line); }
  ul.plain li:last-child { border-bottom: 0; }
  input[type=date] { font: inherit; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--text); padding: 8px 10px; }
  .who { font-size: .78rem; padding: 2px 8px; border-radius: 99px; background: var(--bg); color: var(--muted); white-space: nowrap; }
  .who.me { background: var(--accent); color: var(--accent-text); font-weight: 600; }

  /* ---- Timeline scadenze ---- */
  .digest-top { display: flex; align-items: center; gap: 10px; }
  .digest-top .title { flex: 1; font-weight: 600; }
  .digest-top input[type=time] { font: inherit; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--text); padding: 6px 8px; }
  .digest.off .digest-body { opacity: .5; }
  .switch { position: relative; width: 42px; height: 24px; flex-shrink: 0; }
  .switch input { opacity: 0; width: 0; height: 0; position: absolute; }
  .switch span { position: absolute; inset: 0; background: var(--line); border-radius: 99px; transition: background .2s; cursor: pointer; }
  .switch span:before { content: ""; position: absolute; width: 18px; height: 18px; left: 3px; top: 3px; background: #fff; border-radius: 50%; transition: transform .2s; box-shadow: 0 1px 2px rgba(0,0,0,.25); }
  .switch input:checked + span { background: var(--accent); }
  .switch input:checked + span:before { transform: translateX(18px); }
  .bubble { background: var(--bg); border: 1px solid var(--line); border-radius: 12px 12px 12px 4px; padding: 10px 12px; white-space: pre-wrap; font-size: .88rem; line-height: 1.45; margin-top: 6px; }
  .bubble-label { font-size: .75rem; color: var(--muted); margin-top: 10px; }
  .insult-row { display: flex; gap: 6px; align-items: center; margin-top: 6px; }
  .insult-row input { flex: 1; min-width: 0; }
  .insult-row button { padding: 6px 10px; }
  .insult-item { margin-top: 10px; }
  .tokens { display: flex; gap: 6px; margin-top: 5px; flex-wrap: wrap; }
  .tokens button { font-size: .78rem; padding: 3px 10px; border-radius: 99px; color: var(--muted); }
  .bubble.empty { color: var(--muted); font-style: italic; }
  .head { align-items: flex-start; flex-wrap: nowrap; }
  .head-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex-shrink: 0; margin-top: 10px; }
  .head-side select { max-width: 150px; }
  .contrib { font-size: .78rem; color: var(--muted); text-decoration: none; padding: 4px 10px; border: 1px solid var(--line); border-radius: 99px; background: var(--card); white-space: nowrap; }
  .contrib:hover { color: var(--accent); border-color: var(--accent); }
  .dl { padding: 14px 14px 8px; }
  .dl-title { font-weight: 700; font-size: 1rem; }
  .dl-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .dl-group { display: flex; justify-content: space-between; gap: 8px; font-size: .74rem; font-weight: 700; color: var(--text); margin: 14px 0 2px; text-transform: uppercase; letter-spacing: .03em; }
  .dl-group span:last-child { font-weight: 500; color: var(--muted); text-transform: none; letter-spacing: 0; }
  .dl-group.late, .dl-group.late span:last-child { color: var(--late); }
  .dl-group.soft span:first-child { color: var(--muted); }
  .dl-row { padding: 8px 0; border-bottom: 1px solid var(--line); }
  .dl-row:last-child { border-bottom: 0; }
  .dl-row.done .dl-name { color: var(--muted); font-weight: 500; }
  .dl-line { display: flex; align-items: center; gap: 8px; }
  .dl-main { flex: 1; min-width: 0; display: flex; justify-content: space-between; align-items: center; gap: 10px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .dl-done { flex-shrink: 0; padding: 5px 11px; font-size: .82rem; }
  .dl-detail { margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line); }
  .dl-meta { font-size: .8rem; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .dl-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .dl-actions button { padding: 6px 12px; font-size: .85rem; }
  .dl-row.open .dl-name { color: var(--accent); }
  .dl-edit .card { margin: 8px 0; }
  .dl-add { width: 100%; margin-bottom: 4px; }
  .dl-name { min-width: 0; font-size: .92rem; font-weight: 600; line-height: 1.2; }
  .dl-name small { display: block; font-size: .74rem; font-weight: 400; color: var(--muted); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dl-who { flex-shrink: 0; font-size: .76rem; padding: 3px 10px; border-radius: 99px; border: 1px solid var(--line); white-space: nowrap; max-width: 45%; overflow: hidden; text-overflow: ellipsis; }
  .dl-who.me { background: var(--accent); border-color: var(--accent); color: var(--accent-text); font-weight: 600; }
  .dl-who.late { border-color: var(--late); color: var(--late); font-weight: 600; }
  .dl-who.late.me { background: var(--late); color: #fff; }
  .dl-who.soft { border-style: dashed; color: var(--muted); }
  .dl-who.soft.me { background: transparent; color: var(--accent); border-color: var(--accent); }
  .dl-track { height: 4px; border-radius: 2px; background: var(--line); margin-top: 7px; overflow: hidden; }
  .dl-track i { display: block; height: 100%; border-radius: 2px; transition: width .4s ease; }
  .dl-track i.ok { background: var(--ok); }
  .dl-track i.soon { background: var(--warn); }
  .dl-track i.urgent { background: var(--late); }
  .dl-more { display: block; width: 100%; margin-top: 8px; font-size: .82rem; padding: 6px; color: var(--muted); }
  .dl-empty { color: var(--muted); font-size: .9rem; padding: 6px 0; }
  .seg { display: inline-flex; background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 2px; }
  .seg button { border: 0; background: transparent; padding: 5px 11px; font-size: .85rem; border-radius: 8px; color: var(--muted); }
  .seg button.on { background: var(--card); color: var(--text); font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,.12); }
  .away { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); margin: 8px 0; font-size: .9rem; }
  .away .grow small { display: block; color: var(--muted); font-size: .78rem; }
  .away.pending { border-color: var(--warn); }
  .away button { padding: 6px 12px; font-size: .85rem; white-space: nowrap; }

  /* ---- Assegnazione ---- */
  .assign { margin-top: 10px; border-top: 1px dashed var(--line); padding-top: 10px; }
  .assign-title { font-size: .85rem; color: var(--muted); margin-bottom: 6px; }
  .modes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
  .modes button { font-size: .85rem; padding: 7px 8px; text-align: left; }
  .modes button.on { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); font-weight: 600; }
  .modes small { display: block; color: var(--muted); font-weight: 400; font-size: .72rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .chip { border-radius: 99px; padding: 5px 12px; font-size: .85rem; }
  .chip.on { background: var(--accent); color: var(--accent-text); border-color: transparent; }
  ol.turns { list-style: none; margin: 10px 0 0; padding: 0; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  ol.turns li { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 10px; border-bottom: 1px solid var(--line); font-size: .92rem; }
  ol.turns li:last-child { border-bottom: 0; }
  ol.turns li small { color: var(--accent); font-size: .75rem; font-weight: 600; margin-left: 6px; }
  ol.turns .turn-n { width: 22px; height: 22px; border-radius: 50%; background: var(--bg); color: var(--muted); font-size: .75rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
  ol.turns li:first-child .turn-n { background: var(--accent); color: var(--accent-text); font-weight: 700; }
  ol.turns button { padding: 4px 10px; }
  .swap-pick { margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--line); }
  .swap-note { font-size: .8rem; margin-top: 6px; }
  .slot { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 8px; border: 1px solid var(--line); border-radius: 10px; margin-top: 8px; }
  .slot select, .slot input { width: 100%; min-width: 0; }
  .slot .slot-foot { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; font-size: .78rem; color: var(--muted); }
  @media (max-width: 420px) {
    .modes { grid-template-columns: 1fr; }
    nav { gap: 4px; }
    nav button { padding: 8px 5px; font-size: .78rem; white-space: nowrap; }
  }

  /* ---- Abitudini settimanali ---- */
  .hb-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; margin-top: 10px; padding-bottom: 4px; }
  .hb-grid { display: grid; grid-template-columns: 78px repeat(7, minmax(96px, 1fr)); gap: 6px; min-width: 760px; }
  @media (min-width: 760px) {
    .hb-grid { grid-template-columns: 92px repeat(7, minmax(0, 1fr)); min-width: 0; }
  }
  .hb-corner { position: sticky; left: 0; z-index: 2; background: var(--card); }
  .hb-band { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-size: .76rem; font-weight: 700; color: var(--muted); border-radius: 8px; background: var(--bg); padding: 6px 4px; line-height: 1.2; position: sticky; left: 0; z-index: 2; }
  .hb-band small { display: block; font-weight: 400; font-size: .68rem; margin-top: 2px; }
  .hb-day { display: flex; align-items: center; justify-content: center; font-size: .8rem; font-weight: 700; color: var(--muted); border-radius: 8px; background: var(--bg); padding: 6px 4px; }
  .hb-day.today { color: var(--accent); border: 1px solid var(--accent); }
  .hb-cell { min-height: 64px; padding: 5px; border-radius: 9px; border: 1px solid var(--line); background: var(--card); display: flex; flex-direction: column; gap: 4px; align-items: stretch; justify-content: flex-start; text-align: left; cursor: pointer; transition: border-color .15s, background .15s, box-shadow .15s; }
  .hb-cell.empty { justify-content: center; }
  .hb-cell.has { border-color: rgba(47, 111, 94, .45); background: rgba(47, 111, 94, .06); }
  .hb-cell.sel { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .hb-cell.hb-drop { border-color: var(--accent); border-style: dashed; background: rgba(47, 111, 94, .18); box-shadow: inset 0 0 0 2px var(--accent); }
  .hb-plus { text-align: center; color: var(--muted); opacity: .45; font-size: .9rem; }
  .hb-pill { display: flex; align-items: center; gap: 3px; font-size: .72rem; line-height: 1.2; padding: 3px 5px 3px 2px; border-radius: 6px; background: var(--accent); color: var(--accent-text); font-weight: 600; min-width: 0; }
  .hb-pill-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }
  .hb-grip { flex-shrink: 0; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; padding: 2px 3px; opacity: .82; font-size: .76rem; letter-spacing: -1px; line-height: 1; border-radius: 4px; }
  .hb-grip:hover { opacity: 1; background: rgba(255,255,255,.18); }
  .hb-grip:active { cursor: grabbing; }
  .hb-pill.hb-dragging { opacity: .32; }
  .hb-ghost { position: fixed; z-index: 9999; pointer-events: none; padding: 5px 10px; border-radius: 8px; background: var(--accent); color: var(--accent-text); font-size: .78rem; font-weight: 600; box-shadow: 0 6px 18px rgba(0,0,0,.28); transform: translate(-20px, -50%); white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
  .hb-picker { margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--line); }
  .hb-task-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
  .hb-task-row:last-child { border-bottom: 0; }
  .hb-slot-chip { display: inline-flex; align-items: center; gap: 4px; font-size: .74rem; padding: 3px 9px; border-radius: 99px; background: rgba(47, 111, 94, .12); color: var(--ok); font-weight: 600; border: 0; }

  /* ---- Statistiche / Bilancio ---- */
  .st-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin: 4px 0 10px; }
  .st-kpis { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
  .st-kpi { font-size: .8rem; font-weight: 600; padding: 4px 10px; border-radius: 99px; background: var(--bg); color: var(--text); }
  .st-kpi.ok { background: rgba(47, 111, 94, .12); color: var(--ok); }
  .st-kpi.late { background: rgba(192, 57, 43, .12); color: var(--late); }
  .st-cols { display: grid; grid-template-columns: 92px 66px 2px 1fr; align-items: end; gap: 6px; font-size: .72rem; font-weight: 700; margin-top: 12px; padding-bottom: 4px; border-bottom: 1px solid var(--line); }
  .st-cols .l { text-align: right; color: var(--late); white-space: nowrap; overflow: visible; }
  .st-cols .r { display: flex; justify-content: space-between; color: var(--ok); padding-left: 4px; }
  .st-cols .r span.mean { color: var(--muted); font-weight: 500; }
  .st-chart { position: relative; }
  .st-row { border-bottom: 1px solid var(--line); }
  .st-row:last-child { border-bottom: 0; }
  .st-line { display: grid; grid-template-columns: 92px 66px 2px 1fr; align-items: center; gap: 6px; padding: 9px 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .st-who { min-width: 0; font-size: .9rem; font-weight: 600; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .st-who small { display: block; font-size: .72rem; font-weight: 500; color: var(--warn); margin-top: 2px; }
  .st-left { display: flex; justify-content: flex-end; align-items: center; gap: 4px; min-width: 0; }
  .st-lbar { height: 18px; border-radius: 5px; background: var(--late); min-width: 6px; }
  .st-lnum { font-size: .78rem; font-weight: 700; color: var(--late); }
  .st-axis { width: 2px; align-self: stretch; background: var(--line); margin: -2px 0; }
  .st-right { position: relative; display: flex; align-items: center; gap: 6px; min-width: 0; height: 22px; }
  .st-mean { position: absolute; top: -10px; bottom: -10px; width: 0; border-left: 2px dashed rgba(47, 111, 94, .45); pointer-events: none; z-index: 1; }
  .st-rbar { display: flex; height: 18px; border-radius: 5px; overflow: hidden; position: relative; z-index: 2; }
  .st-rbar i { display: block; height: 100%; }
  .st-rbar i.high { background: #2f6f5e; }
  .st-rbar i.medium { background: #5fb89f; }
  .st-rbar i.low { background: #a8d8ca; }
  .st-rbar i.onhabit { background: var(--ok); }
  .st-rbar i.ontime { background: #89cbb7; }
  .st-rbar i.latetime { background: var(--warn); }
  .st-stub { width: 6px; height: 18px; border-radius: 3px; background: var(--line); position: relative; z-index: 2; }
  .st-rnum { font-size: .82rem; font-weight: 700; white-space: nowrap; position: relative; z-index: 2; }
  .st-delta { font-size: .74rem; font-weight: 600; margin-left: 3px; }
  .st-delta.pos { color: var(--ok); }
  .st-delta.neg { color: var(--late); }
  .st-delta.eq { color: var(--muted); }
  .st-detail { padding: 4px 0 10px 6px; font-size: .82rem; color: var(--muted); }
  .st-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 6px; }
  .st-chip { font-size: .75rem; padding: 2px 8px; border-radius: 99px; background: var(--bg); color: var(--text); }
  .st-chip.late { color: var(--late); }
  .st-chip.ok { color: var(--ok); }
  .st-legend { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line); font-size: .75rem; color: var(--muted); }
  .st-legend span { display: inline-flex; align-items: center; gap: 4px; }
  .st-swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .st-task-row { padding: 8px 0; border-bottom: 1px solid var(--line); }
  .st-task-row:last-child { border-bottom: 0; }
  .st-task-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-weight: 600; font-size: .9rem; }
  .st-task-who { font-size: .82rem; color: var(--muted); margin-top: 3px; display: flex; flex-wrap: wrap; gap: 8px; }
  .st-zero { opacity: .55; }
  .st-preview { width: 100%; border-radius: 10px; border: 1px solid var(--line); margin-top: 8px; display: block; background: var(--bg); }
  @media (max-width: 420px) {
    .st-cols, .st-line { grid-template-columns: 74px 52px 2px 1fr; gap: 5px; }
  }
</style>
</head>
<body>
<main id="root"><p class="muted">Caricamento...</p></main>
<script>
(function () {
  var BOT_USERNAME = __BOT_USERNAME__;
  // Un solo filtro per tutto il portale: "Tutte" o "Prima le mie" (vale per Prossime scadenze e per la lista).
  var savedOrder = null, savedDlMine = null;
  try { savedOrder = localStorage.getItem("taskOrder"); savedDlMine = localStorage.getItem("dlMine"); } catch (e) {}
  var TAB_PATHS = {
    tasks: "/attivita",
    habits: "/abitudini",
    stats: "/bilancio",
    members: "/membri",
    messages: "/messaggi",
    log: "/registro"
  };
  var TAB_ALIASES = {
    attivita: "tasks", tasks: "tasks",
    abitudini: "habits", habits: "habits",
    bilancio: "stats", stats: "stats",
    membri: "members", members: "members",
    messaggi: "messages", messages: "messages",
    registro: "log", log: "log"
  };
  function tabFromSlug(raw) {
    if (!raw) return null;
    var s = String(raw).toLowerCase();
    while (s.charAt(0) === "/" || s.charAt(0) === "#") s = s.slice(1);
    while (s.length && s.charAt(s.length - 1) === "/") s = s.slice(0, -1);
    return TAB_ALIASES[s] || null;
  }
  function tabFromLocation() {
    var fromPath = tabFromSlug(window.location.pathname);
    if (fromPath) return fromPath;
    var fromHash = tabFromSlug(window.location.hash);
    if (fromHash) return fromHash;
    var q = (window.location.search || "").toLowerCase();
    var m = q.match(/[?&]tab=([a-z]+)/);
    if (m && TAB_ALIASES[m[1]]) return TAB_ALIASES[m[1]];
    var startParam = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe && window.Telegram.WebApp.initDataUnsafe.start_param) || "";
    return tabFromSlug(startParam) || "tasks";
  }
  function setTab(next, skipHistory) {
    state.tab = next;
    if (!skipHistory && window.history && window.history.pushState) {
      var target = TAB_PATHS[next] || "/";
      if (window.location.pathname !== target) {
        try { window.history.pushState({ tab: next }, "", target); } catch (e) {}
      }
    }
    render();
  }
  var state = { me: null, houseId: null, data: null, tab: tabFromLocation(), editing: null, adding: false, error: "",
    mineFirst: savedOrder === "mine" || savedOrder === "mineany" || savedDlMine === "1", tlExpanded: false, weekExpanded: false, openTask: null, swapPicking: null, handoffPicking: null, weekendDraft: null, weeklyDraft: null, insultDraft: {}, insultSev: "high",
    habitCell: null, statsPeriod: "7d", statsColor: "severity", openStatMember: null };
  window.addEventListener("hashchange", function () {
    var t = tabFromSlug(window.location.hash);
    if (t) setTab(t, true);
  });
  window.addEventListener("popstate", function () {
    state.tab = tabFromLocation();
    render();
  });
  var root = document.getElementById("root");
  var tg = window.Telegram && window.Telegram.WebApp;
  if (tg) { try { tg.ready(); tg.expand(); } catch (e) {} }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    var a = attrs || {};
    Object.keys(a).forEach(function (key) {
      if (key === "class") el.className = a[key];
      else if (key.indexOf("on") === 0) el.addEventListener(key.slice(2), a[key]);
      else if (a[key] !== false && a[key] !== null && a[key] !== undefined) el.setAttribute(key, a[key] === true ? "" : a[key]);
    });
    function add(child) {
      if (child === null || child === undefined || child === false) return;
      if (Array.isArray(child)) { child.forEach(add); return; }
      el.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    }
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }

  function api(method, path, body) {
    return fetch(path, {
      method: method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin"
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok) { var err = new Error(json.error || "Errore"); err.status = res.status; throw err; }
        return json;
      });
    });
  }

  function fail(err) { state.error = err.message || "Errore"; render(); }

  // ---------- Login ----------
  function renderLogin(message) {
    root.replaceChildren(
      h("h1", {}, "ShameBot"),
      h("p", { class: "muted" }, "Le faccende di casa, tra coinquilini."),
      h("div", { class: "card" },
        h("p", {}, "Accedi con Telegram per vedere le attivita' della tua casa."),
        h("button", { class: "primary", onclick: startBotLogin }, "Accedi con Telegram"),
        message ? h("p", { class: "muted" }, message) : null
      )
    );
  }

  function startBotLogin() {
    var popup = window.open("", "_blank");
    api("POST", "/auth/telegram/request").then(function (res) {
      var url = res.request.botUrl;
      if (popup) popup.location = url; else window.location.href = url;
      renderLoginWaiting(url, res.request.code);
      pollLogin(res.request.token, 0);
    }).catch(function (err) { renderLogin(err.message); });
  }

  function renderLoginWaiting(url, code) {
    root.replaceChildren(
      h("h1", {}, "ShameBot"),
      h("p", { class: "muted" }, "Le faccende di casa, tra coinquilini."),
      h("div", { class: "card" },
        h("p", {}, "Per entrare, scrivi questo codice al bot su Telegram:"),
        h("p", { class: "login-code" }, code || "------"),
        h("ol", {},
          h("li", {}, "Apri la chat con il bot (anche dal telefono)"),
          h("li", {}, "Invia il codice qui sopra come messaggio"),
          h("li", {}, "Quando il bot risponde «Login approvato» entri da solo")
        ),
        h("button", { class: "primary", onclick: function () { window.open(url, "_blank"); } }, "Apri il bot"),
        h("p", { class: "muted" }, "In attesa della conferma... Il codice vale 10 minuti.")
      )
    );
  }

  function pollLogin(token, attempts) {
    if (attempts > 300) { renderLogin("Richiesta scaduta, riprova."); return; }
    setTimeout(function () {
      api("GET", "/auth/telegram/request?token=" + encodeURIComponent(token)).then(function (res) {
        var status = res.request.status;
        if (status === "approved") {
          return api("POST", "/auth/telegram/claim", { token: token }).then(boot);
        }
        if (status === "expired" || status === "missing") { renderLogin("Richiesta scaduta, riprova."); return; }
        pollLogin(token, attempts + 1);
      }).catch(function () { pollLogin(token, attempts + 1); });
    }, 2000);
  }

  // ---------- Dati ----------
  function boot() {
    return api("GET", "/api/me").then(function (me) {
      state.me = me;
      if (!me.houses.length) { render(); return; }
      var saved = null;
      try { saved = Number(localStorage.getItem("house")); } catch (e) {}
      var found = me.houses.filter(function (x) { return x.id === saved; })[0];
      state.houseId = (found || me.houses[0]).id;
      return loadHouse();
    }).catch(function (err) {
      if (err.status === 401) {
        if (tg && tg.initData) {
          api("POST", "/auth/telegram/miniapp", { initData: tg.initData }).then(boot).catch(function (e) { renderLogin(e.message); });
        } else { renderLogin(); }
      } else { fail(err); }
    });
  }

  function loadHouse() {
    return api("GET", "/api/houses/" + state.houseId).then(function (data) {
      state.data = data; state.error = ""; render();
    }).catch(fail);
  }

  // ---------- Utilita' ----------
  var HOUR = 3600000, DAY = 24 * HOUR, WEEK = 7 * DAY, MONTH = 30 * DAY;
  var FREQUENCIES = [
    { label: "Ogni giorno", value: "1 giorno", ms: DAY },
    { label: "3 volte a settimana", value: "3 volte a settimana", ms: Math.round(WEEK / 3) },
    { label: "2 volte a settimana", value: "2 volte a settimana", ms: Math.round(WEEK / 2) },
    { label: "Ogni settimana", value: "1 settimana", ms: WEEK },
    { label: "Ogni 2 settimane", value: "2 settimane", ms: 2 * WEEK },
    { label: "Ogni mese", value: "1 mese", ms: MONTH }
  ];
  function intervalToInput(ms) {
    if (ms % MONTH === 0) return { n: ms / MONTH, unit: "mesi" };
    if (ms % WEEK === 0) return { n: ms / WEEK, unit: "settimane" };
    if (ms % DAY === 0) return { n: ms / DAY, unit: "giorni" };
    return { n: Math.max(1, Math.round(ms / HOUR)), unit: "ore" };
  }
  var SEVERITY = { low: "poco importante", medium: "medio", high: "importante" };
  function when(iso) {
    return new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  function memberName(id) {
    var m = state.data.members.filter(function (x) { return x.id === id; })[0];
    return m ? m.displayName : "?";
  }
  function whoLabel(task) {
    if (task.assigneeId === null || task.assigneeId === undefined) return "chiunque";
    return task.assigneeId === state.data.viewerId ? "tocca a te" : task.assigneeName;
  }

  // ---------- Prossime scadenze: attivita' raggruppate per scadenza ----------
  var WEEKDAYS = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];

  function startOfDay(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function addDays(t, n) { var d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }
  var MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  function dayLabel(t) {
    var d = new Date(t);
    var other = d.getMonth() !== new Date().getMonth();
    return WEEKDAYS[d.getDay()] + " " + d.getDate() + (other ? " " + MONTHS[d.getMonth()] : "");
  }
  /** "oggi", "domani", "dopodomani", altrimenti la data ("dom 15"). */
  function relDay(t) {
    var diff = Math.round((startOfDay(t) - startOfDay(Date.now())) / DAY);
    if (diff === 0) return "oggi";
    if (diff === 1) return "domani";
    if (diff === 2) return "dopodomani";
    return dayLabel(t);
  }

  function shortLeft(ms) {
    var m = Math.round(Math.abs(ms) / 60000);
    if (m < 60) return Math.max(1, m) + "m";
    var hrs = Math.round(m / 60);
    if (hrs < 48) return hrs + "h";
    return Math.round(hrs / 24) + "g";
  }

  /** Periodi fissi: prima di startAt l'attivita' e' gia' fatta per questo periodo (si riapre a startAt). */
  function isClosed(task, now) { return !task.paused && new Date(task.startAt).getTime() > now; }

  /** "entro domani" / "entro dom 15" (scadenza a fine giornata) oppure "entro le 18:00" per le attivita' di poche ore. */
  function deadlineText(task) {
    var due = new Date(task.dueAt).getTime();
    if (task.intervalMs < DAY) return "entro le " + new Date(due).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    return "entro " + relDay(due - 1);
  }

  /** Gruppi in ordine: oggi, entro domenica, settimana prossima, fine mese, piu' avanti. */
  function dueGroups(now) {
    var today = startOfDay(now);
    var endToday = addDays(today, 1);
    var weekday = new Date(now).getDay();
    var endWeek = addDays(today, weekday === 0 ? 1 : 8 - weekday);
    var endNext = addDays(endWeek, 7);
    var d = new Date(now);
    var endMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    var list = [
      { key: "today", end: endToday, title: "Oggi", hint: "entro stasera", urgent: true },
      { key: "week", end: endWeek, title: "Entro domenica", hint: dayLabel(endWeek - 1), urgent: true },
      { key: "next", end: endNext, title: "Entro " + dayLabel(endNext - 1), hint: "settimana prossima" },
      { key: "month", end: endMonth, title: "Entro fine mese", hint: dayLabel(endMonth - 1) }
    ].sort(function (a, b) { return a.end - b.end; });
    var out = [], last = now;
    list.forEach(function (g) { if (g.end > last) { out.push(g); last = g.end; } });
    out.push({ key: "later", end: Infinity, title: "Piu' avanti", hint: "" });
    return out;
  }

  /** Riga della lista: tocco sul nome = dettaglio con le azioni; "Fatto" sempre in vista per le tue e quelle di chiunque. */
  function dueRow(task, now, kind) {
    if (state.editing === task.id) return h("div", { class: "dl-edit" }, taskForm(task));
    var due = new Date(task.dueAt).getTime();
    var start = new Date(task.startAt).getTime();
    var mine = task.assigneeId === state.data.viewerId;
    var anyone = task.assigneeId === null || task.assigneeId === undefined;
    var open = state.openTask === task.id;
    var canDone = kind !== "done";
    var quick = canDone && (mine || anyone);
    var chipCls = "dl-who" + (mine ? " me" : "") + (kind === "late" ? " late" : kind === "soft" || kind === "done" ? " soft" : "");
    var sub = kind === "late" ? "in ritardo di " + shortLeft(due - now)
      : kind === "paused" ? "in pausa · fuori casa"
      : kind === "done" ? "fatta" + (task.lastCompletedByName ? " da " + task.lastCompletedByName : "") + " · si riapre " + relDay(start)
      : task.frequency + " · " + deadlineText(task);
    function toggle() { state.openTask = open ? null : task.id; state.swapPicking = null; state.handoffPicking = null; render(); }
    function done() {
      api("POST", "/api/houses/" + state.houseId + "/tasks/" + task.id + "/complete")
        .then(function () { state.openTask = null; return loadHouse(); }).catch(fail);
    }
    var row = h("div", { class: "dl-row" + (kind === "done" ? " done" : "") + (open ? " open" : "") },
      h("div", { class: "dl-line" },
        h("div", { class: "dl-main", role: "button", tabindex: "0", "aria-expanded": open ? "true" : "false", title: task.name + " - scade " + when(task.dueAt),
          onclick: toggle, onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } } },
          h("div", { class: "dl-name" }, (kind === "done" ? "✓ " : "") + task.name, h("small", {}, sub)),
          h("span", { class: chipCls }, whoLabel(task))
        ),
        quick ? h("button", { class: "primary dl-done", onclick: done }, "Fatto") : null
      )
    );
    if (kind !== "late" && kind !== "paused" && kind !== "done") {
      var frac = due > start ? Math.min(1, Math.max(0, (now - start) / (due - start))) : 1;
      var left = due - now;
      var cls = left < DAY ? "urgent" : left < 3 * DAY || frac > 0.7 ? "soon" : "ok";
      row.appendChild(h("div", { class: "dl-track" }, h("i", { class: cls, style: "width:" + Math.max(3, frac * 100) + "%" })));
    }
    if (open) row.appendChild(taskDetails(task, canDone, canDone && !quick, done));
    return row;
  }

  /** Dettaglio aperto di un'attivita': gravita', turni, scadenza e le azioni meno frequenti. */
  function taskDetails(task, canDone, showDone, done) {
    function remove() {
      if (!confirm("Eliminare «" + task.name + "»?")) return;
      var notify = state.data.house.notifyChanges ? "1" : "0";
      api("DELETE", "/api/houses/" + state.houseId + "/tasks/" + task.id + "?notify=" + notify)
        .then(function () { state.openTask = null; return loadHouse(); }).catch(fail);
    }
    var extra = [task.frequency];
    if (task.assignMode === "alternate") {
      var turns = currentFirst(task);
      extra.push(turns.length > 1 ? "a turno, poi " + (turns[1] === state.data.viewerId ? "tu" : memberName(turns[1])) : "a turno");
    }
    if (task.assignMode === "custom" && task.slots.length > 1) extra.push("poi " + task.slots[1].userName);
    if (task.handedOff) extra.push("🤝 passata per questa volta");
    extra.push("scade " + when(task.dueAt));
    var pendingSwap = (state.data.swaps || []).filter(function (w) { return w.taskId === task.id; })[0];
    var canSwap = task.assignMode === "alternate" && !pendingSwap && task.assignUserIds.indexOf(state.data.viewerId) >= 0 && task.assignUserIds.length > 1;
    var canHandoff = canDone && !pendingSwap && task.assigneeId === state.data.viewerId && handoffCandidates().length > 0;
    var myTaskHabits = (state.data.habits || []).filter(function (hb) { return hb.taskId === task.id; });
    var habitLine = myTaskHabits.length
      ? h("div", { class: "muted", style: "font-size:.8rem;margin-top:6px" }, "⭐ Abitudine: " + myTaskHabits.map(habitSlotLabel).join(", "))
      : null;
    return h("div", { class: "dl-detail" },
      h("div", { class: "muted dl-meta" }, h("span", { class: "tag " + task.severity }, SEVERITY[task.severity]), extra.join(" · ")),
      habitLine,
      h("div", { class: "dl-actions" },
        showDone ? h("button", { class: "primary", onclick: done }, "Fatto") : null,
        canHandoff ? h("button", { "aria-label": "Chiedi a un coinquilino di farla al posto tuo", onclick: function () { askHandoff(task); } }, "🤝 Passa a…") : null,
        canSwap ? h("button", { "aria-label": "Chiedi di scambiare il turno", onclick: function () { askSwap(task); } }, "🔄 Scambia turno") : null,
        h("button", { onclick: function () { setTab("habits"); } }, "📅 Abitudine"),
        h("button", { onclick: function () { state.editing = task.id; state.adding = false; render(); } }, "✏️ Modifica"),
        h("button", { class: "danger ghost", onclick: remove }, "🗑 Elimina")
      ),
      state.swapPicking === task.id ? swapPicker(task) : null,
      state.handoffPicking === task.id ? handoffPicker(task) : null,
      pendingSwap ? h("div", { class: "muted swap-note" }, pendingSwap.kind === "handoff"
        ? "🤝 In attesa: " + (pendingSwap.requesterId === state.data.viewerId ? "l'hai chiesta " : pendingSwap.requesterName + " l'ha chiesta ") + toName(pendingSwap.targetName)
        : "🔄 Scambio in attesa: " + pendingSwap.requesterName + " ↔ " + pendingSwap.targetName) : null
    );
  }

  var WEEK_PREVIEW = 3;

  function viewTimeline() {
    var now = Date.now();
    var tasks = state.data.tasks.slice().sort(function (a, b) { return new Date(a.dueAt) - new Date(b.dueAt); });
    var late = tasks.filter(function (t) { return !t.paused && new Date(t.dueAt).getTime() < now; });
    var paused = tasks.filter(function (t) { return t.paused; });
    var mineCount = tasks.filter(function (t) { return !t.paused && !isClosed(t, now) && t.assigneeId === state.data.viewerId && new Date(t.dueAt).getTime() < addDays(now, 7); }).length;
    var subtitle = late.length ? late.length + " in ritardo" : "Niente in ritardo";
    if (mineCount) subtitle += " · " + mineCount + " tocca" + (mineCount === 1 ? "" : "no") + " a te questa settimana";

    var seg = orderToggle();
    var card = h("div", { class: "card dl" },
      h("div", { class: "dl-head" },
        h("div", {}, h("div", { class: "dl-title" }, "Prossime scadenze"), h("div", { class: "muted", style: "font-size:.8rem" }, subtitle)),
        seg
      )
    );
    if (!tasks.length) {
      card.appendChild(h("div", { class: "dl-empty" }, "Nessuna attivita' ancora."));
      return card;
    }

    function group(title, hint, cls, rows) {
      if (!rows.length) return;
      card.appendChild(h("div", { class: "dl-group" + (cls ? " " + cls : "") }, h("span", {}, title), h("span", {}, hint)));
      rows.forEach(function (r) { card.appendChild(r); });
    }

    late.sort(function (a, b) { return ownerRank(a) - ownerRank(b); });
    paused.sort(function (a, b) { return ownerRank(a) - ownerRank(b); });
    group("In ritardo", late.length === 1 ? "1 attivita'" : late.length + " attivita'", "late", late.map(function (t) { return dueRow(t, now, "late"); }));
    // Una scadenza a mezzanotte appartiene al giorno prima (due - 1). Le attivita' gia' fatte per questo
    // periodo stanno nel gruppo del periodo appena chiuso, con la spunta e la data in cui si riaprono.
    var open = tasks.filter(function (t) { return !t.paused && new Date(t.dueAt).getTime() >= now; });
    var start = now - 1;
    dueGroups(now).forEach(function (g) {
      var inGroup = open.filter(function (t) {
        var at = isClosed(t, now) ? new Date(t.startAt).getTime() - 1 : new Date(t.dueAt).getTime() - 1;
        return at >= start && at < g.end;
      });
      inGroup.sort(function (a, b) { return (isClosed(a, now) ? 1 : 0) - (isClosed(b, now) ? 1 : 0) || ownerRank(a) - ownerRank(b); });
      start = g.end;
      if (g.key === "later" && inGroup.length && !state.tlExpanded) {
        card.appendChild(h("button", { class: "ghost dl-more", onclick: function () { state.tlExpanded = true; render(); } },
          "Piu' avanti (" + inGroup.length + ")"));
        return;
      }
      // "Entro domenica" parte collassato: si vedono le prime WEEK_PREVIEW, il resto con "Vedi tutte".
      var hidden = g.key === "week" && !state.weekExpanded ? Math.max(0, inGroup.length - WEEK_PREVIEW) : 0;
      var shown = hidden ? inGroup.slice(0, WEEK_PREVIEW) : inGroup;
      group(g.title, g.hint, g.urgent ? "" : "soft", shown.map(function (t) { return dueRow(t, now, isClosed(t, now) ? "done" : g.urgent ? "open" : "soft"); }));
      if (hidden) {
        card.appendChild(h("button", { class: "ghost dl-more", onclick: function () { state.weekExpanded = true; render(); } },
          "Vedi tutte (" + inGroup.length + ")"));
      } else if (g.key === "week" && inGroup.length > WEEK_PREVIEW) {
        card.appendChild(h("button", { class: "ghost dl-more", onclick: function () { state.weekExpanded = false; render(); } }, "Mostra meno"));
      }
    });
    group("In pausa", "fuori casa", "soft", paused.map(function (t) { return dueRow(t, now, "paused"); }));
    if (state.tlExpanded) {
      card.appendChild(h("button", { class: "ghost dl-more", onclick: function () { state.tlExpanded = false; render(); } }, "Mostra meno"));
    }
    return card;
  }

  // ---------- Assegnazione ----------
  var SLOT_KINDS = [["day", "Giorno specifico"], ["week", "Entro una settimana"], ["month", "Entro un mese"]];
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function toDateInput(t) { var d = new Date(t); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function slotWindow(dateStr, kind) {
    var p = dateStr.split("-");
    var start = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var end = new Date(start.getTime());
    if (kind === "day") end.setDate(end.getDate() + 1);
    else if (kind === "week") end.setDate(end.getDate() + 7);
    else end.setMonth(end.getMonth() + 1);
    return { startsAt: start.toISOString(), dueAt: end.toISOString() };
  }
  function slotDescription(kind, dateStr) {
    if (!dateStr) return "";
    var w = slotWindow(dateStr, kind);
    var lastDay = new Date(new Date(w.dueAt).getTime() - 1);
    var fmt = { weekday: "short", day: "numeric", month: "short" };
    if (kind === "day") return "Solo " + lastDay.toLocaleDateString("it-IT", fmt);
    return "Dal " + new Date(w.startsAt).toLocaleDateString("it-IT", fmt) + " al " + lastDay.toLocaleDateString("it-IT", fmt);
  }

  /** Rotazione "a turno" a partire da chi e' di turno ora (cosi' nell'editor il primo e' sempre quello attuale). */
  function currentFirst(task) {
    var ids = task.assignUserIds.slice();
    var at = ids.indexOf(task.assigneeId);
    return at > 0 ? ids.slice(at).concat(ids.slice(0, at)) : ids;
  }

  /** Editor dell'assegnazione: restituisce { el, value() } dove value() da' il payload per l'API. */
  function assignmentEditor(task) {
    var members = state.data.members;
    var a = {
      mode: task ? task.assignMode : "anyone",
      single: task && task.assignMode === "single" ? task.assignUserIds[0] : (members[0] ? members[0].id : null),
      rotation: task && task.assignMode === "alternate" ? currentFirst(task) : members.map(function (m) { return m.id; }),
      slots: task && task.slots ? task.slots.map(function (s) { return { userId: s.userId, kind: s.kind, date: toDateInput(s.startsAt) }; }) : []
    };
    if (a.mode === "custom" && !a.slots.length) a.slots.push({ userId: state.data.viewerId, kind: "week", date: toDateInput(Date.now()) });
    var wrap = h("div", { class: "assign" });

    var MODES = [
      ["anyone", "Chiunque", "Chi capita"],
      ["single", "Solo un utente", "Sempre la stessa persona"],
      ["alternate", "A turno", "Una volta a testa"],
      ["custom", "Personalizzato", "Chi e quando, a scelta"]
    ];

    function draw() {
      var modes = h("div", { class: "modes" });
      MODES.forEach(function (m) {
        modes.appendChild(h("button", { type: "button", class: a.mode === m[0] ? "on" : "", onclick: function () {
          a.mode = m[0];
          if (a.mode === "custom" && !a.slots.length) a.slots.push({ userId: state.data.viewerId, kind: "week", date: toDateInput(Date.now()) });
          draw();
        } }, m[1], h("small", {}, m[2])));
      });
      var body = null;

      if (a.mode === "single") {
        body = h("div", { class: "chips" });
        members.forEach(function (m) {
          body.appendChild(h("button", { type: "button", class: "chip" + (a.single === m.id ? " on" : ""), onclick: function () { a.single = m.id; draw(); } }, m.displayName));
        });
      } else if (a.mode === "alternate") {
        var moveTo = function (from, to) {
          var id = a.rotation.splice(from, 1)[0];
          a.rotation.splice(to, 0, id);
          draw();
        };
        var list = h("ol", { class: "turns" }, a.rotation.map(function (id, i) {
          var last = i === a.rotation.length - 1;
          return h("li", {},
            h("span", { class: "turn-n" }, String(i + 1)),
            h("span", { class: "grow" }, memberName(id), i === 0 ? h("small", {}, task ? "di turno ora" : "inizia") : null),
            h("button", { type: "button", class: "icon ghost", title: "Prima", "aria-label": "Sposta prima", disabled: i === 0, onclick: function () { moveTo(i, i - 1); } }, "↑"),
            h("button", { type: "button", class: "icon ghost", title: "Dopo", "aria-label": "Sposta dopo", disabled: last, onclick: function () { moveTo(i, i + 1); } }, "↓"));
        }));
        body = h("div", {},
          h("div", { class: "chips" }, members.map(function (m) {
            var on = a.rotation.indexOf(m.id) >= 0;
            return h("button", { type: "button", class: "chip" + (on ? " on" : ""), onclick: function () {
              if (on) a.rotation = a.rotation.filter(function (x) { return x !== m.id; }); else a.rotation.push(m.id);
              draw();
            } }, m.displayName);
          })),
          a.rotation.length >= 2 ? h("div", {},
            list,
            h("div", { class: "row", style: "margin-top:6px" },
              h("div", { class: "grow muted", style: "font-size:.8rem" }, "Dopo l'ultimo si ricomincia dal primo."),
              h("button", { type: "button", class: "chip", onclick: function () { a.rotation.reverse(); draw(); } }, "⇅ Inverti ordine"))
          ) : h("div", { class: "muted", style: "margin-top:6px;font-size:.8rem" }, "Scegli almeno due persone.")
        );
      } else if (a.mode === "custom") {
        body = h("div", {});
        a.slots.forEach(function (slot, i) {
          var who = h("select", { onchange: function (e) { slot.userId = Number(e.target.value); } });
          members.forEach(function (m) { var o = h("option", { value: String(m.id) }, m.displayName); if (m.id === slot.userId) o.selected = true; who.appendChild(o); });
          var kind = h("select", { onchange: function (e) { slot.kind = e.target.value; draw(); } });
          SLOT_KINDS.forEach(function (k) { var o = h("option", { value: k[0] }, k[1]); if (k[0] === slot.kind) o.selected = true; kind.appendChild(o); });
          var date = h("input", { type: "date", value: slot.date, onchange: function (e) { slot.date = e.target.value; draw(); } });
          body.appendChild(h("div", { class: "slot" }, who, kind,
            h("div", { style: "grid-column: 1 / -1" }, date),
            h("div", { class: "slot-foot" }, h("span", {}, slotDescription(slot.kind, slot.date)),
              h("button", { type: "button", class: "danger ghost", onclick: function () { a.slots.splice(i, 1); draw(); } }, "Rimuovi"))
          ));
        });
        body.appendChild(h("button", { type: "button", style: "margin-top:8px", onclick: function () {
          var last = a.slots[a.slots.length - 1];
          var next = last ? new Date(slotWindow(last.date, last.kind).dueAt).getTime() : Date.now();
          var nextUser = last ? members[(members.map(function (m) { return m.id; }).indexOf(last.userId) + 1) % members.length].id : state.data.viewerId;
          a.slots.push({ userId: nextUser, kind: last ? last.kind : "week", date: toDateInput(next) });
          draw();
        } }, "+ Aggiungi turno"));
        body.appendChild(h("div", { class: "muted", style: "margin-top:6px;font-size:.8rem" },
          "Il turno con la scadenza piu' vicina decide a chi tocca. Finiti i turni, l'attivita' torna a chiunque con la frequenza normale."));
      }
      wrap.replaceChildren(h("div", { class: "assign-title" }, "A chi tocca"), modes);
      if (body) wrap.appendChild(body);
    }
    draw();

    return {
      el: wrap,
      value: function () {
        if (a.mode === "single") return { mode: "single", userIds: a.single ? [a.single] : [] };
        if (a.mode === "alternate") {
          // Ordine non toccato: rimanda la rotazione salvata cosi' il turno attuale non si azzera.
          var same = task && task.assignMode === "alternate" && a.rotation.join(",") === currentFirst(task).join(",");
          return { mode: "alternate", userIds: same ? task.assignUserIds : a.rotation };
        }
        if (a.mode === "custom") return { mode: "custom", slots: a.slots.filter(function (s) { return s.date; }).map(function (s) {
          var w = slotWindow(s.date, s.kind);
          return { userId: s.userId, kind: s.kind, startsAt: w.startsAt, dueAt: w.dueAt };
        }) };
        return { mode: "anyone" };
      }
    };
  }

  // ---------- Form attivita' ----------
  function taskForm(task) {
    var startMs = task ? task.intervalMs : WEEK;
    var preset = FREQUENCIES.filter(function (f) { return f.ms === startMs; })[0];
    var current = intervalToInput(startMs);
    var name = h("input", { type: "text", maxlength: "80", placeholder: "Es. Pulire il bagno", value: task ? task.name : "" });
    var freq = { value: preset ? preset.value : "custom" };
    var freqChips = h("div", { class: "chips" });
    function drawFrequency() {
      var options = FREQUENCIES.concat([{ label: "Personalizzata...", value: "custom" }]);
      freqChips.replaceChildren.apply(freqChips, options.map(function (f) {
        return h("button", { type: "button", class: "chip" + (freq.value === f.value ? " on" : ""), onclick: function () {
          freq.value = f.value; drawFrequency(); syncFrequency();
        } }, f.label);
      }));
    }
    var n = h("input", { type: "number", min: "1", value: String(current.n) });
    var unit = h("select", {});
    ["ore", "giorni", "settimane", "mesi"].forEach(function (u) {
      var opt = h("option", { value: u }, u); if (u === current.unit) opt.selected = true; unit.appendChild(opt);
    });
    var customRow = h("div", { class: "row", style: "margin-top:8px" }, "Ogni", n, unit);
    function syncFrequency() { customRow.style.display = freq.value === "custom" ? "" : "none"; }
    drawFrequency(); syncFrequency();
    var severity = h("select", {});
    ["low", "medium", "high"].forEach(function (s) {
      var opt = h("option", { value: s }, SEVERITY[s]); if ((task ? task.severity : "medium") === s) opt.selected = true; severity.appendChild(opt);
    });
    var assign = assignmentEditor(task);
    var notify = h("input", { type: "checkbox" }); notify.checked = state.data.house.notifyChanges;
    var label = task ? "Avvisa il gruppo della modifica" : "Avvisa il gruppo della nuova attivita'";

    function save() {
      var body = { name: name.value, interval: freq.value === "custom" ? n.value + " " + unit.value : freq.value, severity: severity.value, notify: notify.checked, assignment: assign.value() };
      var request = task ? api("PATCH", "/api/houses/" + state.houseId + "/tasks/" + task.id, body) : api("POST", "/api/houses/" + state.houseId + "/tasks", body);
      request.then(function () { state.editing = null; state.adding = false; return loadHouse(); }).catch(fail);
    }

    return h("div", { class: "card" },
      h("div", { class: "row" }, h("div", { class: "grow" }, name)),
      h("div", { class: "assign-title", style: "margin-top:10px" }, "Frequenza"),
      freqChips,
      customRow,
      h("div", { class: "row", style: "margin-top:8px" }, severity),
      assign.el,
      h("label", { class: "check", style: "margin-top:10px" }, notify, label),
      h("div", { class: "row", style: "margin-top:10px" },
        h("button", { class: "primary", onclick: save }, "Salva"),
        h("button", { class: "ghost", onclick: function () { state.editing = null; state.adding = false; render(); } }, "Annulla")
      )
    );
  }

  // ---------- Scambi di turno ----------
  /** "a Luca" ma "ad Anna". */
  function toName(name) { return (name.charAt(0).toLowerCase() === "a" ? "ad " : "a ") + name; }
  function swapAction(path) {
    api("POST", "/api/houses/" + state.houseId + path).then(function (data) { state.data = data; state.error = ""; state.swapPicking = null; state.handoffPicking = null; render(); }).catch(fail);
  }

  function sendSwap(task, targetId) {
    api("POST", "/api/houses/" + state.houseId + "/tasks/" + task.id + "/swap", { targetId: targetId })
      .then(function (data) { state.data = data; state.error = ""; state.swapPicking = null; state.handoffPicking = null; render(); }).catch(fail);
  }

  /** Con due persone in rotazione chiede subito all'altra; con di piu' mostra la scelta sotto la card. */
  function askSwap(task) {
    var others = task.assignUserIds.filter(function (id) { return id !== state.data.viewerId; });
    if (others.length === 1) {
      if (confirm("Chiedere " + toName(memberName(others[0])) + " di scambiarvi il turno di «" + task.name + "»?")) sendSwap(task, others[0]);
      return;
    }
    state.handoffPicking = null;
    state.swapPicking = state.swapPicking === task.id ? null : task.id;
    render();
  }

  function swapPicker(task) {
    var others = task.assignUserIds.filter(function (id) { return id !== state.data.viewerId; });
    return h("div", { class: "swap-pick" },
      h("div", { class: "muted", style: "font-size:.85rem" }, "Con chi vuoi scambiare il turno?"),
      h("div", { class: "chips" },
        others.map(function (id) { return h("button", { class: "chip", onclick: function () { sendSwap(task, id); } }, memberName(id)); }),
        h("button", { class: "chip ghost", onclick: function () { state.swapPicking = null; render(); } }, "Annulla")));
  }

  // ---------- Passa a... ----------
  /** Coinquilini a cui passare un'attivita': tutti tranne te e chi e' fuori casa. */
  function handoffCandidates() {
    var away = (state.data.absences || []).map(function (a) { return a.userId; });
    return state.data.members.filter(function (m) { return m.id !== state.data.viewerId && away.indexOf(m.id) < 0; });
  }

  function sendHandoff(task, targetId) {
    api("POST", "/api/houses/" + state.houseId + "/tasks/" + task.id + "/handoff", { targetId: targetId })
      .then(function (data) { state.data = data; state.error = ""; state.handoffPicking = null; render(); }).catch(fail);
  }

  /** Con un solo coinquilino chiede subito a lui; con di piu' mostra la scelta sotto il dettaglio. */
  function askHandoff(task) {
    var others = handoffCandidates();
    if (others.length === 1) {
      if (confirm("Chiedere " + toName(others[0].displayName) + " di fare «" + task.name + "» al posto tuo, solo per questa volta?")) sendHandoff(task, others[0].id);
      return;
    }
    state.swapPicking = null;
    state.handoffPicking = state.handoffPicking === task.id ? null : task.id;
    render();
  }

  function handoffPicker(task) {
    return h("div", { class: "swap-pick" },
      h("div", { class: "muted", style: "font-size:.85rem" }, "Chi la fa al posto tuo, solo per questa volta?"),
      h("div", { class: "chips" },
        handoffCandidates().map(function (m) { return h("button", { class: "chip", onclick: function () { sendHandoff(task, m.id); } }, m.displayName); }),
        h("button", { class: "chip ghost", onclick: function () { state.handoffPicking = null; render(); } }, "Annulla")));
  }

  /** Banner in alto: richieste di scambio di turno e "Passa a..." in attesa (rispondi, annulla o solo informativo). */
  function viewSwaps() {
    var list = state.data.swaps || [];
    if (!list.length) return null;
    var me = state.data.viewerId;
    return h("div", {}, list.map(function (w) {
      var base = "/swaps/" + w.id;
      if (w.kind === "handoff") return handoffBanner(w, base, me);
      if (w.targetId === me) {
        return h("div", { class: "away pending" },
          h("div", { class: "grow" }, "🔄 " + w.requesterName + " ti chiede di scambiarvi il turno",
            h("small", {}, "«" + w.taskName + "»: se accetti vi invertite nella rotazione.")),
          h("button", { class: "ghost", onclick: function () { swapAction(base + "/reject"); } }, "Rifiuto"),
          h("button", { class: "primary", onclick: function () { swapAction(base + "/accept"); } }, "✅ Accetto"));
      }
      if (w.requesterId === me) {
        return h("div", { class: "away" },
          h("div", { class: "grow" }, "🔄 Hai chiesto " + toName(w.targetName) + " di scambiarvi il turno",
            h("small", {}, "«" + w.taskName + "» · in attesa della risposta")),
          h("button", { class: "ghost", onclick: function () { swapAction(base + "/cancel"); } }, "Annulla"));
      }
      return h("div", { class: "away" },
        h("div", { class: "grow" }, "🔄 " + w.requesterName + " ha chiesto " + toName(w.targetName) + " di scambiarsi il turno",
          h("small", {}, "«" + w.taskName + "» · in attesa della risposta")));
    }));
  }

  function handoffBanner(w, base, me) {
    if (w.targetId === me) {
      return h("div", { class: "away pending" },
        h("div", { class: "grow" }, "🤝 " + w.requesterName + " ti chiede di fare «" + w.taskName + "» al posto suo",
          h("small", {}, "Solo per questa volta: poi torna come prima.")),
        h("button", { class: "ghost", onclick: function () { swapAction(base + "/reject"); } }, "Rifiuto"),
        h("button", { class: "primary", onclick: function () { swapAction(base + "/accept"); } }, "✅ Accetto"));
    }
    if (w.requesterId === me) {
      return h("div", { class: "away" },
        h("div", { class: "grow" }, "🤝 Hai chiesto " + toName(w.targetName) + " di fare «" + w.taskName + "» al posto tuo",
          h("small", {}, "In attesa della risposta")),
        h("button", { class: "ghost", onclick: function () { swapAction(base + "/cancel"); } }, "Annulla"));
    }
    return h("div", { class: "away" },
      h("div", { class: "grow" }, "🤝 " + w.requesterName + " ha chiesto " + toName(w.targetName) + " di fare «" + w.taskName + "» al posto suo",
        h("small", {}, "In attesa della risposta")));
  }

  // ---------- Viste ----------
  // "Prima le mie": le tue in cima, poi quelle di chiunque, poi degli altri (Array.sort e' stabile).
  function ownerRank(t) {
    if (!state.mineFirst) return 0;
    if (t.assigneeId === state.data.viewerId) return 0;
    return t.assigneeId === null || t.assigneeId === undefined ? 1 : 2;
  }
  function orderToggle() {
    var seg = h("div", { class: "seg", role: "tablist" });
    [[false, "Tutte"], [true, "Prima le mie"]].forEach(function (o) {
      seg.appendChild(h("button", { class: state.mineFirst === o[0] ? "on" : "", "aria-pressed": state.mineFirst === o[0] ? "true" : "false", onclick: function () {
        state.mineFirst = o[0];
        try { localStorage.setItem("taskOrder", o[0] ? "mine" : "all"); localStorage.removeItem("dlMine"); } catch (e) {}
        render();
      } }, o[1]));
    });
    return seg;
  }

  /** Scheda Attivita': la lista per scadenza (con le azioni) e il pulsante per aggiungerne una. */
  function viewTasks() {
    return h("div", {},
      state.adding ? taskForm(null) : h("button", { class: "primary dl-add", onclick: function () { state.adding = true; state.editing = null; render(); } }, "+ Nuova attivita'"),
      viewTimeline()
    );
  }

  function logText(entry) {
    if (entry.userId === null && entry.detail) return "\\"" + entry.taskName + "\\": " + entry.detail;
    if (entry.kind === "done") return "ha fatto \\"" + entry.taskName + "\\"";
    if (entry.kind === "created") return (entry.detail === "ripristinata" ? "ha ripristinato \\"" : "ha aggiunto \\"") + entry.taskName + "\\"";
    if (entry.kind === "deleted") return "ha eliminato \\"" + entry.taskName + "\\"";
    return "ha modificato \\"" + entry.taskName + "\\"" + (entry.detail ? " (" + entry.detail + ")" : "");
  }

  function viewLog() {
    if (!state.data.log.length) return h("p", { class: "muted" }, "Il registro e' ancora vuoto.");
    var list = h("ul", { class: "plain" });
    state.data.log.forEach(function (entry) {
      var restore = entry.restorable ? h("button", { onclick: function () {
        api("POST", "/api/houses/" + state.houseId + "/log/" + entry.id + "/restore").then(loadHouse).catch(fail);
      } }, "Ripristina") : null;
      var head = entry.userId === null
        ? h("div", {}, "⏭ " + logText(entry))
        : h("div", {}, h("strong", {}, entry.userName), " " + logText(entry));
      list.appendChild(h("li", { class: "row" },
        h("div", { class: "grow" }, head, h("div", { class: "muted" }, when(entry.createdAt))),
        restore
      ));
    });
    return h("div", { class: "card" }, list);
  }

  // ---------- Fuori casa ----------
  function sinceLabel(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    if (ms < HOUR) return "da poco";
    return "da " + shortLeft(ms);
  }
  function absenceAction(path, confirmText) {
    if (confirmText && !confirm(confirmText)) return;
    api("POST", "/api/houses/" + state.houseId + path).then(function (data) { state.data = data; state.error = ""; render(); }).catch(fail);
  }

  /** Banner sopra la timeline: chi e' fuori casa e le richieste da confermare. */
  function viewAbsences() {
    var list = state.data.absences || [];
    if (!list.length) return null;
    var me = state.data.viewerId;
    return h("div", {}, list.map(function (a) {
      var mine = a.userId === me;
      var base = "/absences/" + a.id;
      if (a.status === "pending") {
        return h("div", { class: "away pending" },
          h("div", { class: "grow" }, mine ? "🧳 Hai detto che sei fuori casa" : "🧳 " + a.userName + " dice di essere fuori casa",
            h("small", {}, mine ? "Le tue attivita' sono in pausa da ora; se nessuno conferma ripartono." : "Intanto le sue attivita' sono in pausa. Se non e' vero rifiuta e ripartono.")),
          mine ? h("button", { class: "ghost", onclick: function () { absenceAction(base + "/cancel"); } }, "Annulla") : null,
          mine ? null : h("button", { class: "ghost", onclick: function () { absenceAction(base + "/reject"); } }, "Non e' vero"),
          mine ? null : h("button", { class: "primary", onclick: function () { absenceAction(base + "/approve"); } }, "✅ Confermo")
        );
      }
      return h("div", { class: "away" },
        h("div", { class: "grow" }, mine ? "🧳 Sei fuori casa " + sinceLabel(a.startsAt) : "🧳 " + a.userName + " e' fuori casa " + sinceLabel(a.startsAt),
          h("small", {}, (mine ? "Le tue attivita' sono in pausa" : "Le sue attivita' sono in pausa") + (a.approvedByName ? " · ok di " + a.approvedByName : ""))),
        h("button", { class: mine ? "primary" : "", onclick: function () {
          absenceAction(base + "/end", mine ? null : "Segnare il rientro di " + a.userName + "?");
        } }, mine ? "🏠 Sono rientrato" : "🏠 Segna rientro")
      );
    }));
  }

  function awayCard() {
    var open = (state.data.absences || []).filter(function (a) { return a.userId === state.data.viewerId; })[0];
    return h("div", { class: "card" },
      h("p", { style: "margin:0 0 6px" }, "Vai via qualche giorno? Dillo qui: le attivita' che toccano a te vanno subito in pausa (niente avvisi ne' insulti). Se un coinquilino conferma la pausa vale dal momento della richiesta, se rifiuta ripartono come prima."),
      h("p", { class: "muted", style: "margin:0 0 10px" }, "Al rientro, quelle scadute mentre eri via vanno fatte entro la fine di quel giorno; le altre slittano di tutti i giorni in cui sei stato fuori. Il rientro lo segni tu o un coinquilino. Dal gruppo Telegram: /fuori e /rientro."),
      open ? h("p", { class: "muted", style: "margin:0" }, open.status === "pending" ? "Richiesta inviata: aspetta l'ok di un coinquilino (lo vedi in alto)." : "Sei fuori casa: quando torni premi «Sono rientrato» in alto.")
           : h("button", { class: "primary", onclick: function () { absenceAction("/absences", "Avvisare il gruppo che sei fuori casa?"); } }, "🧳 Sono fuori casa")
    );
  }

  // ---------- Abitudini settimanali ----------
  var HABIT_DAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Gio"], [5, "Ven"], [6, "Sab"], [0, "Dom"]];
  var HABIT_BANDS = [
    { key: "morning", icon: "☀️", label: "Mattina", range: "8-13" },
    { key: "afternoon", icon: "🌤", label: "Pomeriggio", range: "13-18" },
    { key: "evening", icon: "🌙", label: "Sera", range: "18-24" }
  ];
  function habitDayLabel(wd) {
    var found = HABIT_DAYS.filter(function (d) { return d[0] === wd; })[0];
    return found ? found[1] : "";
  }
  function habitBandLabel(band) {
    var found = HABIT_BANDS.filter(function (b) { return b.key === band; })[0];
    return found ? found.label : band;
  }
  function habitSlotLabel(hb) {
    return habitDayLabel(hb.weekday) + " " + habitBandLabel(hb.band).toLowerCase();
  }
  var habitDragEndedAt = 0;
  function toggleHabit(taskId, weekday, band) {
    api("POST", "/api/houses/" + state.houseId + "/habits/toggle", { taskId: taskId, weekday: weekday, band: band })
      .then(function (res) { state.data.habits = res.habits || []; state.error = ""; render(); })
      .catch(fail);
  }
  function moveHabit(taskId, fromWeekday, fromBand, toWeekday, toBand) {
    var current = state.data.habits || [];
    var prev = current.map(function (x) { return Object.assign({}, x); });
    var hasTarget = current.some(function (x) {
      return x.taskId === taskId && x.weekday === toWeekday && x.band === toBand;
    });
    var next = [];
    current.forEach(function (x) {
      if (x.taskId === taskId && x.weekday === fromWeekday && x.band === fromBand) {
        if (!hasTarget) next.push(Object.assign({}, x, { weekday: toWeekday, band: toBand }));
      } else {
        next.push(x);
      }
    });
    state.data.habits = next;
    render();
    api("POST", "/api/houses/" + state.houseId + "/habits/move", {
      taskId: taskId, fromWeekday: fromWeekday, fromBand: fromBand, toWeekday: toWeekday, toBand: toBand
    }).then(function (res) {
      state.data.habits = res.habits || []; state.error = ""; render();
    }).catch(function (err) {
      state.data.habits = prev; fail(err);
    });
  }
  function findHabitCell(x, y) {
    var el = document.elementFromPoint(x, y);
    while (el && el !== document.body) {
      if (el.classList && el.classList.contains("hb-cell")) return el;
      el = el.parentElement;
    }
    return null;
  }
  function startHabitDrag(e, taskId, taskName, fromWd, fromBand, sourceEl) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    sourceEl.classList.add("hb-dragging");
    var ghost = h("div", { class: "hb-ghost" }, "⋮⋮ " + taskName);
    ghost.style.left = e.clientX + "px";
    ghost.style.top = e.clientY + "px";
    document.body.appendChild(ghost);
    var hoverCell = null;
    var scrollEl = document.querySelector(".hb-scroll");

    function setHover(next) {
      if (hoverCell === next) return;
      if (hoverCell) hoverCell.classList.remove("hb-drop");
      hoverCell = next;
      if (hoverCell) hoverCell.classList.add("hb-drop");
    }
    function onMove(ev) {
      ghost.style.left = ev.clientX + "px";
      ghost.style.top = ev.clientY + "px";
      if (scrollEl) {
        var r = scrollEl.getBoundingClientRect();
        if (ev.clientX < r.left + 36) scrollEl.scrollLeft -= 12;
        else if (ev.clientX > r.right - 36) scrollEl.scrollLeft += 12;
      }
      setHover(findHabitCell(ev.clientX, ev.clientY));
    }
    function onEnd(ev) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
      sourceEl.classList.remove("hb-dragging");
      var target = ev.type === "pointerup" ? (findHabitCell(ev.clientX, ev.clientY) || hoverCell) : null;
      setHover(null);
      habitDragEndedAt = Date.now();
      if (target) {
        var toWd = Number(target.getAttribute("data-wd"));
        var toBand = target.getAttribute("data-band");
        if (toWd !== fromWd || toBand !== fromBand) {
          moveHabit(taskId, fromWd, fromBand, toWd, toBand);
        }
      }
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  }
  function viewHabits() {
    var habits = state.data.habits || [];
    var tasks = state.data.tasks || [];
    var taskById = {};
    tasks.forEach(function (t) { taskById[t.id] = t; });
    var todayWd = new Date().getDay();
    var myStats = state.data.stats && state.data.stats["7d"]
      ? state.data.stats["7d"].members.filter(function (m) { return m.userId === state.data.viewerId; })[0]
      : null;
    var myHabitPts = myStats ? (myStats.doneOnHabit || 0) : 0;

    var introCard = h("div", { class: "card" },
      h("div", { class: "dl-title" }, "Quando vuoi fare le pulizie settimanali 📅"),
      h("div", { style: "margin-top:8px" },
        h("span", { class: "st-kpi ok" }, "⭐ " + myHabitPts + (myHabitPts === 1 ? " punto questa settimana" : " punti questa settimana"))
      ),
      h("p", { class: "muted", style: "margin:8px 0 0" }, "Se le completi entro la fascia guadagni ⭐ punti abitudine.")
    );

    var grid = h("div", { class: "hb-grid" }, h("div", { class: "hb-corner" }));
    HABIT_DAYS.forEach(function (d) {
      grid.appendChild(h("div", { class: "hb-day" + (d[0] === todayWd ? " today" : "") }, d[1]));
    });

    HABIT_BANDS.forEach(function (b) {
      grid.appendChild(h("div", { class: "hb-band" }, b.icon + " " + b.label, h("small", {}, b.range)));
      HABIT_DAYS.forEach(function (d) {
        var wd = d[0];
        var inCell = habits.filter(function (hb) { return hb.weekday === wd && hb.band === b.key && taskById[hb.taskId]; });
        var sel = state.habitCell && state.habitCell.weekday === wd && state.habitCell.band === b.key;
        var cell = h("div", {
          role: "button",
          tabindex: "0",
          "data-wd": String(wd),
          "data-band": b.key,
          class: "hb-cell" + (inCell.length ? " has" : " empty") + (sel ? " sel" : ""),
          onclick: function () {
            if (Date.now() - habitDragEndedAt < 250) return;
            state.habitCell = sel ? null : { weekday: wd, band: b.key };
            render();
          },
          onkeydown: function (ev) {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              state.habitCell = sel ? null : { weekday: wd, band: b.key };
              render();
            }
          }
        });
        if (!inCell.length) {
          cell.appendChild(h("span", { class: "hb-plus" }, "+"));
        } else {
          inCell.forEach(function (hb) {
            var tName = taskById[hb.taskId].name;
            var pillEl = h("div", { class: "hb-pill", title: tName });
            var grip = h("span", {
              class: "hb-grip",
              title: "Trascina per spostare",
              "aria-label": "Trascina " + tName + " in un'altra casella",
              onclick: function (ev) { ev.stopPropagation(); },
              onpointerdown: function (ev) { startHabitDrag(ev, hb.taskId, tName, wd, b.key, pillEl); }
            }, "⋮⋮");
            pillEl.appendChild(grip);
            pillEl.appendChild(h("span", { class: "hb-pill-txt" }, tName));
            cell.appendChild(pillEl);
          });
        }
        grid.appendChild(cell);
      });
    });

    var sortedTasks = tasks.slice().sort(function (a, b) {
      var ra = a.assigneeId === state.data.viewerId ? 0 : (a.assigneeId === null || a.assigneeId === undefined ? 1 : 2);
      var rb = b.assigneeId === state.data.viewerId ? 0 : (b.assigneeId === null || b.assigneeId === undefined ? 1 : 2);
      return ra - rb || a.name.localeCompare(b.name, "it");
    });

    var picker = null;
    if (state.habitCell) {
      var cellDay = habitDayLabel(state.habitCell.weekday);
      var cellBand = habitBandLabel(state.habitCell.band);
      picker = h("div", { class: "hb-picker" },
        h("div", { class: "row", style: "margin-bottom:6px" },
          h("div", { class: "grow", style: "font-weight:600;font-size:.9rem" }, cellDay + " · " + cellBand),
          h("button", { class: "ghost", style: "padding:4px 8px;font-size:.82rem", onclick: function () { state.habitCell = null; render(); } }, "Chiudi")
        ),
        sortedTasks.length
          ? h("div", { class: "chips" }, sortedTasks.map(function (t) {
              var on = habits.some(function (hb) {
                return hb.taskId === t.id && hb.weekday === state.habitCell.weekday && hb.band === state.habitCell.band;
              });
              return h("button", {
                type: "button",
                class: "chip" + (on ? " on" : ""),
                onclick: function () { toggleHabit(t.id, state.habitCell.weekday, state.habitCell.band); }
              }, (on ? "✓ " : "+ ") + t.name);
            }))
          : h("p", { class: "muted", style: "margin:4px 0 0" }, "Nessuna attivita' ancora.")
      );
    }

    var calCard = h("div", { class: "card" },
      h("div", { class: "muted", style: "font-size:.84rem" }, "Tocca una casella per aggiungere o togliere attivita', oppure trascina da ⋮⋮ per spostarle."),
      h("div", { class: "hb-scroll" }, grid),
      picker
    );

    var tasksCard = h("div", { class: "card" },
      h("div", { class: "dl-title", style: "margin-bottom:6px" }, "Attivita' e fasce scelte"),
      !sortedTasks.length ? h("p", { class: "muted" }, "Nessuna attivita' ancora.") : sortedTasks.map(function (t) {
        var mine = habits.filter(function (hb) { return hb.taskId === t.id; });
        return h("div", { class: "hb-task-row" },
          h("div", { class: "grow" },
            h("div", { style: "font-weight:600;font-size:.9rem" }, t.name),
            h("div", { class: "muted", style: "font-size:.76rem" }, whoLabel(t) + " · " + t.frequency)
          ),
          mine.length
            ? h("div", { class: "chips", style: "margin-top:0" }, mine.map(function (hb) {
                return h("button", {
                  type: "button",
                  class: "hb-slot-chip",
                  title: "Rimuovi fascia",
                  onclick: function () { toggleHabit(t.id, hb.weekday, hb.band); }
                }, habitSlotLabel(hb) + " ✕");
              }))
            : h("span", { class: "muted", style: "font-size:.78rem" }, "nessuna fascia")
        );
      })
    );

    return h("div", {}, introCard, calCard, tasksCard);
  }

  // ---------- Riepilogo di inizio weekend ----------
  var WEEKDAY_NAMES = ["Domenica", "Lunedi'", "Martedi'", "Mercoledi'", "Giovedi'", "Venerdi'", "Sabato"];
  var NL2 = String.fromCharCode(10) + String.fromCharCode(10);

  function weekendDigestCard() {
    var d = state.data.weekendDigest || { enabled: true, weekday: 6, time: "09:30", intro: null, defaultIntro: "☀️ Buon weekend! Ecco cosa resta da fare", skipIfEmpty: true, preview: "", previewEmpty: false };
    var draft = state.weekendDraft;
    if (!draft) {
      draft = { enabled: d.enabled, weekday: d.weekday, time: d.time, intro: d.intro || "", skipIfEmpty: d.skipIfEmpty, dirty: false };
      state.weekendDraft = draft;
    }
    var bodyText = d.preview.indexOf(NL2) >= 0 ? d.preview.slice(d.preview.indexOf(NL2)) : "";
    var bubble = h("div", { class: "bubble" });
    var note = h("div", { class: "muted", style: "font-size:.8rem;margin-top:4px" });
    var save = h("button", { class: "primary", onclick: function () {
      api("PATCH", "/api/houses/" + state.houseId, {
        weekendDigest: { enabled: draft.enabled, weekday: draft.weekday, time: draft.time, intro: draft.intro, skipIfEmpty: draft.skipIfEmpty }
      }).then(function (data) {
        state.weekendDraft = null;
        state.data = data; state.error = ""; render();
      }).catch(fail);
    } }, "Salva");

    function refresh() {
      bubble.textContent = (draft.intro.trim() || d.defaultIntro) + bodyText;
      note.textContent = d.previewEmpty && draft.skipIfEmpty ? "Con la situazione di adesso non partirebbe: niente da segnalare." : "";
      save.disabled = !draft.dirty;
      card.className = "card digest" + (draft.enabled ? "" : " off");
    }
    function change() { draft.dirty = true; refresh(); }

    var toggle = h("input", { type: "checkbox", onchange: function (e) { draft.enabled = e.target.checked; change(); } });
    toggle.checked = draft.enabled;
    var daySel = h("select", { onchange: function (e) { draft.weekday = Number(e.target.value); change(); } });
    WEEKDAY_NAMES.forEach(function (label, idx) {
      var opt = h("option", { value: String(idx) }, label);
      if (idx === draft.weekday) opt.selected = true;
      daySel.appendChild(opt);
    });
    var time = h("input", { type: "time", value: draft.time, onchange: function (e) { if (e.target.value) { draft.time = e.target.value; change(); } } });
    var intro = h("input", { type: "text", maxlength: "200", placeholder: d.defaultIntro, value: draft.intro, oninput: function (e) { draft.intro = e.target.value; change(); } });
    var skip = h("input", { type: "checkbox", onchange: function (e) { draft.skipIfEmpty = e.target.checked; change(); } });
    skip.checked = draft.skipIfEmpty;

    var card = h("div", { class: "card digest" },
      h("div", { class: "digest-top" },
        h("label", { class: "switch" }, toggle, h("span", {})),
        h("div", { class: "title" }, "☀️ Riepilogo di inizio weekend"),
        time
      ),
      h("div", { class: "digest-body" },
        h("p", { class: "muted", style: "margin:6px 0 10px" }, "Un solo messaggio a settimana nel gruppo con ritardi, scadenze del weekend e prossime attivita'. I promemoria quotidiani ora arrivano in privato secondo le tue abitudini."),
        h("div", { class: "row", style: "margin-bottom:8px" }, h("span", { class: "muted", style: "font-size:.85rem" }, "Giorno"), daySel),
        h("div", { class: "muted", style: "font-size:.8rem;margin-bottom:4px" }, "Frase iniziale (l'elenco sotto e' automatico)"),
        intro,
        h("label", { class: "check", style: "margin-top:8px" }, skip, "Non inviare se non c'e' niente da segnalare"),
        h("div", { class: "bubble-label" }, "Anteprima, se partisse adesso"),
        bubble,
        note
      ),
      h("div", { class: "row", style: "margin-top:10px" },
        save,
        h("button", { class: "ghost", onclick: function () { draft.intro = ""; intro.value = ""; change(); } }, "Testo predefinito")
      )
    );
    refresh();
    return card;
  }

  // ---------- Insulti ----------
  var SEV_SHORT = { low: "Poco importante", medium: "Medio", high: "Importante" };

  function fillInsultPreview(template) {
    return template.split("{nome}").join(state.me.user.displayName).split("{attivita}").join("Pulire il bagno").split("{attività}").join("Pulire il bagno");
  }

  function insultsCard() {
    var sev = state.insultSev;
    var info = state.data.insults.filter(function (x) { return x.severity === sev; })[0];
    var draft = state.insultDraft[sev];
    if (!draft) { draft = { messages: info.mine.length ? info.mine.slice() : [""], dirty: false, active: 0 }; state.insultDraft[sev] = draft; }

    var seg = h("div", { class: "seg" });
    ["low", "medium", "high"].forEach(function (k) {
      seg.appendChild(h("button", { class: k === sev ? "on" : "", onclick: function () { state.insultSev = k; render(); } }, SEV_SHORT[k]));
    });

    var list = h("div", {});
    var save = h("button", { class: "primary" }, "Salva");
    var example = h("div", { class: "bubble" });
    var someone = (state.data.members.filter(function (m) { return m.id !== state.data.viewerId; })[0] || { displayName: "Anna" }).displayName;
    function refresh() {
      save.disabled = !draft.dirty;
      // Esempio: il messaggio che stai scrivendo (o il primo scritto); niente esempio finche' non scrivi nulla.
      var current = draft.messages[draft.active];
      var text = current && current.trim() ? current : draft.messages.filter(function (m) { return m.trim(); })[0];
      if (!text) {
        example.className = "bubble empty";
        example.textContent = "Scrivi un insulto per vedere come arrivera' nel gruppo.";
        return;
      }
      example.className = "bubble";
      example.textContent = "😬 Pulire il bagno · scaduta · doveva farla " + someone + String.fromCharCode(10) +
        text.split("{nome}").join(someone).split("{attivita}").join("Pulire il bagno").split("{attività}").join("Pulire il bagno").replace(/ +([,.!?;:])/g, "$1");
    }
    function drawList(focusIndex) {
      list.replaceChildren();
      if (!draft.messages.length) list.appendChild(h("p", { class: "muted", style: "margin:8px 0 0" }, "Non hai ancora scritto insulti per questa gravita'."));
      draft.messages.forEach(function (msg, i) {
        var input = h("input", { type: "text", maxlength: "200", value: msg, placeholder: "Scrivi il tuo insulto...",
          onfocus: function () { draft.active = i; refresh(); },
          oninput: function (e) { draft.messages[i] = e.target.value; draft.active = i; draft.dirty = true; refresh(); } });
        // Inserisce il segnaposto dove si trova il cursore (o in fondo).
        function insert(token) {
          var start = input.selectionStart === null ? input.value.length : input.selectionStart;
          var end = input.selectionEnd === null ? start : input.selectionEnd;
          var before = input.value.slice(0, start), after = input.value.slice(end);
          var spaced = (before && before.slice(-1) !== " " ? " " : "") + token + (after.charAt(0) !== " " ? " " : "");
          input.value = (before + spaced + after).slice(0, 200);
          var caret = Math.min(input.value.length, before.length + spaced.length);
          draft.messages[i] = input.value; draft.active = i; draft.dirty = true;
          input.focus(); input.setSelectionRange(caret, caret);
          refresh();
        }
        function tokenButton(label, token) {
          // mousedown + preventDefault: il campo non perde il cursore quando premi il pulsante.
          return h("button", { type: "button", onmousedown: function (e) { e.preventDefault(); }, onclick: function () { insert(token); } }, label);
        }
        list.appendChild(h("div", { class: "insult-item" },
          h("div", { class: "insult-row" },
            input,
            h("button", { class: "danger ghost", title: "Elimina", onclick: function () { draft.messages.splice(i, 1); draft.active = 0; draft.dirty = true; drawList(); refresh(); } }, "✕")
          ),
          h("div", { class: "tokens" }, tokenButton("+ 👤 nome", "{nome}"), tokenButton("+ 🧹 attivita'", "{attivita}"))
        ));
        if (focusIndex === i) setTimeout(function () { input.focus(); }, 0);
      });
    }
    drawList();
    save.addEventListener("click", function () {
      var payload = { insults: {} };
      payload.insults[sev] = draft.messages;
      api("PATCH", "/api/houses/" + state.houseId, payload).then(function (data) {
        delete state.insultDraft[sev]; state.data = data; state.error = ""; render();
      }).catch(fail);
    });
    refresh();

    var others = info.byOthers === 0 ? "Gli altri non ne hanno ancora scritti: contro di te il bot usa quelli predefiniti."
      : "Gli altri ne hanno scritti " + info.byOthers + " (segreti anche per te 🤫).";

    return h("div", { class: "card" },
      h("p", { class: "muted", style: "margin:0 0 10px" }, "🤫 Solo tu vedi i tuoi insulti. Quando un'attivita' scade (e al sollecito) il bot ne sceglie uno a caso tra quelli scritti dai coinquilini: i tuoi colpiscono gli altri, mai te. Con i pulsanti 👤 nome e 🧹 attivita' puoi inserire chi la doveva fare e cosa: sono facoltativi."),
      seg,
      list,
      h("button", { style: "margin-top:10px", onclick: function () { draft.messages.push(""); draft.active = draft.messages.length - 1; drawList(draft.active); refresh(); } }, "+ Aggiungi un altro"),
      h("div", { class: "muted", style: "font-size:.8rem;margin-top:8px" }, others),
      h("div", { class: "bubble-label" }, "Esempio"),
      example,
      h("div", { class: "row", style: "margin-top:10px" }, save)
    );
  }

  /** Scheda Membri: chi c'e' in casa, chi e' fuori, e il pulsante "Sono fuori casa". */
  function viewMembers() {
    var absences = state.data.absences || [];
    var members = h("ul", { class: "plain" });
    state.data.members.forEach(function (m) {
      var absence = absences.filter(function (a) { return a.userId === m.id; })[0];
      var badge = !absence ? null
        : absence.status === "active" ? h("span", { class: "badge out" }, "🧳 fuori casa " + sinceLabel(absence.startsAt))
        : h("span", { class: "badge" }, "🧳 attende l'ok");
      members.appendChild(h("li", { class: "member" },
        h("div", { class: "grow" }, m.displayName, m.id === state.data.viewerId ? h("small", {}, "(tu)") : (m.username ? h("small", {}, "@" + m.username) : null)),
        badge
      ));
    });
    return h("div", {},
      h("h2", {}, "Coinquilini"),
      h("div", { class: "card" }, members),
      h("h2", {}, "Fuori casa"),
      awayCard(),
      h("div", { class: "row", style: "margin-top:16px" },
        h("button", { onclick: function () { api("POST", "/logout").then(function () { state.me = null; renderLogin(); }); } }, "Esci")
      )
    );
  }

  /** Scheda Messaggi: tutto cio' che il bot scrive nel gruppo (promemoria, insulti, avvisi sulle modifiche). */
  function viewMessages() {
    var notify = h("input", { type: "checkbox", onchange: function (e) {
      api("PATCH", "/api/houses/" + state.houseId, { notifyChanges: e.target.checked }).then(loadHouse).catch(fail);
    } });
    notify.checked = state.data.house.notifyChanges;
    return h("div", {},
      h("h2", {}, "Promemoria nel gruppo"),
      weekendDigestCard(),
      weeklySummaryCard(),
      h("h2", {}, "I tuoi insulti segreti"),
      insultsCard(),
      h("h2", {}, "Avvisi sulle modifiche"),
      h("div", { class: "card" },
        h("label", { class: "check" }, notify, "Avvisa il gruppo quando un'attivita' viene creata o modificata"),
        h("p", { class: "muted" }, "E' il valore predefinito: puoi cambiarlo caso per caso quando salvi.")
      )
    );
  }

  // ---------- Riepilogo settimanale (foto grafico in chat) ----------

  function weeklySummaryCard() {
    var ws = state.data.weeklySummary || { enabled: true, weekday: 0, time: "20:00" };
    var draft = state.weeklyDraft;
    if (!draft) {
      draft = { enabled: ws.enabled, weekday: ws.weekday, time: ws.time, dirty: false };
      state.weeklyDraft = draft;
    }
    var save = h("button", { class: "primary", onclick: function () {
      api("PATCH", "/api/houses/" + state.houseId, {
        weeklySummary: { enabled: draft.enabled, weekday: draft.weekday, time: draft.time }
      }).then(function (data) {
        state.weeklyDraft = null;
        state.data = data; state.error = ""; render();
      }).catch(fail);
    } }, "Salva");

    function refresh() {
      save.disabled = !draft.dirty;
      card.className = "card digest" + (draft.enabled ? "" : " off");
    }
    function change() { draft.dirty = true; refresh(); }

    var toggle = h("input", { type: "checkbox", onchange: function (e) { draft.enabled = e.target.checked; change(); } });
    toggle.checked = draft.enabled;
    var daySel = h("select", { onchange: function (e) { draft.weekday = Number(e.target.value); change(); } });
    WEEKDAY_NAMES.forEach(function (label, idx) {
      var opt = h("option", { value: String(idx) }, label);
      if (idx === draft.weekday) opt.selected = true;
      daySel.appendChild(opt);
    });
    var time = h("input", { type: "time", value: draft.time, onchange: function (e) { if (e.target.value) { draft.time = e.target.value; change(); } } });
    var previewImg = h("img", { class: "st-preview", alt: "Anteprima grafico settimanale", src: "/api/houses/" + state.houseId + "/stats/chart.png?period=7d" });

    var card = h("div", { class: "card digest" },
      h("div", { class: "digest-top" },
        h("label", { class: "switch" }, toggle, h("span", {})),
        h("div", { class: "title" }, "📊 Riepilogo settimanale"),
        time
      ),
      h("div", { class: "digest-body" },
        h("p", { class: "muted", style: "margin:6px 0 8px" }, "Invia nel gruppo una foto del grafico degli ultimi 7 giorni con il pulsante «Scopri di piu'»."),
        h("div", { class: "row", style: "margin-bottom:6px" }, h("span", { class: "muted", style: "font-size:.85rem" }, "Giorno"), daySel),
        h("div", { class: "bubble-label" }, "Anteprima immagine"),
        previewImg
      ),
      h("div", { class: "row", style: "margin-top:10px" }, save)
    );
    refresh();
    return card;
  }

  // ---------- Statistiche / Bilancio ----------
  var STATS_PERIODS = [["7d", "7 giorni"], ["30d", "30 giorni"], ["all", "Tutto"]];
  var STATS_TITLES = { "7d": "Ultimi 7 giorni", "30d": "Ultimi 30 giorni", all: "Da sempre" };

  function viewStats() {
    var allStats = state.data.stats;
    if (!allStats) return h("div", { class: "card" }, h("p", { class: "muted" }, "Statistiche non disponibili."));
    var st = allStats[state.statsPeriod] || allStats["7d"];

    var periodSeg = h("div", { class: "seg", role: "tablist" });
    STATS_PERIODS.forEach(function (p) {
      periodSeg.appendChild(h("button", { class: state.statsPeriod === p[0] ? "on" : "", onclick: function () {
        state.statsPeriod = p[0]; state.openStatMember = null; render();
      } }, p[1]));
    });

    var colorSeg = h("div", { class: "seg", role: "tablist" });
    [["severity", "Gravita'"], ["timeliness", "Puntualita'"]].forEach(function (c) {
      colorSeg.appendChild(h("button", { class: state.statsColor === c[0] ? "on" : "", onclick: function () {
        state.statsColor = c[0]; render();
      } }, c[1]));
    });

    var maxLate = 3, maxDone = 4;
    st.members.forEach(function (m) {
      if (m.lateCount > maxLate) maxLate = m.lateCount;
      if (m.done > maxDone) maxDone = m.done;
    });
    // Tieni spazio a destra nella colonna Fatte per il numero totale + delta (+3).
    var barScale = 72;
    var meanPct = st.avgDone > 0 ? Math.min(barScale, (st.avgDone / maxDone) * barScale) : 0;

    var chartCard = h("div", { class: "card" },
      h("div", { class: "dl-title" }, STATS_TITLES[state.statsPeriod]),
      h("div", { class: "st-kpis" },
        h("span", { class: "st-kpi ok" }, st.totalDone === 1 ? "1 fatta" : st.totalDone + " fatte"),
        h("span", { class: "st-kpi" }, st.onTimeRate !== null ? st.onTimeRate + "% in tempo" : "— in tempo"),
        st.onHabitDone > 0 ? h("span", { class: "st-kpi ok" }, "⭐ " + st.onHabitDone + (st.onHabitDone === 1 ? " abitudine" : " abitudini")) : null,
        h("span", { class: "st-kpi" + (st.totalLate > 0 ? " late" : "") }, st.totalLate === 1 ? "1 ritardo" : st.totalLate + " ritardi")
      )
    );

    if (!st.members.length) {
      chartCard.appendChild(h("p", { class: "muted", style: "margin-top:12px" }, "Nessun coinquilino ancora."));
    } else {
      chartCard.appendChild(h("div", { class: "st-cols" },
        h("span", {}, ""),
        h("span", { class: "l" }, "← Ritardi"),
        h("span", {}, ""),
        h("div", { class: "r" }, h("span", {}, "Fatte →"), st.avgDone > 0 ? h("span", { class: "mean" }, "media " + String(st.avgDone).replace(".", ",")) : null)
      ));

      var rowsWrap = h("div", { class: "st-chart" });
      st.members.forEach(function (m) {
        var open = state.openStatMember === m.userId;
        var lPct = m.lateCount > 0 ? Math.max(12, Math.round((m.lateCount / maxLate) * 68)) : 0;
        var rPct = m.done > 0 ? Math.max(4, Math.round((m.done / maxDone) * barScale)) : 0;

        var rightBar;
        if (m.done > 0) {
          var habitCnt = m.doneOnHabit || 0;
          var otherOnTime = Math.max(0, m.doneOnTime - habitCnt);
          var segs = state.statsColor === "timeliness"
            ? [[habitCnt, "onhabit"], [otherOnTime, "ontime"], [m.doneLate, "latetime"]]
            : [[m.bySeverity.high, "high"], [m.bySeverity.medium, "medium"], [m.bySeverity.low, "low"]];
          rightBar = h("div", { class: "st-rbar", style: "width:" + rPct + "%" },
            segs.filter(function (s) { return s[0] > 0; }).map(function (s) {
              return h("i", { class: s[1], style: "width:" + ((s[0] / m.done) * 100).toFixed(1) + "%" });
            })
          );
        } else {
          rightBar = h("div", { class: "st-stub" });
        }

        var deltaEl = null;
        if (m.delta !== null) {
          var dCls = m.delta > 0 ? "pos" : m.delta < 0 ? "neg" : "eq";
          var dTxt = m.delta > 0 ? "+" + m.delta : m.delta < 0 ? String(m.delta) : "=";
          deltaEl = h("span", { class: "st-delta " + dCls }, dTxt);
        }

        var row = h("div", { class: "st-row" },
          h("div", { class: "st-line", role: "button", tabindex: "0", onclick: function () {
            state.openStatMember = open ? null : m.userId; render();
          } },
            h("div", { class: "st-who" }, m.displayName, m.awayDays > 0 ? h("small", {}, "🧳 fuori " + m.awayDays + "g") : null),
            h("div", { class: "st-left" },
              m.lateCount > 0 ? h("span", { class: "st-lnum" }, String(m.lateCount)) : null,
              m.lateCount > 0 ? h("div", { class: "st-lbar", style: "width:" + lPct + "%" }) : null
            ),
            h("div", { class: "st-axis" }),
            h("div", { class: "st-right" },
              meanPct > 0 ? h("div", { class: "st-mean", style: "left:" + meanPct.toFixed(1) + "%" }) : null,
              rightBar,
              h("span", { class: "st-rnum" }, String(m.done), (m.doneOnHabit || 0) > 0 ? h("span", { class: "st-delta pos" }, "⭐" + m.doneOnHabit) : null, deltaEl)
            )
          )
        );

        if (open) {
          var chips = h("div", { class: "st-chips" },
            h("span", { class: "st-chip ok" }, m.doneOnTime + " in tempo"),
            (m.doneOnHabit || 0) > 0 ? h("span", { class: "st-chip ok" }, "⭐ " + m.doneOnHabit + " nella tua fascia") : null,
            m.doneLate > 0 ? h("span", { class: "st-chip late" }, m.doneLate + " fatte in ritardo") : null,
            m.helpedOthers > 0 ? h("span", { class: "st-chip ok" }, "🤝 " + m.helpedOthers + " al posto di altri") : null,
            m.lateCount > 0 ? h("span", { class: "st-chip late" }, "⚠️ " + m.lateCount + (m.lateCount === 1 ? " ritardo sui turni" : " ritardi sui turni")) : null
          );
          var taskSummary = m.tasks.length
            ? m.tasks.map(function (t) { return t.taskName + " ×" + t.count + (t.late ? " (" + t.late + " in ritardo)" : ""); }).join(" · ")
            : "Nessuna attivita' completata in questo periodo.";
          row.appendChild(h("div", { class: "st-detail" }, chips, h("div", {}, taskSummary)));
        }
        rowsWrap.appendChild(row);
      });
      chartCard.appendChild(rowsWrap);

      var legendItems = state.statsColor === "timeliness"
        ? [["#c0392b", "Ritardi sui turni"], ["var(--ok)", "Nella tua fascia ⭐"], ["#89cbb7", "In tempo"], ["var(--warn)", "In ritardo"]]
        : [["#c0392b", "Ritardi sui turni"], ["#2f6f5e", "Importanti"], ["#5fb89f", "Medie"], ["#a8d8ca", "Poco imp."]];
      var legend = h("div", { class: "st-legend" },
        legendItems.map(function (it) {
          return h("span", {}, h("i", { class: "st-swatch", style: "background:" + it[0] }), it[1]);
        })
      );
      if (st.avgDone > 0) {
        legend.appendChild(h("span", {}, h("i", { style: "display:inline-block;width:2px;height:11px;border-left:2px dashed var(--ok)" }), "Media"));
      }
      chartCard.appendChild(legend);
    }

    var out = [
      h("div", { class: "st-top" }, periodSeg, colorSeg),
      chartCard
    ];

    if (st.byTask.length) {
      var taskCard = h("div", { class: "card" }, h("div", { class: "dl-title", style: "margin-bottom:6px" }, "Chi fa cosa"));
      st.byTask.forEach(function (row) {
        taskCard.appendChild(h("div", { class: "st-task-row" },
          h("div", { class: "st-task-head" },
            h("span", {}, row.taskName),
            h("span", { class: "tag " + row.severity }, SEVERITY[row.severity] + " · " + row.total)
          ),
          h("div", { class: "st-task-who" },
            row.byMember.map(function (bm) {
              return h("span", { class: bm.count === 0 ? "st-zero" : "" }, bm.displayName + " " + bm.count);
            })
          )
        ));
      });
      out.push(taskCard);
    }

    if (st.lateItems.length) {
      var lateCard = h("div", { class: "card" }, h("div", { class: "dl-title", style: "margin-bottom:6px" }, "Ritardi del periodo"));
      st.lateItems.forEach(function (item) {
        var who = item.open
          ? "ancora da fare · ritardo di " + shortLeft(item.overdueMs) + (item.assigneeName ? " · tocca a " + item.assigneeName : "")
          : "fatta con " + shortLeft(item.overdueMs) + " di ritardo" +
            (item.assigneeName && item.completedByName && item.assigneeName !== item.completedByName
              ? " · toccava a " + item.assigneeName + ", fatta da " + item.completedByName
              : (item.completedByName ? " · " + item.completedByName : ""));
        lateCard.appendChild(h("div", { class: "st-task-row" },
          h("div", { class: "st-task-head" },
            h("span", {}, (item.open ? "⚠️ " : "") + item.taskName),
            h("span", { class: "tag " + item.severity }, SEVERITY[item.severity])
          ),
          h("div", { class: "muted", style: "font-size:.82rem;margin-top:2px" }, who)
        ));
      });
      out.push(lateCard);
    }

    return h("div", {}, out);
  }

  function render() {
    if (!state.me) { renderLogin(); return; }
    if (!state.me.houses.length) {
      root.replaceChildren(
        h("h1", {}, "Ciao " + state.me.user.displayName),
        h("div", { class: "card" },
          h("p", {}, "Non fai ancora parte di nessuna casa."),
          h("p", { class: "muted" }, "Aggiungi @" + BOT_USERNAME + " al gruppo Telegram della casa e scrivi /start nel gruppo. Poi usa un comando (es. /attivita) per entrare tra i coinquilini.")
        )
      );
      return;
    }
    if (!state.data) { root.replaceChildren(h("p", { class: "muted" }, "Caricamento...")); return; }

    var side = h("div", { class: "head-side" },
      h("a", { class: "contrib", href: "/contribuisci", title: "Hai un'idea per il bot? Miglioralo tu" }, "🛠 Migliora"));
    var header = h("div", { class: "row head" }, h("div", { class: "grow" }, h("h1", {}, state.data.house.name), h("div", { class: "muted" }, state.me.user.displayName)), side);
    if (state.me.houses.length > 1) {
      var select = h("select", { onchange: function (e) {
        state.houseId = Number(e.target.value); state.data = null; state.editing = null; state.adding = false; state.weekendDraft = null; state.weeklyDraft = null; state.insultDraft = {}; state.habitCell = null; state.openStatMember = null;
        try { localStorage.setItem("house", String(state.houseId)); } catch (err) {}
        loadHouse();
      } });
      state.me.houses.forEach(function (x) { var o = h("option", { value: String(x.id) }, x.name); if (x.id === state.houseId) o.selected = true; select.appendChild(o); });
      side.appendChild(select);
    }

    var tabs = h("nav", {});
    [["tasks", "📋", "Attivita'"], ["habits", "Abitudini", "Abitudini"], ["stats", "📊", "Bilancio"], ["members", "👥", "Membri"], ["messages", "Messaggi", "Messaggi"]].forEach(function (t) {
      tabs.appendChild(h("button", { class: state.tab === t[0] ? "active" : "", title: t[2], "aria-label": t[2], onclick: function () { setTab(t[0]); } }, t[1]));
    });
    // Il registro e' secondario: un pulsante piccolo in fondo alla barra (solo icona su telefono).
    tabs.appendChild(h("button", { class: "minor" + (state.tab === "log" ? " active" : ""), title: "Registro", "aria-label": "Registro",
      onclick: function () { setTab("log"); } }, "🧾", h("span", { class: "lbl" }, " Registro")));

    var view = state.tab === "habits" ? viewHabits() : state.tab === "stats" ? viewStats() : state.tab === "members" ? viewMembers() : state.tab === "messages" ? viewMessages() : state.tab === "log" ? viewLog() : viewTasks();
    var parts = [header, viewAbsences(), viewSwaps(), tabs, state.error ? h("p", { class: "error" }, state.error) : null, view].filter(Boolean);
    root.replaceChildren.apply(root, parts);
  }

  setInterval(function () {
    var typing = document.activeElement && root.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (state.data && !state.editing && !state.adding && !typing) render();
  }, 60000);
  boot();
})();
</script>
</body>
</html>`;
