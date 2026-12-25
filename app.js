{
const $ = id => document.getElementById(id), KEY = "vessel-sizer-v1";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const opts = o => Object.entries(o).map(([k, v]) => [k, v.name || v]);

/* ---------- starting state ---------- */
const BLANK = {
  project: "", site: "", client: "", projNo: "", tag: "", eqName: "", qty: "1", docNo: "", rev: "0", date: today(), prep: "", chk: "", app: "",
  comps: [{ id: "water", w: 100 }], fluidName: "", top: 30, pop: 0, pUnit: "bar", rhoX: "", muX: "", pvX: "",
  service: "buffer", qUnit: "m3h", qin: "", qout: "", margin: 10, basis: "time", t: 2, tUnit: "h", vol: "", holdFlow: "max", hi: 80, lo: 10,
  wv: "", mwv: "", z: 1, demister: "mesh",
  orient: "v", headA: "ellip", headB: "ellip", apex: 60, ld: 2, step: 50, dFix: "", lFix: "",
  inDev: "none", outTo: "pump", vIn: 2, vOut: 1, vVap: 20, vTwo: 15, noz: {}, dn: {}, vb: "auto",
  pdes: 3.5, tdes: 80, mdmt: "", fv: false, code: "ASME Section VIII Div 1", mat: "cs", stress: 138, je: 0.85, rt: "Spot", ca: 3, support: "auto", moInt: "Same as shell", gasket: "", jacket: "None", loc: "", wind: "",
  insType: "none", insMat: "rock", insT: "", clad: "Aluminium, 0.7 mm", amb: 35, rh: 80, notes: {}, ownNotes: "", extra: [], calcPage: true
};
const id0 = { project: "Sample project", site: "Sample site", rev: "A" };
const PRESETS = {
  solvent: { name: "Sample: toluene feed tank", s: { ...id0, tag: "V-101", eqName: "Toluene feed tank", comps: [{ id: "toluene", w: 100 }], service: "buffer", qin: 6, qout: 5, t: 2, tUnit: "h", top: 40, pop: 0.5, pdes: 3.5, tdes: 80, mat: "ss304", stress: 138, ca: 0, gasket: "Spiral wound, SS 304 / PTFE", noz: { n2: true }, ld: 2 } },
  reflux: { name: "Sample: reflux drum", s: { ...id0, tag: "V-205", eqName: "Column reflux drum", comps: [{ id: "hexane", w: 60 }, { id: "heptane", w: 40 }], service: "reflux", qin: 42, qout: 42, t: 5, tUnit: "min", hi: 75, lo: 25, top: 65, pop: 0.3, pdes: 3.5, tdes: 120, orient: "h", ld: 3, insType: "hot" } },
  flash: { name: "Sample: LPG flash drum", s: { ...id0, tag: "V-310", eqName: "LPG flash drum", comps: [{ id: "propane", w: 60 }, { id: "butane", w: 40 }], service: "flash", qin: 18, qout: 18, t: 5, tUnit: "min", hi: 45, lo: 15, wv: 9000, z: 0.82, top: 35, pop: 9.5, pdes: 14, tdes: 65, ld: 3.5, inDev: "half" } },
  caustic: { name: "Sample: caustic day tank", s: { ...id0, tag: "T-402", eqName: "Caustic day tank", comps: [{ id: "naoh50", w: 100 }], service: "day", qin: 8, qout: 0.8, t: 24, tUnit: "h", hi: 85, lo: 5, top: 45, pop: 0, pdes: 0.05, tdes: 80, holdFlow: "out", headA: "cone", headB: "flat", code: "API 650", apex: 150, ld: 1.2, mat: "ss316l", stress: 115, ca: 0, insType: "pp", noz: { over: true } } },
  blank: { name: "Blank case", s: {} }
};
const fresh = k => JSON.parse(JSON.stringify({ ...BLANK, ...PRESETS[k].s }));

/* ---------- form definition: [id, label, unit, kind, extra] ---------- */
const P = () => pUnitName(S), isV = () => S.orient === "v";
const FORM = [
  { h: "Project details", f: [["project", "Project name", "", "text", { c: "two" }], ["site", "Site name", "", "text", { c: "two" }], ["tag", "Equipment tag no.", "", "text"], ["eqName", "Equipment name", "", "text"], ["client", "Client", "", "text"], ["projNo", "Project no.", "", "text"], ["docNo", "Datasheet no.", "", "text"], ["rev", "Revision", "", "text"], ["date", "Date", "", "date"], ["qty", "Quantity", "", "text"], ["prep", "Prepared by", "", "text"], ["chk", "Checked by", "", "text"], ["app", "Approved by", "", "text"]] },
  { h: "Liquid and operating conditions", hint: "Pick one or more components by mass %. Density, viscosity and vapour pressure follow the operating temperature.", pre: "comps",
    f: [["top", "Operating temperature", "°C", "num"], ["pop", "Operating pressure", P, "num"], ["pUnit", "Pressure unit", "", "sel", { o: [["bar", "bar g"], ["kgcm2", "kg/cm² g"], ["psi", "psi g"]] }]], mid: "props",
    f2h: "Use your own property data", f2hint: "Leave blank to use the calculated value.", f2: [["fluidName", "Fluid name on datasheet", "", "text", { c: "two" }], ["rhoX", "Density", "kg/m³", "num"], ["muX", "Viscosity", "mPa·s", "num"], ["pvX", "Vapour pressure", "kPa abs", "num"]] },
  { h: "Flowrates and hold-up", hint: "Choosing a service fills in typical hold-up and levels. Change them to suit your standard.",
    f: [["service", "Service", "", "sel", { o: opts(SERVICES), c: "two" }], ["basis", "Hold-up type", "", "sel", { o: [["time", "Residence time × flow"], ["batch", "Batch or working volume"], ["gross", "Total volume is known"]], c: "two" }],
      ["qin", "Inlet liquid flow", () => S.qUnit === "kgh" ? "kg/h" : "m³/h", "num"], ["qout", "Outlet liquid flow", () => S.qUnit === "kgh" ? "kg/h" : "m³/h", "num"], ["qUnit", "Flow unit", "", "sel", { o: [["m3h", "m³/h"], ["kgh", "kg/h"]] }], ["margin", "Design margin on flow", "%", "num"],
      ["t", "Hold-up time", "", "num", { w: () => S.basis === "time" }], ["tUnit", "Time unit", "", "sel", { o: [["min", "minutes"], ["h", "hours"]], w: () => S.basis === "time" }], ["holdFlow", "Flow used for hold-up", "", "sel", { o: [["max", "Larger of the two"], ["in", "Inlet"], ["out", "Outlet"]], w: () => S.basis === "time" }],
      ["vol", () => S.basis === "batch" ? "Working volume" : "Total volume", "m³", "num", { w: () => S.basis !== "time" }], ["hi", "High level, filled volume", "%", "num"], ["lo", "Low level, filled volume", "%", "num"]],
    f2h: "Vapour in the feed", f2hint: "Leave the flow blank for a liquid-only vessel. With vapour, the diameter is also checked by Souders-Brown.", f2: [["wv", "Vapour flow", "kg/h", "num"], ["mwv", "Vapour molecular weight", "", "num", { ph: () => R.mix ? `${R.mix.mwv.toFixed(1)} from liquid` : "" }], ["z", "Compressibility Z", "", "num"], ["demister", "Demister", "", "sel", { o: [["mesh", "Wire mesh"], ["none", "None"]] }]] },
  { h: "Shape and dimensions", hint: "L/D is tangent-to-tangent length over inside diameter. Leave the fixed dimensions blank to have both calculated.",
    f: [["orient", "Orientation", "", "sel", { o: [["v", "Vertical"], ["h", "Horizontal"]] }], ["headA", () => isV() ? "Top head" : "Head type, both ends", "", "sel", { o: opts(HEADS) }], ["headB", "Bottom head", "", "sel", { o: opts(HEADS), w: isV }], ["apex", "Cone included angle", "°", "num", { w: () => S.headA === "cone" || isV() && S.headB === "cone" }], ["ld", "L/D ratio", "", "num"], ["step", "Round up to", "", "sel", { o: [["10", "10 mm"], ["50", "50 mm"], ["100", "100 mm"]] }], ["dFix", "Fix inside diameter", "mm", "num", { ph: () => "Calculated" }], ["lFix", "Fix T-T length", "mm", "num", { ph: () => "Calculated" }]], post: "ld" },
  { h: "Nozzles", hint: "Bores are Sch 40 / STD pipe. Flow nozzles meet both the velocity and the momentum limit; pick another size to override.",
    f: [["inDev", "Inlet device", "", "sel", { o: opts(INLET_DEVICE) }], ["outTo", "Liquid outlet goes to", "", "sel", { o: [["pump", "Pump suction"], ["gravity", "Gravity line"], ["press", "Pressure letdown"]] }], ["vIn", "Liquid inlet limit", "m/s", "num"], ["vOut", "Liquid outlet limit", "m/s", "num"], ["vVap", "Vapour limit", "m/s", "num", { w: () => num(S.wv) > 0 }], ["vTwo", "Two-phase inlet limit", "m/s", "num", { w: () => num(S.wv) > 0 }]], post: "nozzles" },
  { h: "Vortex breaker", post: "vortex", f: [["vb", "On the datasheet", "", "sel", { o: [["auto", "Follow the check"], ["yes", "Always provide"], ["no", "Do not provide"]], c: "two" }]] },
  { h: "Design conditions and materials",
    f: [["pdes", "Design pressure", P, "num"], ["tdes", "Design temperature", "°C", "num"], ["mdmt", "Min. design metal temp.", "°C", "num"], ["fv", "Full vacuum design", "", "chk"]], mid: "suggest",
    f2: [["code", "Design code", "", "text", { list: ["ASME Section VIII Div 1", "ASME Section VIII Div 2", "IS 2825", "EN 13445", "PD 5500", "API 650", "API 620"] }], ["mat", "Shell and head material", "", "sel", { o: opts(MATERIALS) }], ["stress", "Allowable stress", "MPa", "num"], ["je", "Joint efficiency", "", "sel", { o: [["1", "1.00"], ["0.85", "0.85"], ["0.7", "0.70"]] }], ["rt", "Radiography", "", "sel", { o: ["Full", "Spot", "None"].map(x => [x, x]) }], ["ca", "Corrosion allowance", "mm", "num"], ["moInt", "Internals material", "", "text"], ["gasket", "Gasket material", "", "text"], ["support", "Support", "", "sel", { o: [["auto", "Choose for me"], ["Legs", "Legs"], ["Skirt", "Skirt"], ["Lugs", "Lugs"], ["Foundation", "Foundation, flat bottom"], ["Two saddles", "Two saddles"]] }], ["jacket", "Jacket or coil", "", "sel", { o: ["None", "Plain jacket", "Limpet coil", "Internal coil", "Electric tracing", "Steam tracing"].map(x => [x, x]) }], ["loc", "Location", "", "text", { list: ["Outdoor", "Indoor", "Outdoor, under shed"] }], ["wind", "Wind / seismic basis", "", "text", { list: ["IS 875 / IS 1893", "ASCE 7", "EN 1991 / EN 1998"] }]] },
  { h: "Insulation", f: [["insType", "Requirement", "", "sel", { o: [["none", "None"], ["hot", "Heat conservation"], ["pp", "Personnel protection"], ["cold", "Cold conservation"]] }], ["insMat", "Material", "", "sel", { o: opts(INSUL), w: () => S.insType !== "none" }], ["insT", "Thickness", "mm", "num", { w: () => S.insType !== "none", ph: () => R.ins?.sug ? `${R.ins.sug} suggested` : "" }], ["clad", "Cladding", "", "text", { w: () => S.insType !== "none" }], ["amb", "Ambient temperature", "°C", "num"], ["rh", "Relative humidity", "%", "num"]], post: "insul" },
  { h: "Engineering notes", hint: "Ticked notes print on the datasheet. Some are ticked for you from the inputs; your own choice always wins.", post: "notes" },
  { h: "Additional datasheet rows", hint: "Add anything else the datasheet needs, such as cleaning, lining or paint details.", post: "extra" },
  { h: "Checks and calculation", post: "calc", end: 1, f: [["calcPage", "Attach the calculation sheet to the PDF", "", "chk", { c: "wide" }]] }
];

/* ---------- state ---------- */
let S, R = {}, past = [], last = "", saving;
const load = () => { try { const j = JSON.parse(localStorage.getItem(KEY)); return j && j.comps ? { ...BLANK, ...j } : null; } catch { return null; } };
const FIELDS = FORM.flatMap(s => [...(s.f || []), ...(s.f2 || [])]);
const val = x => typeof x === "function" ? x() : x;

/* ---------- rendering ---------- */
function field([id, label, unit, kind, x = {}]) {
  if (kind === "chk") return `<label class="tick ${x.c || ""}" data-f="${id}"><input type="checkbox" id="${id}"><span>${val(label)}</span></label>`;
  const c = kind === "sel" ? `<select id="${id}">${x.o.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>`
    : `<input id="${id}" type="${kind === "date" ? "date" : "text"}"${kind === "num" ? ' inputmode="decimal"' : ""}${x.list ? ` list="${id}-l"` : ""}>${x.list ? `<datalist id="${id}-l">${x.list.map(v => `<option>${esc(v)}</option>`).join("")}</datalist>` : ""}`;
  return `<label class="f ${x.c || ""}" data-f="${id}"><span><span data-t="${id}"></span> <em data-u="${id}"></em></span>${c}</label>`;
}
const slot = n => n ? `<div data-slot="${n}"></div>` : "";
$("form").innerHTML = FORM.map(s => `<section><h2>${s.h}</h2>${s.hint ? `<p class="hint">${s.hint}</p>` : ""}${slot(s.pre)}${s.post === "vortex" ? slot("vortex") : ""}${s.f ? `<div class="grid">${s.f.map(field).join("")}</div>` : ""}${slot(s.mid)}${s.f2h ? `<h3>${s.f2h}</h3><p class="hint">${s.f2hint}</p>` : ""}${s.f2 ? `<div class="grid">${s.f2.map(field).join("")}</div>` : ""}${s.post !== "vortex" ? slot(s.post) : ""}${s.end ? `<div class="go" style="margin-top:20px"><button id="pdf2" class="main" type="button">Save datasheet PDF</button><p id="msg2"></p></div>` : ""}</section>`).join("");
const slotEl = n => document.querySelector(`[data-slot="${n}"]`);
$("preset").innerHTML = `<option value="">Choose a case</option>` + Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join("");

const fluidOpts = `<optgroup label="Pure liquids">${FLUIDS.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</optgroup><optgroup label="Solutions">${SOLUTIONS.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</optgroup>`;
function drawComps() {
  slotEl("comps").innerHTML = S.comps.map((c, i) => `<div class="row"><select id="comp${i}" data-comp="${i}" aria-label="Component ${i + 1}">${fluidOpts}</select><input id="compw${i}" data-compw="${i}" inputmode="decimal" aria-label="Mass % of component ${i + 1}" value="${esc(c.w)}"><button class="x" type="button" data-del="${i}" aria-label="Remove component ${i + 1}"${S.comps.length < 2 ? " disabled" : ""}>×</button></div>`).join("") + `<button class="btn" type="button" id="addcomp">Add component</button>`;
  S.comps.forEach((c, i) => $(`comp${i}`).value = c.id);
}
function drawExtra() {
  slotEl("extra").innerHTML = S.extra.map((e, i) => `<div class="row kv"><input id="exk${i}" data-ex="${i}" data-p="k" aria-label="Row ${i + 1} label" placeholder="Label" value="${esc(e.k)}"><input id="exv${i}" data-ex="${i}" data-p="v" aria-label="Row ${i + 1} value" placeholder="Value" value="${esc(e.v)}"><button class="x" type="button" data-exdel="${i}" aria-label="Remove row ${i + 1}">×</button></div>`).join("") + `<button class="btn" type="button" id="addex">Add row</button>`;
}
function drawNotes() {
  const gs = [...new Set(NOTES.map(n => n.g))];
  slotEl("notes").innerHTML = gs.map(g => `<h3>${g}</h3>` + NOTES.filter(n => n.g === g).map(n => `<label class="tick"><input type="checkbox" id="note-${n.id}" data-note="${n.id}"><span data-nt="${n.id}"></span></label>`).join("")).join("") + `<label class="f" style="margin-top:16px"><span>Your own notes, one per line</span><textarea id="ownNotes"></textarea></label>`;
  $("ownNotes").value = S.ownNotes || "";
}
const OPT = [["level", "Level instruments", 1], ["pt", "Pressure instrument", 1], ["tt", "Temperature instrument", 1], ["mh", "Manhole or handhole", 1], ["n2", "Nitrogen / blanketing", 0], ["over", "Overflow", 0], ["cip", "Spray ball / CIP", 0], ["rec", "Pump recirculation", 0]];

function fill() { /* state -> controls */
  FIELDS.forEach(([id, , , kind]) => { const e = $(id); kind === "chk" ? e.checked = !!S[id] : e.value = S[id] ?? ""; });
  drawComps(); drawExtra(); drawNotes(); update();
}
const setHtml = (n, h) => { const e = slotEl(n); if (e._h === h) return; const a = document.activeElement?.id; e.innerHTML = e._h = h; if (a && document.activeElement?.id !== a) $(a)?.focus(); };
const LV = { bad: "Fix", warn: "Check", ok: "OK" };

function update() {
  R = compute(S);
  FIELDS.forEach(([id, label, unit, kind, x = {}]) => {
    document.querySelector(`[data-f="${id}"]`).hidden = x.w ? !x.w() : false;
    if (kind === "chk") return;
    document.querySelector(`[data-t="${id}"]`).textContent = val(label); document.querySelector(`[data-u="${id}"]`).textContent = val(unit) || "";
    if (x.ph) $(id).placeholder = val(x.ph);
  });
  setHtml("props", `<p class="props">At ${esc(S.top)} °C: <b>${nf(R.rho, 0)} kg/m³</b>, <b>${nf(R.mu, 2)} mPa·s</b>, vapour pressure <b>${nf(R.pv, R.pv < 1 ? 3 : 1)} kPa abs</b>.</p>`);
  const sp = Math.max(R.pop * 1.1, R.pop + 1.7, 3.5), st = Math.max(num(S.top) + 30, 65), spu = Math.ceil(fromBar(sp, S.pUnit) * 2) / 2;
  setHtml("suggest", `<p class="hint" style="margin-top:12px">Usual margins over operating give ${spu} ${P()} and ${Math.ceil(st / 5) * 5} °C.</p><button class="btn" type="button" id="usesug" data-p="${spu}" data-t="${Math.ceil(st / 5) * 5}">Use these values</button>`);
  NOTES.forEach(n => { const on = noteOn(S, R.v ? R : { ...R, mix: R.mix }, n); $(`note-${n.id}`).checked = on; const t = document.querySelector(`[data-nt="${n.id}"]`); t.textContent = n.t(S, R) + " "; if (S.notes[n.id] === undefined && on) { const i = document.createElement("i"); i.textContent = "Ticked for you"; t.append(i); } });
  $("pdf").disabled = $("pdf2").disabled = !!R.error;
  if (R.error) {
    $("size").innerHTML = `Nothing to size yet<small>${esc(R.error)}</small>`; $("draw").innerHTML = $("facts").innerHTML = $("issues").innerHTML = "";
    ["ld", "nozzles", "vortex", "insul", "calc"].forEach(n => setHtml(n, `<p class="hint" style="margin-top:12px">${esc(R.error)}</p>`)); return keep();
  }
  $("size").innerHTML = `${mmf(R.D)} mm ID × ${mmf(R.L)} mm T-T<small>${esc([S.tag, S.eqName].filter(Boolean).join(", ") || "Untitled vessel")}. Sizing governed by ${R.govern.toLowerCase()}.</small>`;
  $("facts").innerHTML = [["Total volume", `${nf(R.v.total)} m³`], ["Hold-up, LLL to HLL", durf(R.tAct)], ["Actual L/D", nf(R.ld)], ["Shell / head plate", `${R.nShell} / ${Math.max(R.nHeadA, R.nHeadB)} mm`], ...["N1", "N2", "N3"].map(i => R.nozzles.find(n => n.id === i)).filter(Boolean).map(n => [n.service, `DN ${n.dn}`]), ["Vortex breaker", R.vortex ? R.vortex.verdict : "No outlet flow"]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("");
  const line = c => `<p><span class="lv ${c.lvl}">${LV[c.lvl]}</span><b>${esc(c.title)}.</b> ${esc(c.text)}</p>`, open = R.checks.filter(c => c.lvl !== "ok");
  $("issues").innerHTML = open.length ? open.map(line).join("") : `<p><span class="lv ok">OK</span>All ${R.checks.length} checks pass.</p>`;
  draw();
  setHtml("ld", `<p class="hint" style="margin-top:12px">Volume needs ${mmf(R.dVol)} mm diameter at L/D ${esc(S.ld)}. Usual L/D at this design pressure: ${R.ldGuide.join(" to ")}.</p>`);
  setHtml("nozzles", `<h3>Optional connections</h3><div class="ticks">${OPT.map(([k, t, d]) => `<label class="tick"><input type="checkbox" id="opt-${k}" data-opt="${k}"${S.noz[k] ?? !!d ? " checked" : ""}><span>${t}</span></label>`).join("")}</div><div class="scroll"><table class="stack"><thead><tr><th>Tag</th><th>Service</th><th>Size</th><th class="n">Velocity</th><th class="n">Limit</th><th class="n">ρv²</th></tr></thead><tbody>${R.nozzles.map(n => `<tr class="${n.ok === false ? "over" : ""}"><td data-l="Tag"><b>${n.id}</b></td><td data-l="Service">${n.service}</td><td data-l="Size"><select id="dn-${n.id}" data-dn="${n.id}" aria-label="Size of ${n.id}"><option value="">DN ${n.auto} (auto)</option>${PIPE.map(p => `<option value="${p[0]}"${n.set && n.dn === p[0] ? " selected" : ""}>DN ${p[0]}</option>`).join("")}</select></td>${n.vel != null ? `<td class="n" data-l="Velocity">${nf(n.vel)} m/s</td><td class="n" data-l="Limit">${n.vlim} m/s</td><td class="n" data-l="ρv²">${nf(n.mom, 0)}${n.rv2 ? ` / ${nf(n.rv2, 0)}` : ""} Pa</td>` : `<td colspan="3" data-l="Basis">${n.rule}</td>`}</tr>`).join("")}</tbody></table></div>`);
  const o = R.vortex;
  if (o) { const mx = Math.max(o.need, o.have) || 1, b = (c, t, x) => `<div class="${c}"><span>${t}</span><span><u style="width:${x / mx * 100}%"></u></span><span>${mmf(x)} mm</span></div>`;
    setHtml("vortex", `<div class="vb"><strong>${o.verdict}</strong><p>${esc(o.why.join(" "))}${o.raise > 0 ? ` Raising the low level by ${mmf(o.raise)} mm would also clear it.` : ""}</p><div class="cover">${b("need", "Cover needed", o.need)}${b("", "Cover at low level", o.have)}</div></div><p class="hint" style="margin-top:10px">Critical cover S = d (1 + 2.3 Fr), with Fr ${nf(o.Fr)} at ${nf(o.vel)} m/s in DN ${R.nozzles.find(n => n.id === "N2").dn}. Suggested cross plate: ${mmf(o.w)} mm wide × ${mmf(o.h)} mm high.</p>`); }
  else setHtml("vortex", `<p class="hint" style="margin-top:12px">Enter an outlet flowrate to run this check.</p>`);
  const i = R.ins;
  setHtml("insul", i.t ? `<p class="props">${i.t} mm gives an outer surface of <b>${nf(i.ts, 0)} °C</b> and a heat ${i.Q < 0 ? "gain" : "loss"} of <b>${nf(Math.abs(i.Q), 2)} kW</b>, against ${nf(Math.abs(i.Q0), 2)} kW bare.</p>` : `<p class="hint" style="margin-top:12px">Dew point at these conditions is ${nf(i.dew, 0)} °C.</p>`);
  setHtml("calc", `<div class="chk" style="margin-top:12px">${R.checks.map(line).join("")}</div><dl class="calc">${sheetData(S, R).calc.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>`);
  keep();
}
function draw() {
  const e = $("draw"), w = e.clientWidth, h = e.clientHeight; if (!R.v || !w || !h) return;
  const fs = w < 420 ? 12 : 13.5, n = x => x.toFixed(1);
  e.setAttribute("viewBox", `0 0 ${w} ${h}`);
  e.innerHTML = scene(R, w, h, fs).map(p => { const c = p.role === "vb" ? "vbp" : p.role;
    return p.k === "poly" ? `<path class="${c}" d="M${p.pts.map(q => n(q[0]) + " " + n(q[1])).join("L")}Z"/>` : p.k === "line" ? `<line class="${c}" x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}"/>` : `<text class="${c}" font-size="${p.role === "dimt" ? fs * 1.15 : fs}" text-anchor="${p.a}" x="${n(p.x)}" y="${n(p.y)}"${p.rot ? ` transform="rotate(${p.rot} ${n(p.x)} ${n(p.y)})"` : ""}>${esc(p.s)}</text>`; }).join("");
}
const ro = new ResizeObserver(draw); ro.observe($("draw"));

/* ---------- history and persistence ---------- */
function keep() {
  const j = JSON.stringify(S); if (j === last) return;
  clearTimeout(saving);
  saving = setTimeout(() => { if (last && last !== j) { past.push(last); if (past.length > 60) past.shift(); } last = j; $("undo").disabled = !past.length; store(); }, 350);
}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
addEventListener("pagehide", () => S && store());
function flush() { const j = JSON.stringify(S); clearTimeout(saving); if (last && last !== j) past.push(last); last = j; }
function replace(s) { flush(); S = s; fill(); }
const say = t => $("msg").textContent = $("msg2").textContent = t;

/* ---------- events ---------- */
const SIDE = {
  service: () => { const p = SERVICES[S.service]; Object.assign(S, { t: p.t, tUnit: p.u, hi: p.hi, lo: p.lo }); },
  mat: () => { const m = MATERIALS[S.mat]; S.stress = m.s; S.ca = m.ca; }
};
$("form").addEventListener("input", ev => {
  const e = ev.target, d = e.dataset;
  if (d.compw) S.comps[d.compw].w = e.value;
  else if (d.comp) S.comps[d.comp].id = e.value;
  else if (d.ex) S.extra[d.ex][d.p] = e.value;
  else if (d.note) S.notes[d.note] = e.checked;
  else if (d.opt) S.noz[d.opt] = e.checked;
  else if (d.dn) { if (e.value) S.dn[d.dn] = +e.value; else delete S.dn[d.dn]; }
  else if (e.id in S) {
    const old = S[e.id]; S[e.id] = e.type === "checkbox" ? e.checked : e.value;
    if (e.id === "pUnit") for (const k of ["pop", "pdes"]) if (S[k] !== "") S[k] = +fromBar(toBar(num(S[k]), old), S.pUnit).toFixed(3);
    if (e.id === "qUnit") for (const k of ["qin", "qout"]) if (S[k] !== "") S[k] = +(S.qUnit === "kgh" ? num(S[k]) * R.rho : num(S[k]) / R.rho).toFixed(S.qUnit === "kgh" ? 0 : 3);
    SIDE[e.id]?.();
    if (e.tagName === "SELECT") FIELDS.forEach(([id, , , k]) => { if (k !== "chk" && id !== e.id && $(id).value !== String(S[id] ?? "")) $(id).value = S[id] ?? ""; });
  } else return;
  update();
});
$("form").addEventListener("submit", e => e.preventDefault());
$("form").addEventListener("click", ev => {
  const b = ev.target.closest("button"); if (!b) return; const d = b.dataset;
  if (b.id === "addcomp") { const used = S.comps.reduce((a, c) => a + num(c.w), 0); S.comps.push({ id: FLUIDS.find(f => !S.comps.some(c => c.id === f.id)).id, w: Math.max(0, +(100 - used).toFixed(1)) || 10 }); drawComps(); $(`comp${S.comps.length - 1}`).focus(); }
  else if (d.del) { S.comps.splice(+d.del, 1); if (S.comps.length === 1) S.comps[0].w = 100; drawComps(); }
  else if (b.id === "addex") { S.extra.push({ k: "", v: "" }); drawExtra(); $(`exk${S.extra.length - 1}`).focus(); }
  else if (d.exdel) { S.extra.splice(+d.exdel, 1); drawExtra(); }
  else if (b.id === "usesug") { S.pdes = +d.p; S.tdes = +d.t; $("pdes").value = S.pdes; $("tdes").value = S.tdes; }
  else return;
  update();
});
$("preset").addEventListener("change", e => { if (e.target.value) { replace(fresh(e.target.value)); say(""); e.target.value = ""; } });
$("undo").addEventListener("click", () => { flush(); const j = past.pop(); if (!j) return; S = JSON.parse(j); last = j; fill(); $("undo").disabled = !past.length; store(); });
$("open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.comps) || !j.comps.length) throw 0; const s = { ...BLANK }; for (const k in BLANK) if (k in j && (BLANK[k] === null || Array.isArray(BLANK[k]) === Array.isArray(j[k])) && (typeof BLANK[k] !== "object" || (j[k] && typeof j[k] === "object"))) s[k] = j[k]; replace(JSON.parse(JSON.stringify(s))); say(`Opened ${f.name}.`); }
  catch { say("That file is not a saved case from this page. Choose a .json file made with Save case."); }
});

/* ---------- saving files: the artifact's download service, or a normal browser download elsewhere ---------- */
let dl; const service = window.claude?.use ? window.claude.use("downloads").then(d => dl = d, () => dl = null) : null;
async function save(filename, blob) {
  if (service) {
    if (dl === undefined) { say("Preparing the download."); await Promise.race([service, new Promise(r => setTimeout(r, 8000))]); }
    if (!dl) return say("This view cannot save files. Open the page on claude.ai in a browser and try again.");
    try { await dl.save({ filename, data: blob }); say(`Saved ${filename}.`); }
    catch (e) { say(e?.code === "declined" ? "Download cancelled." : e?.code === "rate_limited" ? "Another download is still open. Finish it, then try again." : "The file could not be saved here. Open the page in a browser and try again."); }
    return;
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); say(`Saved ${filename}.`);
}
const fname = x => `${(S.tag || "vessel").replace(/[^\w.-]+/g, "-")}_${x}`;
for (const b of ["pdf", "pdf2"]) $(b).addEventListener("click", async () => {
  if (R.error) return;
  let blob; try { blob = makePdf(S, R).output("blob"); } catch (e) { console.error(e); return say("The PDF could not be built. Reload the page and try again; your inputs are kept."); }
  await save(fname(`datasheet_rev-${(S.rev || "0").replace(/[^\w.-]+/g, "-")}.pdf`), blob);
  if (hasUnprintable(S)) say($("msg").textContent + " Some characters outside the Latin alphabet print as ?.");
});
$("savecase").addEventListener("click", () => save(fname("case.json"), new Blob([JSON.stringify(S, null, 1)], { type: "application/json" })));

/* ---------- boot: hot-reload state, then this browser's last case, then the sample ---------- */
const start = d => { S = d?.S ? { ...BLANK, ...d.S } : load() || fresh("solvent"); fill(); };
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ S }));
start(hot?.data);
hot?.ready?.(d => { if (d?.S) start(d); });
window.vesselApp = { get S() { return S; }, get R() { return R; } };
}
