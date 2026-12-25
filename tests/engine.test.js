const test = require("node:test"), assert = require("node:assert");
const E = require("../engine.js");
const near = (a, b, tol = 0.01, m = "") => assert.ok(Math.abs(a - b) <= Math.abs(b) * tol + 1e-12, `${m} got ${a}, expected ${b}`);
const base = { comps: [{ id: "water", w: 100 }], pUnit: "bar", qUnit: "m3h", orient: "v", headA: "ellip", headB: "ellip", basis: "time", qin: 20, qout: 20, t: 15, tUnit: "min", hi: 80, lo: 10, ld: 3, step: 50, margin: 0, pop: 2, top: 25, pdes: 5, tdes: 80, mat: "cs", je: 0.85, ca: 3, outTo: "pump", vIn: 2, vOut: 1, insType: "none" };
const run = o => E.compute({ ...base, ...o });

test("head depth and volume match published factors (D = 1 m)", () => {
  for (const [t, d, v] of [["ellip", .25, Math.PI / 24], ["hemi", .5, Math.PI / 12], ["toris", .1693, .0809], ["klop", .1935, .0991]]) {
    const h = E.head(t, 1); near(h.depth, d, .003, t); near(E.headVolume(h), v, .012, t);
  }
  near(E.headVolume(E.head("cone", 1, 90)), Math.PI / 4 * .5 / 3, .001);
});
test("head areas: hemisphere and 2:1 ellipsoid", () => { near(E.headArea(E.head("hemi", 2)), 2 * Math.PI, .001); near(E.headArea(E.head("ellip", 1)), 1.084, .003); });
test("partial volumes: symmetry, limits, monotonic", () => {
  for (const o of ["v", "h"]) for (const t of ["ellip", "toris", "hemi", "flat"]) {
    const v = E.vessel(o, 2, 6, t, t); near(v.vol(v.H / 2), v.total / 2, .002, o + t); near(v.vol(v.H), v.total, .002, o + t); assert.ok(v.vol(0) < 1e-9);
    let p = -1; for (let i = 0; i <= 20; i++) { const x = v.vol(v.H * i / 20); assert.ok(x >= p - 1e-9); p = x; }
  }
});
test("horizontal hemispherical partial volume equals spherical cap formula", () => {
  const v = E.vessel("h", 2, 0, "hemi", "hemi"), h = .6; near(v.vol(h), Math.PI * h * h * (3 * 1 - h) / 3, .003);
});
test("sizing by hand: 20 m3/h, 15 min, 10-80 %, L/D 3", () => {
  const r = run({}), vr = 20 * .25 / .7, D = Math.cbrt(vr / (Math.PI / 4 * 3 + Math.PI / 12));
  near(r.vReq, vr, 1e-6); near(r.dVol, D, .001); assert.equal(+r.D.toFixed(3), 1.4); near(r.L, 4.2, 1e-6); assert.ok(r.v.total >= vr);
  near(r.tAct * 60, r.v.total * .7 / 20 * 60, 1e-6);
});
test("nozzles by hand", () => {
  const r = run({ qin: 60, qout: 50 }), n = id => r.nozzles.find(x => x.id === id);
  // inlet: momentum 1400 -> v = sqrt(1400/997) = 1.185 m/s -> 133.8 mm -> DN150 ; outlet 1 m/s -> 133 mm -> DN150
  assert.equal(n("N1").dn, 150); assert.equal(n("N2").dn, 150); near(n("N2").vel, 50 / 3600 / (Math.PI / 4 * .15408 ** 2), 1e-3);
});
test("vortex: S = d(1 + 2.3 Fr)", () => {
  const r = run({}), x = r.vortex, Fr = x.vel / Math.sqrt(9.81 * x.d); near(x.need, x.d * (1 + 2.3 * Fr), 1e-9);
  assert.equal(run({ lo: 0.1, qout: 60, qin: 60 }).vortex.verdict, "Required"); assert.equal(run({ outTo: "gravity" }).vortex.verdict, "Not required");
});
test("thickness, ASME VIII-1 UG-27 / UG-32 by hand (static head removed)", () => {
  const r = run({ pdes: 10, ca: 0, dFix: 2000, lFix: 6000 }), P = 1 + r.head / 10;
  near(r.tShell, P * 1000 / (138 * .85 - .6 * P), 1e-6); near(r.tHeadB, P * 2000 / (2 * 138 * .85 - .2 * P), 1e-6);
});
test("vapour governs a flash drum", () => {
  const r = run({ comps: [{ id: "propane", w: 50 }, { id: "butane", w: 50 }], top: 40, pop: 8, pdes: 12, wv: 20000, qin: 5, qout: 5, t: 5, hi: 50, demister: "mesh" });
  assert.equal(r.govern, "Vapour velocity"); assert.ok(r.vVap <= r.vmax); const h = run({ orient: "h", wv: 20000, pop: 8, pdes: 12, qin: 5, qout: 5, t: 5, hi: 50, demister: "mesh", top: 40 }); assert.ok(h.vVap <= h.vmax * 1.0001);
});
test("fluid properties against handbook values", () => {
  const f = (id, t) => E.fluidProps([...E.FLUIDS, ...E.SOLUTIONS].find(x => x.id === id), t);
  near(f("water", 25).rho, 997, .003); near(f("water", 25).mu, .89, .03); near(f("water", 100).pv, 101.3, .02); near(f("toluene", 110.6).pv, 101.3, .03); near(f("hexane", 68.7).pv, 101.3, .03);
  near(f("ethanol", 78.3).pv, 101.3, .04); near(f("meg", 20).mu, 20.5, .15); near(f("meg", 60).mu, 5.2, .15); near(f("meg", 100).mu, 2.1, .2);
});
test("user can force dimensions; short volume is flagged", () => {
  const r = run({ dFix: 1000, lFix: 2000 }); assert.equal(r.checks[0].title, "Volume"); assert.equal(r.checks[0].lvl, "bad");
  near(run({ dFix: 1500 }).D, 1.5, 1e-9); assert.ok(run({ dFix: 1500 }).v.total >= run({}).vReq); assert.ok(run({ lFix: 3000 }).v.total >= run({}).vReq);
});
test("flat-bottom atmospheric tank rests on a foundation with a side outlet", () => {
  const r = run({ headB: "flat", pdes: 0.05, pop: 0 }); assert.equal(r.support, "Foundation"); assert.ok(r.nHeadB <= 10); near(r.vortex.have, r.lvl.lo - r.outElev, 1e-9); assert.ok(run({ headB: "flat", pdes: 3 }).nHeadB > 30);
});
test("bad or blank input never throws", () => { for (const o of [{ qin: "", qout: "" }, { t: 0 }, { comps: [] }, { ld: "" }, { hi: 5, lo: 50 }, { pdes: "", tdes: "" }, { top: 400, tdes: 500 }, { headB: "cone", apex: 60 }, { basis: "gross", vol: 12 }, { basis: "batch", vol: 8, qin: 0, qout: 0 }]) { const r = run(o); if (!r.error) assert.ok(Number.isFinite(r.D) && Number.isFinite(r.wTest), JSON.stringify(o)); E.activeNotes({ ...base, ...o }, r); } });
