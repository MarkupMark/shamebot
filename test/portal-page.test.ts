import { describe, expect, it } from "vitest";
import { isPortalPath, PORTAL_TAB_PATHS, renderAppPage } from "../src/web/page.js";

describe("portale", () => {
  const html = renderAppPage({ botUsername: "shamebot_test" });
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

  it("il JavaScript del portale e' valido", () => {
    expect(inline.length).toBeGreaterThan(0);
    for (const code of inline) expect(() => new Function(code)).not.toThrow();
  });

  it("Prossime scadenze raggruppa per scadenza invece della timeline", () => {
    expect(html).toContain("Entro domenica");
    expect(html).toContain("Entro fine mese");
    expect(html).not.toContain("tl-axis");
  });

  it("un solo filtro 'Tutte' / 'Prima le mie' per tutto il portale, ricordato nel browser", () => {
    expect(html).toContain("Prima le mie");
    expect(html).not.toContain("Solo mie");
    expect(html).not.toContain("Mie + chiunque");
    expect(html).toContain('localStorage.setItem("taskOrder"');
    expect(html.match(/function orderToggle/g)).toHaveLength(1);
  });

  it("'Entro domenica' parte collassato a 3 attivita' con 'Vedi tutte'", () => {
    expect(html).toContain("var WEEK_PREVIEW = 3;");
    expect(html).toContain("weekExpanded: false");
    expect(html).toContain('"Vedi tutte ("');
  });

  it("una sola lista: Prossime scadenze ha Fatto, Modifica ed Elimina e la vecchia lista non c'e' piu'", () => {
    expect(html).toContain("function taskDetails");
    expect(html).toContain('"primary dl-done"');
    expect(html).toContain('"✏️ Modifica"');
    expect(html).toContain('"🗑 Elimina"');
    expect(html).not.toContain("function taskCard");
    expect(html).not.toContain("function taskGroups");
    // la lista sta dentro la scheda Attivita', non piu' sopra tutte le schede
    expect(html).toContain("var parts = [header, viewAbsences(), viewSwaps(), tabs,");
  });

  it("'Passa a…' chiede a un coinquilino (non fuori casa) e mostra la richiesta in cima", () => {
    expect(html).toContain('"🤝 Passa a…"');
    expect(html).toContain('"/handoff"');
    expect(html).toContain("function handoffCandidates");
    expect(html).toContain('if (w.kind === "handoff") return handoffBanner(w, base, me);');
  });

  it("la frequenza 'Ogni mese' si salva come mese", () => {
    expect(html).toContain('value: "1 mese"');
    expect(html).not.toContain('value: "30 giorni"');
  });

  it("include la scheda Abitudini, Bilancio con punti abitudine e riepilogo weekend", () => {
    expect(html).toContain('["tasks", "📋", "Attivita\'"]');
    expect(html).toContain('["habits", "Abitudini", "Abitudini"]');
    expect(html).toContain("function viewHabits");
    expect(html).toContain("function weekendDigestCard");
    expect(html).toContain("onhabit");
    expect(html).toContain('["stats", "📊", "Bilancio"]');
    expect(html).toContain('["members", "👥", "Membri"]');
    expect(html).toContain("function viewStats");
    expect(html).toContain("← Ritardi");
    expect(html).toContain("Fatte →");
    expect(html).toContain("Chi fa cosa");
    expect(html).toContain('"/bilancio"');
    expect(html).toContain('"/abitudini"');
    expect(html).toContain("function weeklySummaryCard");
    expect(html).toContain("/stats/chart.png?period=7d");
  });

  it("ogni tab ha un sub-link dedicato riconosciuto da isPortalPath e dal client", () => {
    for (const p of [
      "/",
      "/login",
      ...Object.values(PORTAL_TAB_PATHS),
      "/tasks",
      "/habits",
      "/stats",
      "/members",
      "/messages",
      "/log",
      "/abitudini/",
      "/Abitudini",
    ]) {
      expect(isPortalPath(p)).toBe(true);
    }

    for (const p of ["/api/me", "/admin", "/contribuisci", "/webhook", "/sconosciuto"]) {
      expect(isPortalPath(p)).toBe(false);
    }

    expect(html).toContain("function tabFromLocation");
    expect(html).toContain("function setTab");
    expect(html).toContain('"popstate"');
    for (const tabPath of Object.values(PORTAL_TAB_PATHS)) {
      expect(html).toContain(`"${tabPath}"`);
    }
  });

  it("Abitudini: titolo aggiornato, stelle prima del testo, griglia invertita, layout largo e drag & drop", () => {
    expect(html).toContain("Quando vuoi fare le pulizie settimanali 📅");
    expect(html).not.toContain("Scegli in quali giorni e fasce");
    expect(html).not.toContain("Attiva chat privata");

    const starsIdx = html.indexOf("punto questa settimana");
    const ruleIdx = html.indexOf("Se le completi entro la fascia guadagni ⭐ punti abitudine.");
    expect(starsIdx).toBeGreaterThan(-1);
    expect(ruleIdx).toBeGreaterThan(starsIdx);

    expect(html).toContain(".hb-scroll");
    expect(html).toContain(".hb-band");
    expect(html).toContain(".hb-grip");
    expect(html).toContain("function startHabitDrag");
    expect(html).toContain("/habits/move");
    expect(html).toContain("max-width: 1140px");
  });
});
