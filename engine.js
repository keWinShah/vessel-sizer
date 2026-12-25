/* Vessel sizing engine. Pure functions: state in, results out. SI inside (m, kg, s, kPa abs) unless named. */
if (typeof require !== "undefined" && typeof FLUIDS === "undefined") Object.assign(globalThis, require("./fluids.js"));

const G = 9.81, ATM = 101.325;

/* ---------- reference tables ---------- */
const HEADS = {
  ellip: "2:1 ellipsoidal",
  toris: "Torispherical, 6 % knuckle",
  klop: "Torispherical, 10 % knuckle",
  hemi: "Hemispherical",
  cone: "Conical",
  flat: "Flat"
};
/* Typical starting points for useful hold-up; the page lets the engineer change every one. */
const SERVICES = {
  buffer: { name: "Process buffer tank", t: 2, u: "h", hi: 80, lo: 10 },
  feed: { name: "Unit feed / surge drum", t: 15, u: "min", hi: 80, lo: 15 },
  reflux: { name: "Reflux drum", t: 5, u: "min", hi: 75, lo: 25 },
  flash: { name: "Vapour-liquid (flash / knock-out) drum", t: 5, u: "min", hi: 50, lo: 15 },
  cond: { name: "Condensate or product receiver", t: 10, u: "min", hi: 80, lo: 15 },
  day: { name: "Day tank", t: 24, u: "h", hi: 85, lo: 5 },
  batch: { name: "Batch hold tank", t: 8, u: "h", hi: 80, lo: 5 }
};
/* s = room-temperature allowable stress, MPa (ASME II-D order of magnitude; user confirms). fl = flange group. */
const MATERIALS = {
  cs: { name: "SA-516 Gr 70", s: 138, rho: 7850, ca: 3, tmin: 6, fl: "cs" },
  ss304: { name: "SS 304", s: 138, rho: 8000, ca: 0, tmin: 4, fl: "ss" },
  ss304l: { name: "SS 304L", s: 115, rho: 8000, ca: 0, tmin: 4, fl: "ss" },
  ss316: { name: "SS 316", s: 138, rho: 8000, ca: 0, tmin: 4, fl: "ss" },
  ss316l: { name: "SS 316L", s: 115, rho: 8000, ca: 0, tmin: 4, fl: "ss" },
  duplex: { name: "Duplex 2205", s: 177, rho: 7800, ca: 0, tmin: 4, fl: "cs" },
  c276: { name: "Alloy C-276", s: 188, rho: 8890, ca: 0, tmin: 4, fl: "cs" },
  gl: { name: "Carbon steel, glass lined", s: 138, rho: 7850, ca: 1, tmin: 8, fl: "cs" },
  rl: { name: "Carbon steel, rubber lined", s: 138, rho: 7850, ca: 1, tmin: 6, fl: "cs" }
};
const INSUL = {
  rock: { name: "Mineral / rock wool", k: 0.045 },
  calsil: { name: "Calcium silicate", k: 0.062 },
  puf: { name: "Polyurethane foam (PUF)", k: 0.025 },
  cellglass: { name: "Cellular glass", k: 0.045 },
  nbr: { name: "Nitrile rubber", k: 0.036 }
};
/* DN: bore of Sch 40 / STD pipe, mm */
const PIPE = [[15, 15.76], [20, 20.96], [25, 26.64], [40, 40.94], [50, 52.48], [80, 77.92], [100, 102.26], [150, 154.08],
  [200, 202.74], [250, 254.46], [300, 304.84], [350, 336.54], [400, 387.34], [450, 437.94], [500, 488.94], [600, 590.94], [750, 742.94], [900, 894.94]];
const bore = dn => PIPE.find(p => p[0] === dn)[1] / 1000;
const PLATES = [3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40, 45, 50, 56, 63, 70, 80, 90, 100];
/* ASME B16.5 ratings, bar g. cs = group 1.1, ss = group 2.3 (L grades, conservative for 304/316) */
const FLANGE = {
  t: [38, 100, 150, 200, 250, 300],
  cs: { 150: [19.6, 17.7, 15.8, 13.8, 12.1, 10.2], 300: [51.1, 46.6, 45.1, 43.8, 41.9, 39.8], 600: [102.1, 93.2, 90.2, 87.6, 83.9, 79.6] },
  ss: { 150: [15.9, 13.3, 12.0, 11.2, 10.5, 10.0], 300: [41.4, 34.8, 31.4, 29.2, 27.5, 26.1], 600: [82.7, 69.6, 62.8, 58.3, 54.9, 52.1] }
};
const INLET_DEVICE = { none: { name: "None (open nozzle)", rv2: 1400 }, half: { name: "Half-open pipe / deflector", rv2: 2100 }, vane: { name: "Vane-type distributor", rv2: 8000 } };

/* ---------- helpers ---------- */
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const ceilTo = (x, step) => Math.ceil(x / step - 1e-6) * step;
const interp = (x, xs, ys) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return null;
};
const toBar = (p, unit) => unit === "kgcm2" ? p * 0.980665 : unit === "psi" ? p * 0.0689476 : p;
const fromBar = (p, unit) => unit === "kgcm2" ? p / 0.980665 : unit === "psi" ? p / 0.0689476 : p;

/* ---------- fluid properties ---------- */
function fluidProps(f, tc) {
  const c = Math.min(Math.max(tc, f.lo), f.hi), T = c + 273.15;
  if (f.r) return {
    rho: f.r[0] + c * (f.r[1] + c * (f.r[2] + c * f.r[3])),
    mu: Math.exp(f.m[0] + f.m[1] / T + f.m[2] * T + f.m[3] * T * T),
    pv: Math.exp(f.p[0] - f.p[1] / (T + f.p[2]))
  };
  const line = (pts) => {
    const [[a, x], [b, y]] = pts, ia = 1 / (a + 273.15), ib = 1 / (b + 273.15);
    return Math.exp(Math.log(x) + (Math.log(y) - Math.log(x)) * (1 / T - ia) / (ib - ia));
  };
  return { rho: f.r20 + f.dr * (c - 20), mu: line(f.mu), pv: line(f.pv) };
}
function mixture(S, tc) {
  const all = [...FLUIDS, ...SOLUTIONS];
  const rows = (S.comps || []).map(c => ({ f: all.find(f => f.id === c.id), w: Math.max(0, num(c.w)) })).filter(r => r.f && r.w > 0);
  const sum = rows.reduce((a, r) => a + r.w, 0);
  if (!rows.length) return null;
  let v = 0, n = 0;
  rows.forEach(r => { r.w /= sum; r.p = fluidProps(r.f, tc); v += r.w / r.p.rho; r.n = r.w / r.f.mw; n += r.n; });
  let lnmu = 0, pv = 0, mwv = 0;
  rows.forEach(r => { r.x = r.n / n; lnmu += r.x * Math.log(r.p.mu); pv += r.x * r.p.pv; mwv += r.x * r.p.pv * r.f.mw; });
  const fps = rows.map(r => r.f.fp).filter(x => x != null);
  return {
    rows, sum, rho: 1 / v, mu: Math.exp(lnmu), pv, mwv: mwv / pv, mw: 1 / n,
    name: rows.length === 1 ? rows[0].f.name : rows.map(r => `${r.f.name} ${(r.w * 100).toFixed(r.w * 100 % 1 ? 1 : 0)} %`).join(" + "),
    fp: fps.length ? Math.min(...fps) : null, tox: rows.some(r => r.f.tox), corr: rows.some(r => r.f.corr),
    out: rows.filter(r => tc < r.f.lo || tc > r.f.hi).map(r => r.f), blend: rows.length > 1 && rows.some(r => r.f.corr)
  };
}

/* ---------- head geometry: y runs from the outermost point (0) to the tangent line (depth) ---------- */
function head(type, D, apex = 90) {
  const R = D / 2;
  if (type === "flat") return { depth: 0, rad: () => R };
  if (type === "cone") { const tn = Math.tan(num(apex, 90) * Math.PI / 360); return { depth: R / tn, rad: y => Math.min(R, y * tn) }; }
  if (type === "ellip" || type === "hemi") {
    const h = type === "ellip" ? D / 4 : R;
    return { depth: h, rad: y => R * Math.sqrt(Math.max(0, 1 - ((h - y) / h) ** 2)) };
  }
  const Rc = D, r = (type === "klop" ? 0.10 : 0.06) * D, c = R - r;
  const h = Rc - Math.sqrt((Rc - r) ** 2 - c * c), yt = Rc - Rc * Math.sqrt(1 - (c / (Rc - r)) ** 2);
  return { depth: h, rad: y => y <= yt ? Math.sqrt(Math.max(0, Rc * Rc - (Rc - y) ** 2)) : c + Math.sqrt(Math.max(0, r * r - (h - y) ** 2)) };
}
/* points along the profile, cosine spaced so the steep crown is resolved */
function profile(h, n = 120) {
  if (!h.depth) return [[0, 0], [h.rad(0), 0]];
  return Array.from({ length: n + 1 }, (_, i) => { const y = h.depth * (1 - Math.cos(Math.PI / 2 * i / n)); return [h.rad(y), y]; });
}
function headVolume(h, upTo = h.depth, n = 240) {
  const top = Math.min(Math.max(upTo, 0), h.depth); if (!top) return 0;
  let v = 0; const d = top / n;
  for (let i = 0; i < n; i++) v += Math.PI * h.rad((i + 0.5) * d) ** 2 * d;
  return v;
}
function headArea(h) {
  const p = profile(h); let a = 0;
  for (let i = 1; i < p.length; i++) a += Math.PI * (p[i][0] + p[i - 1][0]) * Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return a;
}
const segment = (r, h) => {
  if (h <= 0 || r <= 0) return 0; if (h >= 2 * r) return Math.PI * r * r;
  return r * r * Math.acos(1 - h / r) - (r - h) * Math.sqrt(2 * r * h - h * h);
};

/* One vessel: total volume, volume at a height above the lowest inside point, and the inverse. */
function vessel(orient, D, L, tA, tB, apex) {
  const a = head(tA, D, apex), b = head(tB, D, apex), Ax = Math.PI * D * D / 4;
  const va = headVolume(a), vb = headVolume(b), total = Ax * L + va + vb;
  let H, vol;
  if (orient === "v") { /* A = top, B = bottom */
    H = b.depth + L + a.depth;
    vol = z => z <= b.depth ? headVolume(b, z, 80) : z <= b.depth + L ? vb + Ax * (z - b.depth) : vb + Ax * L + va - headVolume(a, H - z, 80);
  } else {
    H = D;
    const part = (h, z) => { let v = 0; const n = 80, d = h.depth / n; for (let i = 0; i < n && d; i++) { const r = h.rad((i + 0.5) * d); v += segment(r, z - (D / 2 - r)) * d; } return v; };
    vol = z => segment(D / 2, z) * L + part(a, z) + part(b, z);
  }
  const level = v => { let lo = 0, hi = H; for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; vol(m) < v ? lo = m : hi = m; } return (lo + hi) / 2; };
  return { orient, D, L, a, b, va, vb, Ax, total, H, vol, level, area: Math.PI * D * L + headArea(a) + headArea(b), overall: L + a.depth + b.depth };
}

/* ---------- mechanical, preliminary ---------- */
function shellThk(P, D, S, E, ca) { const R = D / 2 + ca / 1000; return P * R * 1000 / (S * E - 0.6 * P) + ca; }
function headThk(type, P, D, S, E, ca, apex) {
  const d = D + 2 * ca / 1000, mm = 1000;
  if (type === "ellip") return P * d * mm / (2 * S * E - 0.2 * P) + ca;
  if (type === "hemi") return P * d / 2 * mm / (2 * S * E - 0.2 * P) + ca;
  if (type === "toris" || type === "klop") { const M = (3 + Math.sqrt(1 / (type === "klop" ? 0.10 : 0.06))) / 4; return P * d * mm * M / (2 * S * E - 0.2 * P) + ca; }
  if (type === "cone") return P * d * mm / (2 * Math.cos(num(apex, 90) * Math.PI / 360) * (S * E - 0.6 * P)) + ca;
  return d * mm * Math.sqrt(0.3 * P / (S * E)) + ca;
}
const plate = t => PLATES.find(p => p >= t - 1e-6) ?? Math.ceil(t / 10) * 10;
function flangeClass(group, pBar, tC) {
  for (const c of [150, 300, 600]) { const r = interp(tC, FLANGE.t, FLANGE[group][c]); if (r != null && r >= pBar) return c; }
  return null;
}
const pickPipe = need => PIPE.find(p => p[1] / 1000 >= need - 1e-9) ?? PIPE[PIPE.length - 1];

/* Souders-Brown K, m/s. GPSA: 0.35 ft/s with mesh to 100 psig, less 0.01 ft/s per further 100 psi. */
function kValue(S, pBarg) {
  const base = S.demister === "mesh" ? 0.107 : 0.055;
  return Math.max(0.03, base - 0.003 * Math.max(0, pBarg - 7) / 7 * (base / 0.107)) * (S.orient === "h" ? 1.25 : 1);
}

/* ========== main ========== */
function compute(S) {
  const R = { checks: [], S }, add = (lvl, title, text) => R.checks.push({ lvl, title, text });
  const pu = S.pUnit, pop = toBar(num(S.pop), pu), pdes = toBar(num(S.pdes), pu), top = num(S.top, 25), tdes = num(S.tdes, 60);
  const V = S.orient !== "h";
  R.vertical = V; R.pop = pop; R.pdes = pdes;

  /* fluid */
  const mix = mixture(S, top); R.mix = mix;
  R.rho = num(S.rhoX) || mix?.rho || 1000;
  R.mu = num(S.muX) || mix?.mu || 1;
  R.pv = S.pvX !== "" && S.pvX != null ? num(S.pvX) : mix?.pv ?? 0;
  R.pabs = pop * 100 + ATM;
  R.fluidName = S.fluidName?.trim() || mix?.name || "User-defined fluid";
  R.flammable = !!(mix && mix.fp != null && mix.fp < 60);

  /* flows, m3/h of liquid */
  const m = 1 + num(S.margin) / 100, toVol = q => S.qUnit === "kgh" ? q / R.rho : q;
  R.qin = toVol(num(S.qin)); R.qout = toVol(num(S.qout));
  R.qinD = R.qin * m; R.qoutD = R.qout * m;
  R.qhold = S.holdFlow === "in" ? R.qinD : S.holdFlow === "out" ? R.qoutD : Math.max(R.qinD, R.qoutD);

  /* vapour */
  R.wv = num(S.wv); R.mwv = num(S.mwv) || mix?.mwv || 29;
  R.rhov = R.pabs * R.mwv / (8.314 * (top + 273.15) * Math.max(0.05, num(S.z, 1) || 1));
  R.qv = R.wv * m / R.rhov / 3600;

  /* volume */
  const fH = Math.min(100, Math.max(1, num(S.hi, 80))) / 100, fL = Math.min(fH - 0.01, Math.max(0, num(S.lo, 10) / 100));
  R.fH = fH; R.fL = fL;
  R.tHold = num(S.t) * (S.tUnit === "min" ? 1 / 60 : 1);
  if (S.basis === "gross") { R.vReq = num(S.vol); R.vWork = R.vReq * (fH - fL); }
  else { R.vWork = S.basis === "batch" ? num(S.vol) : R.qhold * R.tHold; R.vReq = R.vWork / (fH - fL); }
  if (!(R.vReq > 0)) { R.error = S.basis === "time" ? "Enter a flowrate and a hold-up time to size the vessel." : "Enter a volume to size the vessel."; return R; }

  /* diameter and length */
  const hA = S.headA, hB = V ? S.headB : S.headA, step = num(S.step, 50) / 1000 || 0.05, ld = Math.max(0.3, num(S.ld, 3));
  const kh = headVolume(head(hA, 1, S.apex)) + headVolume(head(hB, 1, S.apex));
  R.dVol = Math.cbrt(R.vReq / (Math.PI / 4 * ld + kh));
  R.k = kValue(S, pop); R.vmax = R.rho > R.rhov ? R.k * Math.sqrt((R.rho - R.rhov) / R.rhov) : 0.05;
  let D = Math.max(0.3, ceilTo(R.dVol, step)), L;
  R.govern = "Hold-up volume";
  const Dfix = num(S.dFix) / 1000, Lfix = num(S.lFix) / 1000;
  const make = (d, l) => vessel(V ? "v" : "h", d, l, hA, hB, S.apex);
  const vapArea = v => V ? v.Ax : v.Ax - segment(v.D / 2, v.level(fH * v.total));
  if (Dfix > 0) {
    D = Dfix; R.govern = "Diameter set by user";
    L = Lfix > 0 ? Lfix : Math.max(step, ceilTo((R.vReq - kh * D ** 3) / (Math.PI * D * D / 4), step));
  } else if (Lfix > 0) {
    let lo = 0.01, hi = 60; for (let i = 0; i < 60; i++) { const d = (lo + hi) / 2; Math.PI / 4 * d * d * Lfix + kh * d ** 3 < R.vReq ? lo = d : hi = d; }
    D = Math.max(0.3, ceilTo(hi, step)); L = Lfix; R.govern = "Length set by user";
  } else {
    if (R.wv > 0) {
      const d0 = D;
      if (V) D = Math.max(D, ceilTo(Math.sqrt(4 * R.qv / R.vmax / Math.PI), step));
      else for (let i = 0; i < 400 && R.qv / vapArea(make(D, ld * D)) > R.vmax; i++) D += step;
      if (D > d0 + 1e-9) R.govern = "Vapour velocity";
    }
    L = ceilTo(ld * D, step);
  }
  const v = make(D, L); R.v = v; R.D = D; R.L = L; R.ld = L / D;
  R.lvl = { hi: v.level(fH * v.total), n: v.level((fH + fL) / 2 * v.total), lo: v.level(fL * v.total) };
  R.workAct = v.total * (fH - fL);
  R.tAct = R.qhold > 0 ? R.workAct / R.qhold : null;           /* h, LLL to HLL */
  R.tDrain = R.qoutD > 0 ? v.total * (fH + fL) / 2 / R.qoutD : null; /* h, NLL to empty */
  R.net = R.qin - R.qout;
  R.tNet = Math.abs(R.net) > 1e-6 ? v.total * (fH - fL) / 2 / Math.abs(R.net) : null; /* h, NLL to HLL or LLL */
  if (R.wv > 0) { R.aVap = vapArea(v); R.vVap = R.qv / R.aVap; }

  /* thickness */
  const mat = MATERIALS[S.mat] || MATERIALS.cs; R.mat = mat;
  const s = num(S.stress) || mat.s, E = num(S.je, 0.85) || 0.85, ca = num(S.ca);
  R.stress = s; R.E = E; R.ca = ca;
  R.head = R.rho * G * v.H / 1e5;                            /* bar, vessel full */
  const P = Math.max(0, pdes) / 10, Pb = P + R.head / 10;    /* MPa */
  const tmin = mat.tmin;
  R.tShell = shellThk(Pb, D, s, E, ca);
  R.tHeadA = headThk(hA, V ? P : Pb, D, s, E, ca, S.apex);
  R.tHeadB = headThk(hB, Pb, D, s, E, ca, S.apex);
  R.nShell = plate(Math.max(R.tShell, tmin));
  const formed = t => plate(Math.max(t / 0.85, tmin));
  R.nHeadA = hA === "flat" ? plate(Math.max(R.tHeadA, tmin)) : formed(R.tHeadA);
  R.nHeadB = hB === "flat" ? plate(Math.max(R.tHeadB, tmin)) : formed(R.tHeadB);
  /* flat-bottom, near-atmospheric tank: floor rests on a foundation, so it is not an unsupported flat plate */
  R.slab = V && hB === "flat" && pdes <= 0.2 && (!S.support || S.support === "auto" || S.support === "Foundation");
  if (R.slab) { R.tHeadB = 0; R.nHeadB = plate(6 + ca); }
  R.pTest = 1.3 * Math.max(0, pdes);
  const steel = (Math.PI * D * L * R.nShell + headArea(v.a) * R.nHeadA + headArea(v.b) * R.nHeadB) / 1000 * mat.rho;
  R.wEmpty = steel * 1.2; R.wOper = R.wEmpty + fH * v.total * R.rho; R.wTest = R.wEmpty + v.total * 1000;
  R.flange = flangeClass(mat.fl, Math.max(0, pdes), tdes);
  R.support = S.support && S.support !== "auto" ? S.support : R.slab ? "Foundation" : !V ? "Two saddles" : D <= 1.8 && L <= 5 ? "Legs" : "Skirt";

  /* nozzles */
  R.nozzles = nozzles(S, R, V);
  const N = id => R.nozzles.find(n => n.id === id);

  /* vortex: cover is measured above the outlet; a side outlet sits above the floor */
  const no = N("N2");
  R.outElev = R.slab && no ? bore(no.dn) / 2 + 0.15 : 0;
  if (no && no.q > 0) {
    const d = bore(no.dn), vel = no.vel, Fr = vel / Math.sqrt(G * d);
    const need = d * (1 + 2.3 * Fr), have = Math.max(0, R.lvl.lo - R.outElev), pump = S.outTo === "pump", boiling = R.pv > 0.9 * R.pabs;
    const why = [];
    let verdict = "Not required";
    if (have < need) { verdict = "Required"; why.push(`Liquid cover at low level is ${(have * 1000).toFixed(0)} mm; ${(need * 1000).toFixed(0)} mm is needed to stop an air-core vortex.`); }
    else {
      why.push(`Liquid cover at low level is ${(have * 1000).toFixed(0)} mm against ${(need * 1000).toFixed(0)} mm needed.`);
      if (pump) { verdict = "Recommended"; why.push("Outlet feeds a pump, so vapour carry-under would cause cavitation if the level is drawn below normal."); }
      if (boiling) { verdict = "Recommended"; why.push("Liquid is at or near its boiling point."); }
      if (have < 1.5 * need && verdict === "Not required") { verdict = "Recommended"; why.push("Margin is below 1.5 times the critical cover."); }
    }
    R.vortex = { d, vel, Fr, need, have, verdict, why, selfVent: Fr < 0.31, w: ceilTo(2 * d, 0.01), h: Math.max(0.15, ceilTo(d / 2, 0.01)), raise: Math.max(0, need - have) };
    R.vb = S.vb === "yes" || (S.vb !== "no" && verdict !== "Not required");
  }

  /* insulation */
  R.ins = insulation(S, R, top);

  checks(S, R, add, { V, top, tdes, pop, pdes, N });
  return R;
}

function nozzles(S, R, V) {
  const out = [], opt = S.noz || {}, over = S.dn || {};
  const cap = R.v.D >= 0.5 ? 900 : 300;
  const push = (id, service, place, auto, extra = {}) => { const o = num(over[id]); const dn = o && PIPE.some(p => p[0] === o) ? o : Math.min(auto, cap); out.push({ id, service, place, auto, dn, set: !!o, ...extra }); };
  /* flow nozzle: bore must satisfy both velocity and momentum */
  const flow = (id, service, place, q, rho, vlim, rv2, min = 25) => {
    const vl = Math.min(vlim, rv2 ? Math.sqrt(rv2 / rho) : Infinity), need = Math.sqrt(4 * q / Math.PI / vl);
    push(id, service, place, Math.max(min, pickPipe(need)[0]), { q, rho, vlim, rv2, need });
    const n = out[out.length - 1]; n.vel = q / (Math.PI / 4 * bore(n.dn) ** 2); n.mom = rho * n.vel ** 2;
    n.ok = n.vel <= vlim * 1.005 && (!rv2 || n.mom <= rv2 * 1.01);
  };
  const ql = R.qinD / 3600, qlo = R.qoutD / 3600, rv2in = (INLET_DEVICE[S.inDev] || INLET_DEVICE.none).rv2;
  if (R.wv > 0) {
    const q = ql + R.qv, rm = (ql * R.rho + R.qv * R.rhov) / q;
    flow("N1", ql > 0 ? "Two-phase inlet" : "Vapour inlet", "inlet", q, rm, ql > 0 ? num(S.vTwo, 15) : num(S.vVap, 20), rv2in);
  } else if (ql > 0) flow("N1", "Liquid inlet", "inlet", ql, R.rho, num(S.vIn, 2), rv2in);
  if (qlo > 0) flow("N2", S.outTo === "pump" ? "Liquid outlet to pump" : "Liquid outlet", R.slab ? "outside" : "outlet", qlo, R.rho, num(S.vOut, 1), 0);
  if (R.wv > 0) flow("N3", "Vapour outlet", "top", R.qv, R.rhov, num(S.vVap, 20), 3750, 50);
  else {
    const n1 = out.find(n => n.id === "N1"), n2 = out.find(n => n.id === "N2");
    push("N3", R.pdes > 0.1 ? "Vent" : "Vent / breather", "top", Math.max(25, Math.min(n1?.auto || 0, 200), Math.min(n2?.auto || 0, 200)), { rule: "Matches largest liquid nozzle" });
  }
  const vt = R.v.total;
  push("N4", "Relief valve", "top2", 50, { rule: "Hold: size from relief calculation" });
  push("N5", "Drain", R.slab ? "drainside" : "drain", vt < 1.5 ? 25 : vt < 6 ? 40 : vt < 17 ? 50 : 80, { rule: "By vessel volume" });
  if (opt.level !== false) push("N6", "Level instruments (pair)", "level", 50, { rule: "Standard", qty: 2 });
  if (opt.pt !== false) push("N7", "Pressure instrument", "top3", 50, { rule: "Standard" });
  if (opt.tt !== false) push("N8", "Temperature instrument", "side", 40, { rule: "Standard" });
  if (opt.n2) push("N9", "Nitrogen / blanketing", "top4", 25, { rule: "Standard" });
  if (opt.over) push("N10", "Overflow", "over", Math.min(600, (PIPE[PIPE.findIndex(p => p[0] === (out.find(n => n.id === "N1")?.auto || 25)) + 1] || PIPE[17])[0]), { rule: "One size above inlet" });
  if (opt.cip) push("N11", "Spray ball / CIP", "top5", 50, { rule: "Standard" });
  if (opt.rec) push("N12", "Pump recirculation return", "rec", 40, { rule: "Confirm with pump minimum flow" });
  if (opt.mh !== false) R.v.D >= 0.9 ? push("M1", "Manhole", "man", R.v.D >= 1.5 ? 600 : 500, { rule: "By vessel diameter" }) : push("H1", "Handhole", "man", R.v.D >= 0.45 ? 200 : 100, { rule: "By vessel diameter" });
  return out;
}

function insulation(S, R, top) {
  const amb = num(S.amb, 35), h = 10, mat = INSUL[S.insMat] || INSUL.rock, kind = S.insType;
  const g = 17.62, b = 243.12, x = Math.log(Math.min(100, Math.max(1, num(S.rh, 80))) / 100) + g * amb / (b + amb), dew = b * x / (g - x);
  const r = { kind, mat, amb, dew };
  if (kind === "none" || !kind) return r;
  const target = top > amb ? (kind === "pp" ? 60 : 50) : dew + 1;
  /* flat wall: k (Top - Ts) / t = h (Ts - Tamb) */
  const need = top > amb ? (top > target && target > amb ? mat.k * (top - target) / (h * (target - amb)) : 0) : (top < target && target < amb ? mat.k * (target - top) / (h * (amb - target)) : 0);
  r.target = target; r.sug = Math.max(25, ceilTo(need * 1000, 25));
  r.t = num(S.insT) || r.sug;
  const U = 1 / (r.t / 1000 / mat.k + 1 / h);
  r.q = U * (top - amb); r.ts = amb + r.q / h; r.Q = r.q * R.v.area / 1000; r.Q0 = h * (top - amb) * R.v.area / 1000;
  r.area = Math.PI * (R.D + 2 * R.nShell / 1000 + 2 * r.t / 1000) * R.L + headArea(R.v.a) * 1.08 + headArea(R.v.b) * 1.08;
  return r;
}

function checks(S, R, add, { V, top, tdes, pop, pdes, N }) {
  const mm = x => Math.round(x * 1000).toLocaleString("en-US"), pu = S.pUnit, ul = pu === "kgcm2" ? "kg/cm²g" : pu === "psi" ? "psig" : "barg";
  const pf = b => `${(+fromBar(b, pu).toFixed(2))} ${ul}`;
  /* volume */
  const short = R.v.total < R.vReq * 0.999;
  add(short ? "bad" : "ok", "Volume", short ? `${R.v.total.toFixed(2)} m³ provided, ${R.vReq.toFixed(2)} m³ needed. Increase the diameter or length.` : `${R.v.total.toFixed(2)} m³ provided for ${R.vReq.toFixed(2)} m³ needed.`);
  /* balance */
  if (R.qin > 0 && R.qout > 0 && R.tNet != null) {
    const mins = R.tNet * 60, t = mins < 120 ? `${mins.toFixed(0)} min` : `${R.tNet.toFixed(1)} h`;
    add("warn", "Flow balance", R.net > 0 ? `Inflow exceeds outflow by ${R.net.toFixed(2)} m³/h. Normal level reaches high level in ${t}.` : `Outflow exceeds inflow by ${(-R.net).toFixed(2)} m³/h. Normal level reaches low level in ${t}.`);
  } else if (R.qin > 0 && R.qout > 0) add("ok", "Flow balance", "Inlet and outlet flowrates are equal, so the level holds steady.");
  /* L/D */
  const g = pdes <= 17 ? [1.5, 4] : pdes <= 35 ? [3, 5] : [4, 6];
  R.ldGuide = g;
  if (pdes > 1 || !V) add(R.ld < g[0] - 0.1 || R.ld > g[1] + 0.1 ? "warn" : "ok", "L/D ratio", `Actual L/D is ${R.ld.toFixed(2)}. The usual range at this design pressure is ${g[0]} to ${g[1]}.`);
  else add(R.ld > 4 ? "warn" : "ok", "L/D ratio", `Actual L/D is ${R.ld.toFixed(2)}. Low-pressure vertical tanks are usually 1 to 3.`);
  /* phase */
  if (R.pv > R.pabs * 1.02) add(R.wv > 0 ? "warn" : "bad", "Boiling", `Vapour pressure at ${top} °C is ${R.pv.toFixed(1)} kPa abs, above the operating ${R.pabs.toFixed(1)} kPa abs. The liquid flashes: raise the pressure, cool it, or enter a vapour flow.`);
  else if (R.pv > 0.9 * R.pabs) add("warn", "Boiling", "The liquid is at or near its bubble point. Check pump NPSH before fixing the vessel elevation.");
  else add("ok", "Boiling", `Vapour pressure ${R.pv < 0.1 ? "is below 0.1" : R.pv.toFixed(1)} kPa abs against ${R.pabs.toFixed(1)} kPa abs operating.`);
  if (pop <= -1.0133) add("bad", "Operating pressure", "Operating pressure is below absolute zero pressure. Check the value.");
  /* design conditions */
  if (pdes < pop) add("bad", "Design pressure", `Design pressure ${pf(pdes)} is below operating ${pf(pop)}.`);
  else if (pop > 0 && pdes < Math.max(pop * 1.1, pop + 1) - 1e-6) add("warn", "Design pressure", `Margin over operating is only ${(+fromBar(pdes - pop, pu).toFixed(2))} ${ul.replace(/g$/, "")}. Usual practice is the greater of 10 % or about 1 to 2 bar.`);
  else add("ok", "Design pressure", `${pf(pdes)} against ${pf(pop)} operating.`);
  if (tdes < top) add("bad", "Design temperature", `Design temperature ${tdes} °C is below operating ${top} °C.`);
  else if (tdes < top + 15) add("warn", "Design temperature", `Only ${(tdes - top).toFixed(0)} °C above operating. A margin of 15 to 30 °C is usual.`);
  else add("ok", "Design temperature", `${tdes} °C against ${top} °C operating.`);
  if (S.fv || pop < 0) add("warn", "Vacuum", `${pop < 0 && !S.fv ? "Operating pressure is below atmospheric, so tick full vacuum design. " : ""}Thickness here covers internal pressure only. External pressure needs a UG-28 check, which may need stiffening rings.`);
  if (tdes > 150) add("warn", "Allowable stress", `Confirm ${R.stress} MPa from ASME II Part D at ${tdes} °C. The default is a room-temperature value.`);
  if (R.flange == null) add("bad", "Flange rating", "Outside the Class 150 to 600 table held here (300 °C maximum). Select the rating by hand.");
  if ([S.headA, V ? S.headB : S.headA].includes("flat") && pdes > 0.5) add("warn", "Flat head", "Flat ends get very thick under pressure. A dished head will be lighter.");
  if (R.slab) add("warn", "Flat bottom", "Floor is taken as resting on a foundation, with a side outlet. Check wind and seismic anchorage, and consider API 650 as the design code.");
  if (S.headB === "cone" && V && num(S.apex, 90) > 60 && pdes > 0) add("warn", "Conical head", "An included angle above 60° needs a knuckle or a special analysis under ASME VIII Div 1.");
  /* nozzles */
  const bad = R.nozzles.filter(n => n.ok === false);
  add(bad.length ? "bad" : "ok", "Nozzle velocity", bad.length ? `${bad.map(n => n.id).join(", ")} ${bad.length > 1 ? "exceed" : "exceeds"} the velocity or momentum limit. Choose a larger size.` : "All flow nozzles are inside their velocity and momentum limits.");
  const big = R.nozzles.find(n => ["N1", "N2", "N3"].includes(n.id) && n.dn / 1000 > R.D / 2);
  if (big) add("warn", "Nozzle size", `${big.id} (DN ${big.dn}) is larger than half the vessel diameter.`);
  if (R.vortex) {
    const b = R.vortex;
    add(b.verdict === "Required" && !R.vb ? "bad" : b.verdict === "Not required" || R.vb ? "ok" : "warn", "Vortex breaker", b.verdict === "Not required" ? "Not required at low level." : `${b.verdict}. ${R.vb ? "Included on the datasheet." : "Currently left out."}`);
    if (!b.selfVent && S.outTo !== "pump") add("warn", "Gravity outlet", `Froude number ${b.Fr.toFixed(2)} is above 0.31, so the outlet line will not self-vent and may gulp or surge.`);
  }
  /* vapour */
  if (R.wv > 0) {
    add(R.vVap > R.vmax * 1.001 ? "bad" : "ok", "Vapour-liquid separation", `Vapour velocity ${R.vVap.toFixed(2)} m/s against ${R.vmax.toFixed(2)} m/s allowed.`);
    const space = V ? R.v.b.depth + R.L - R.lvl.hi : R.D - R.lvl.hi, need = V ? 0.9 : Math.max(0.3, 0.2 * R.D);
    if (space < need) add("warn", "Vapour space", `${mm(Math.max(0, space))} mm above high level; at least ${mm(need)} mm is usual. Lower the maximum fill or raise L/D.`);
  }
  if (R.fH > 0.9) add("warn", "Maximum fill", "Above 90 % leaves little room for thermal expansion and level alarms.");
  /* safety & insulation */
  if (R.flammable) add("warn", "Flammable liquid", `Flash point about ${R.mix.fp} °C. Consider inerting, earthing, a dip pipe or bottom inlet, and a flame arrester on any open vent.`);
  if (R.mix?.out.length) add("warn", "Property range", `${R.mix.out.map(f => `${f.name} (${f.lo} to ${f.hi} °C)`).join(", ")} is outside its fitted range, so the nearest limit is used. Enter your own values.`);
  if (R.mix?.blend) add("warn", "Mixture", "Acids, alkalis and other solutions do not blend ideally. Enter measured density, viscosity and vapour pressure.");
  if (R.mix && Math.abs(R.mix.sum - 100) > 0.5) add("warn", "Composition", `Mass percentages add up to ${+R.mix.sum.toFixed(1)} %, so they were scaled to 100 %.`);
  if (!R.ins.t && top >= 60) add("warn", "Insulation", `Surface near ${top} °C. Add at least personnel protection.`);
  else if (!R.ins.t && top < R.ins.dew) add("warn", "Insulation", `Surface is below the ${R.ins.dew.toFixed(0)} °C dew point and will sweat. Add cold insulation.`);
  else if (R.ins.t && R.ins.t < R.ins.sug) add("warn", "Insulation", `${R.ins.t} mm gives a surface of ${R.ins.ts.toFixed(0)} °C; ${R.ins.sug} mm is needed for ${R.ins.target.toFixed(0)} °C.`);
  const order = { bad: 0, warn: 1, ok: 2 }; R.checks.sort((a, b) => order[a.lvl] - order[b.lvl]);
}

/* ---------- tick-box notes. auto(S,R) decides the starting tick; the user's own tick always wins ---------- */
const NOTES = [
  { g: "General", id: "prelim", auto: () => true, t: () => "Dimensions, thicknesses and weights are preliminary, for basic engineering. Vendor to confirm by detailed mechanical design." },
  { g: "General", id: "id", auto: () => true, t: () => "Diameter is inside diameter. Tangent-to-tangent length includes head straight flanges." },
  { g: "General", id: "code", auto: () => true, t: S => `Design, fabrication, inspection and testing to ${S.code || "the specified code"}.` },
  { g: "General", id: "hold", auto: () => false, t: () => "Items marked HOLD are to be confirmed before purchase." },
  { g: "Process", id: "margin", auto: S => num(S.margin) > 0, t: S => `Flowrates used for sizing include a design margin of ${num(S.margin)} %.` },
  { g: "Process", id: "vb", auto: (S, R) => !!R.vb, t: (S, R) => `Provide a cross-plate vortex breaker on the liquid outlet${R.vortex ? `, about ${Math.round(R.vortex.w * 1000)} mm wide x ${Math.round(R.vortex.h * 1000)} mm high` : ""}, in vessel material.` },
  { g: "Process", id: "dip", auto: (S, R) => R.flammable, t: () => "Liquid inlet to enter by dip pipe or be directed to the wall, to avoid splash filling and static build-up. Provide an anti-siphon hole." },
  { g: "Process", id: "slope", auto: () => false, t: (S, R) => R.vertical ? "Bottom outlet to be free draining, with no internal projection except the vortex breaker." : "Slope the vessel 1:100 towards the drain." },
  { g: "Process", id: "demist", auto: S => S.demister === "mesh" && num(S.wv) > 0, t: () => "Provide a mesh demister, 150 mm thick, with top and bottom support grids. Vendor to confirm type and pressure drop." },
  { g: "Process", id: "npsh", auto: S => S.outTo === "pump", t: () => "Vessel elevation to be fixed from pump NPSH requirement at low liquid level." },
  { g: "Mechanical", id: "vac", auto: S => !!S.fv, t: () => "Design for full vacuum at design temperature. Vendor to check external pressure and stiffening." },
  { g: "Mechanical", id: "hydro", auto: () => true, t: (S, R) => `${R.slab ? "Tank to be filled with water and held for a leak test before commissioning." : "Shop hydrostatic test at not less than 1.3 times design pressure, corrected for temperature."}${R.mat?.fl === "ss" ? " Test water chloride content below 50 ppm; drain and dry after test." : ""}` },
  { g: "Mechanical", id: "pads", auto: () => false, t: () => "Reinforcement pads on nozzles to have a 6 mm NPT tell-tale hole." },
  { g: "Mechanical", id: "pwht", auto: () => false, t: () => "Post-weld heat treatment as required by code and service." },
  { g: "Mechanical", id: "pickle", auto: (S, R) => R.mat?.fl === "ss", t: () => "Pickle and passivate all stainless steel surfaces after fabrication." },
  { g: "Mechanical", id: "paint", auto: S => ["cs", "gl", "rl"].includes(S.mat), t: () => "External surface preparation to Sa 2.5 and painting to project specification." },
  { g: "Mechanical", id: "mawp", auto: () => false, t: () => "Vendor to state MAWP in the new and corroded condition on the nameplate." },
  { g: "Safety", id: "psv", auto: () => true, t: () => "Relief valve nozzle size is a HOLD. Size for fire, blocked outlet, blanketing failure and other credible cases." },
  { g: "Safety", id: "earth", auto: (S, R) => R.flammable, t: () => "Provide two earthing bosses, diametrically opposite. Vessel to be bonded to the plant earth grid." },
  { g: "Safety", id: "inert", auto: (S, R) => R.flammable, t: () => "Vapour space to be inerted with nitrogen. Any vent open to atmosphere to have a flame arrester." },
  { g: "Safety", id: "toxic", auto: (S, R) => !!R.mix?.tox, t: () => "Toxic or harmful vapour: route vents to a scrubber or closed vent system." },
  { g: "Safety", id: "dike", auto: () => false, t: () => "Locate the vessel inside a dyke with capacity for its full contents." },
  { g: "Insulation", id: "clips", auto: S => S.insType && S.insType !== "none", t: () => "Vendor to supply insulation support rings and clips welded to the vessel. Nozzle projections to clear insulation." },
  { g: "Insulation", id: "cui", auto: S => S.insType && S.insType !== "none" && num(S.top) >= -4 && num(S.top) <= 175, t: () => "Surface under insulation to be coated against corrosion under insulation. Cladding joints to shed water." },
  { g: "Instruments and nozzles", id: "flg", auto: () => true, t: (S, R) => `Nozzle flanges to ASME B16.5${R.flange ? ` Class ${R.flange}` : ""}, raised face, unless noted. Bolt holes to straddle vessel centrelines.` },
  { g: "Instruments and nozzles", id: "mh", auto: () => true, t: () => "Manhole to have a davit or hinge, and an internal ladder where the vessel height requires it." },
  { g: "Instruments and nozzles", id: "lvl", auto: () => false, t: () => "Level instruments to cover the range from low to high liquid level, with independent high-high level trip." }
];
const noteOn = (S, R, n) => S.notes?.[n.id] ?? !!n.auto(S, R);
const activeNotes = (S, R) => [...NOTES.filter(n => noteOn(S, R, n)).map(n => n.t(S, R)), ...(S.ownNotes || "").split("\n").map(x => x.trim()).filter(Boolean)];

if (typeof module !== "undefined") module.exports = { compute, vessel, head, headVolume, headArea, fluidProps, segment, activeNotes, HEADS, NOTES, MATERIALS, INSUL, SERVICES, PIPE, FLUIDS, SOLUTIONS };
