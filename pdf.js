/* Builds the A4 datasheet. makePdf(S, R) -> jsPDF document. */
const PDF_MAP = { "≤": "<=", "≥": ">=", "–": "-", "—": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "•": "-", "₂": "2", "₃": "3", "₄": "4", "→": "to", "ρ": "rho", "μ": "µ", "\u00a0": " ", "\u202f": " ", "₹": "INR " };
const pdfSafe = s => String(s ?? "").replace(/[^\x20-\x7e\xa0-\xff]/g, c => PDF_MAP[c] ?? "?");
const hasUnprintable = S => /[^\x00-\xff]/.test(JSON.stringify(S).replace(/./gu, c => c in PDF_MAP ? "" : c));

const nf = (x, d = 2) => x == null || !Number.isFinite(x) ? "-" : x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const mmf = x => nf(x * 1000, 0);
const durf = h => h == null ? "-" : h < 2 ? `${nf(h * 60, 1)} min` : `${nf(h, 1)} h`;
const pUnitName = S => S.pUnit === "kgcm2" ? "kg/cm²g" : S.pUnit === "psi" ? "psig" : "barg";
const dateName = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ""); return m ? `${m[3]}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m[2] - 1]}-${m[1]}` : d || ""; };

/* Everything printed on the sheet, as label/value pairs. */
function sheetData(S, R) {
  const pu = pUnitName(S), P = b => `${+fromBar(b, S.pUnit).toFixed(2)} ${pu}`, V = R.vertical, i = R.ins, o = R.vortex;
  const flow = q => q > 0 ? `${nf(q)} m³/h  (${nf(q * R.rho, 0)} kg/h)` : "-";
  return {
    process: [
      ["Fluid", R.fluidName], ["Service", S.eqName || SERVICES[S.service]?.name || "-"],
      ["Liquid inlet flow", flow(R.qin)], ["Liquid outlet flow", flow(R.qout)],
      ["Vapour flow", R.wv > 0 ? `${nf(R.wv, 0)} kg/h` : "None"], ["Flow margin used", `${num(S.margin)} %`],
      ["Operating pressure", P(R.pop)], ["Operating temperature", `${S.top} °C`],
      ["Liquid density", `${nf(R.rho, 0)} kg/m³`], ["Liquid viscosity", `${nf(R.mu, 2)} mPa·s`],
      ["Vapour pressure at op. temp.", `${nf(R.pv, R.pv < 1 ? 3 : 1)} kPa abs`], ["Flash point", R.mix?.fp != null ? `${R.mix.fp} °C (approx.)` : "-"],
      ...(R.wv > 0 ? [["Vapour density", `${nf(R.rhov, 2)} kg/m³`], ["Vapour molecular weight", nf(R.mwv, 1)]] : [])
    ],
    vessel: [
      ["Orientation", V ? "Vertical" : "Horizontal"],
      ["Inside diameter", `${mmf(R.D)} mm`], ["Length, tangent to tangent", `${mmf(R.L)} mm`], ["Overall inside length", `${mmf(R.v.overall)} mm`],
      ["L/D", nf(R.ld, 2)], [V ? "Top head" : "Heads", HEADS[S.headA]], ...(V ? [["Bottom head", HEADS[S.headB] + (S.headB === "cone" ? `, ${S.apex}° included` : "")]] : []),
      ["Total volume", `${nf(R.v.total)} m³`], ["Volume required", `${nf(R.vReq)} m³`], ["Working volume, LLL to HLL", `${nf(R.workAct)} m³`],
      ["Hold-up time, LLL to HLL", durf(R.tAct)], ["Fill at HLL / LLL", `${nf(R.fH * 100, 0)} % / ${nf(R.fL * 100, 0)} %`],
      ["High liquid level (HLL)", `${mmf(R.lvl.hi)} mm`], ["Normal liquid level (NLL)", `${mmf(R.lvl.n)} mm`], ["Low liquid level (LLL)", `${mmf(R.lvl.lo)} mm`],
      ["Sizing governed by", R.govern], ["Vortex breaker", o ? `${o.verdict}${R.vb ? "; provided" : "; not provided"}` : "-"],
      ["Demister", R.wv > 0 && S.demister === "mesh" ? "Wire mesh, 150 mm" : "None"], ["Inlet device", INLET_DEVICE[S.inDev]?.name || "-"], ["Support", R.support]
    ],
    design: [
      ["Design pressure", P(R.pdes) + (S.fv ? " and full vacuum" : "")], ["Design temperature", `${S.tdes} °C`],
      ["Minimum design metal temp.", S.mdmt !== "" && S.mdmt != null ? `${S.mdmt} °C` : "-"], ["Hydrotest pressure (min.)", R.slab ? "Filled with water" : P(R.pTest)],
      ["Design code", S.code || "-"], ["Shell and head material", R.mat.name],
      ["Internals material", S.moInt || "-"], ["Gasket material", S.gasket || "-"],
      ["Corrosion allowance", `${R.ca} mm`], ["Joint efficiency / radiography", `${R.E} / ${S.rt || "-"}`],
      ["Shell thickness, calc. / nominal", `${nf(R.tShell, 1)} / ${R.nShell} mm`], [V ? "Top / bottom head nominal" : "Head nominal", V ? `${R.nHeadA} / ${R.nHeadB} mm` : `${R.nHeadA} mm`],
      ["Empty weight (approx.)", `${nf(R.wEmpty, 0)} kg`], ["Operating weight at HLL", `${nf(R.wOper, 0)} kg`],
      ["Weight full of water", `${nf(R.wTest, 0)} kg`], ["Jacket or coil", S.jacket || "None"],
      ["Location", S.loc || "-"], ["Wind / seismic basis", S.wind || "-"]
    ],
    insul: i.t ? [
      ["Requirement", { hot: "Heat conservation", pp: "Personnel protection", cold: "Cold conservation" }[i.kind]], ["Material", i.mat.name],
      ["Thickness", `${i.t} mm`], ["Cladding", S.clad || "-"],
      ["Ambient temperature", `${i.amb} °C`], ["Outer surface temperature", `${nf(i.ts, 0)} °C`],
      [i.Q < 0 ? "Heat gain" : "Heat loss", `${nf(Math.abs(i.Q), 2)} kW`], ["Insulated area (approx.)", `${nf(i.area, 1)} m²`]
    ] : [["Requirement", "None"], ["Ambient temperature", `${i.amb} °C`]],
    calc: [
      ["Design flow for hold-up", R.qhold > 0 ? `${nf(R.qhold)} m³/h, including ${num(S.margin)} % margin` : "-"],
      ["Working volume required", S.basis === "time" ? `${nf(R.qhold)} m³/h x ${S.t} ${S.tUnit} = ${nf(R.vWork)} m³` : `${nf(R.vWork)} m³`],
      ["Total volume required", `${nf(R.vWork)} / (${nf(R.fH)} - ${nf(R.fL)}) = ${nf(R.vReq)} m³`],
      ["Diameter from volume", `D = [V / (pi/4 x L/D + kA + kB)]^(1/3) = ${mmf(R.dVol)} mm; selected ${mmf(R.D)} mm`],
      ["Head volumes", `${nf(R.v.va, 3)} m³ and ${nf(R.v.vb, 3)} m³`],
      ["Total volume provided", `${nf(R.v.total)} m³ (${nf((R.v.total / R.vReq - 1) * 100, 1)} % above requirement)`],
      ...(R.wv > 0 ? [["Souders-Brown vapour check", `K = ${nf(R.k, 3)} m/s; allowed ${nf(R.vmax, 2)} m/s; actual ${nf(R.vVap, 2)} m/s`]] : []),
      ["Net accumulation", !(R.qin > 0 && R.qout > 0) ? "-" : Math.abs(R.net) < 1e-6 ? "Balanced" : `${R.net > 0 ? "+" : ""}${nf(R.net)} m³/h; NLL to ${R.net > 0 ? "HLL" : "LLL"} in ${durf(R.tNet)}`],
      ...(o ? [["Outlet Froude number", `v / (g d)^0.5 = ${nf(o.vel)} / (9.81 x ${nf(o.d, 3)})^0.5 = ${nf(o.Fr)}`],
        ["Critical submergence", `S = d (1 + 2.3 Fr) = ${mmf(o.need)} mm; available at LLL ${mmf(o.have)} mm${R.slab ? ` above the side outlet, set ${mmf(R.outElev)} mm above the floor` : ""}`],
        ["Vortex breaker verdict", o.verdict + ". " + o.why.join(" ")]] : []),
      ["Shell thickness", `t = P R / (S E - 0.6 P) + CA = ${nf(R.tShell, 2)} mm, with S = ${R.stress} MPa, E = ${R.E}, P includes ${nf(R.head, 2)} bar liquid head`],
      ["Head thickness", `${nf(R.tHeadA, 2)} mm${V ? ` top; ${R.slab ? "floor on foundation, minimum plate" : `${nf(R.tHeadB, 2)} mm bottom`}` : ""}; nominal allows 15 % forming thinning on dished heads`],
      ...(i.t ? [["Insulation thickness", `${i.sug} mm suggested for ${nf(i.target, 0)} °C surface; ${i.t} mm used`]] : [])
    ]
  };
}

function makePdf(S, R) {
  const { jsPDF } = globalThis.jspdf, doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const M = 10, W = 190, BOT = 282, INK = [25, 22, 21], MUTE = [95, 88, 85], RULE = [150, 142, 138], BAR = [122, 42, 33];
  const d = sheetData(S, R); let y = 0;
  const font = (size, bold, col = INK) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...col); };
  const T = (s, x, yy, o) => doc.text(pdfSafe(s), x, yy, o), split = (s, w) => doc.splitTextToSize(pdfSafe(s), w);
  const fit = (s, w) => { const l = split(s, w); return l.length > 1 ? l[0].replace(/.{2}$/, "") + "..." : l[0] || ""; };
  const rule = (lw = .15, c = RULE) => { doc.setLineWidth(lw); doc.setDrawColor(...c); };

  function header() {
    rule(.4, INK); doc.rect(M, 8, W, 25);
    rule(); doc.line(M, 21, M + W, 21); doc.line(M + 138, 8, M + 138, 33); doc.line(M + 69, 21, M + 69, 33);
    font(14, 1); T("Vessel process datasheet", M + 3, 14.5); font(9, 0, MUTE); T(fit(S.eqName || "Vessel", 130), M + 3, 19);
    const cell = (l, v, x, yy, w) => { font(6.5, 0, MUTE); T(l, x, yy); font(8.5, 1); T(fit(v || "-", w), x, yy + 4); };
    cell("Equipment tag", S.tag, M + 140, 11.2, 30); cell("Quantity", S.qty, M + 172, 11.2, 16);
    cell("Project", [S.project, S.projNo].filter(Boolean).join(" / "), M + 3, 24.6, 64);
    cell("Site", S.site, M + 72, 24.6, 64); 
    cell("Document no.", S.docNo, M + 140, 24.6, 30); cell("Rev", S.rev, M + 172, 24.6, 16);
    y = 36.5;
  }
  const page = () => { doc.addPage(); header(); };
  const room = h => { if (y + h > BOT) page(); };
  function bar(t, keep = 14) { room(keep); doc.setFillColor(...BAR); doc.rect(M, y, W, 5.6, "F"); font(8.8, 1, [255, 255, 255]); T(t, M + 2, y + 4); y += 5.6; }
  function cellRow(pairs, x, w, lw) { /* one row of label/value pairs across w; returns height */
    const n = pairs.length, cw = w / n; font(8, 0);
    const vals = pairs.map(p => p ? split(p[1], cw - lw - 3) : [""]), h = Math.max(...vals.map(v => v.length)) * 3.4 + 1.8;
    return { h, draw(yy) {
      pairs.forEach((p, i) => { const xx = x + i * cw; rule(); doc.setFillColor(244, 241, 240); doc.rect(xx, yy, lw, h, "F"); doc.rect(xx, yy, cw, h); doc.line(xx + lw, yy, xx + lw, yy + h); if (!p) return; font(7.6, 0, MUTE); T(fit(p[0], lw - 2.5), xx + 1.6, yy + 3.6); font(8, 0); doc.text(vals[i], xx + lw + 1.6, yy + 3.6); });
    } };
  }
  function grid(list) { for (let i = 0; i < list.length; i += 2) { const r = cellRow([list[i], list[i + 1] || null], M, W, 42); room(r.h); r.draw(y); y += r.h; } y += 2.5; }
  function table(cols, rows) {
    const head = () => { let x = M; doc.setFillColor(232, 226, 224); doc.rect(M, y, W, 5.4, "F"); rule(); cols.forEach(c => { doc.rect(x, y, c.w, 5.4); font(7.4, 1); T(c.t, x + 1.4, y + 3.7); x += c.w; }); y += 5.4; };
    head();
    rows.forEach(r => { font(7.8, 0); const cells = r.map((c, i) => split(c, cols[i].w - 2.4)), h = Math.max(...cells.map(c => c.length)) * 3.3 + 1.9; if (y + h > BOT) { page(); head(); } let x = M; rule(); font(7.8, 0); cells.forEach((c, i) => { doc.rect(x, y, cols[i].w, h); doc.text(c, x + 1.4, y + 3.6); x += cols[i].w; }); y += h; });
    y += 2.5;
  }
  function sketch(x, yy, w, h) {
    const st = { body: [null, [255, 255, 255]], liquid: [null, [205, 226, 236]], shell: [INK, null, .5], noz: [INK, [255, 255, 255], .2], fl: [INK, 0, .45], sup: [INK, 0, .3], supfill: [INK, [225, 219, 217], .2], level: [[40, 90, 120], 0, .18, 1], tan: [RULE, 0, .12, 1], dim: [BAR, 0, .18], vb: [INK, [255, 210, 63], .2], vbl: [INK, 0, .2] };
    rule(); doc.rect(x, yy, w, h);
    scene(R, w - 2, h - 2, 2.55).forEach(p => {
      const s = st[p.role], ox = x + 1, oy = yy + 1;
      if (p.k === "text") { font(p.role === "dimt" ? 7.6 : 6.8, p.role !== "lvl", p.role === "dimt" ? BAR : p.role === "lvl" ? [30, 70, 95] : INK); let tx = p.x + ox, ty = p.y + oy; if (p.rot) ty += doc.getTextWidth(p.s) / 2; T(p.s, tx, ty, p.rot ? { angle: 90 } : { align: { middle: "center", end: "right", start: "left" }[p.a] }); return; }
      doc.setLineDashPattern(s[3] ? [1, .7] : [], 0);
      if (s[0]) { doc.setDrawColor(...s[0]); doc.setLineWidth(s[2]); }
      if (p.k === "line") doc.line(p.x1 + ox, p.y1 + oy, p.x2 + ox, p.y2 + oy);
      else { if (s[1]) doc.setFillColor(...s[1]); const q = p.pts; doc.lines(q.slice(1).map((c, i) => [c[0] - q[i][0], c[1] - q[i][1]]), q[0][0] + ox, q[0][1] + oy, [1, 1], s[0] && s[1] ? "FD" : s[1] ? "F" : "S", true); }
      doc.setLineDashPattern([], 0);
    });
  }

  header();
  bar("Project"); grid([["Client", S.client || "-"], ["Date", dateName(S.date) || "-"]]);
  bar("Process data"); grid(d.process);
  /* vessel rows with the sketch beside them */
  const rows = d.vessel.map(p => cellRow([p], M, 96, 44)), hh = Math.max(rows.reduce((a, r) => a + r.h, 0), 92);
  bar("Vessel", hh + 6); const y0 = y; rows.forEach(r => { r.draw(y); y += r.h; }); y = y0 + hh; sketch(M + 96, y0, W - 96, hh);
  font(6.8, 0, MUTE); T("Levels are measured from the lowest inside point of the vessel.", M, y + 3); y += 6;
  bar("Design and mechanical data", 40); grid(d.design);
  bar("Nozzle schedule", 40);
  table([{ t: "Tag", w: 13 }, { t: "Service", w: 48 }, { t: "Qty", w: 10 }, { t: "DN", w: 13 }, { t: "Rating", w: 20 }, { t: "Flow, m³/h", w: 22 }, { t: "Velocity, m/s", w: 24 }, { t: "Remarks", w: 40 }],
    R.nozzles.map(n => [n.id, n.service, String(n.qty || 1), String(n.dn), R.flange ? `Class ${R.flange} RF` : "Hold", n.q ? nf(n.q * 3600, 1) : "-", n.vel != null ? nf(n.vel, 2) : "-", n.set ? "Size set by engineer" : n.rule || `Limit ${n.vlim} m/s${n.rv2 ? `, ${nf(n.rv2, 0)} Pa` : ""}`]));
  bar("Insulation"); grid(d.insul);
  const ex = (S.extra || []).filter(e => e.k || e.v).map(e => [e.k || "-", e.v || "-"]);
  if (ex.length) { bar("Additional data"); grid(ex); }
  const notes = activeNotes(S, R);
  if (notes.length) { bar("Notes"); y += 1.2; notes.forEach((n, i) => { font(8, 0); const l = split(n, W - 9), h = l.length * 3.5 + 1; room(h); font(8, 0); T(`${i + 1}.`, M + 1.5, y + 3); doc.text(l, M + 8, y + 3); y += h; }); y += 2.5; }
  room(24); bar("Revision and approval", 22);
  table([{ t: "Rev", w: 16 }, { t: "Date", w: 28 }, { t: "Prepared by", w: 48 }, { t: "Checked by", w: 49 }, { t: "Approved by", w: 49 }], [[S.rev || "-", dateName(S.date) || "-", S.prep || " ", S.chk || " ", S.app || " "]]);
  if (S.calcPage !== false) {
    page(); bar("Sizing calculation"); d.calc.forEach(p => { const r = cellRow([p], M, W, 48); room(r.h); r.draw(y); y += r.h; }); y += 2.5;
    const issues = R.checks.filter(c => c.lvl !== "ok");
    if (issues.length) { bar("Points to review"); table([{ t: "Item", w: 40 }, { t: "Finding", w: 150 }], issues.map(c => [c.title, c.text])); }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); rule(); doc.line(M, 286, M + W, 286); font(7, 0, MUTE); T("Preliminary, for basic engineering only. Not for fabrication.", M, 290); T(`Sheet ${i} of ${n}`, M + W, 290, { align: "right" }); }
  doc.setProperties({ title: pdfSafe(`${S.tag || "Vessel"} process datasheet`), subject: pdfSafe(S.eqName || "") });
  return doc;
}
