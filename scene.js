/* Vessel sketch as neutral primitives, drawn by both the page (SVG) and the datasheet (PDF).
   scene(R, w, h, fs) -> [{k:"poly"|"line"|"text", role, ...}] in the units of w and h. fs = text size. */
function scene(R, w, h, fs) {
  const out = [], v = R.v, V = R.vertical;
  const poly = (role, pts, close = true) => out.push({ k: "poly", role, pts, close });
  const line = (role, x1, y1, x2, y2) => out.push({ k: "line", role, x1, y1, x2, y2 });
  const text = (role, x, y, s, a = "middle", rot = 0) => out.push({ k: "text", role, x, y, s: String(s), a, rot });
  const mm = x => Math.round(x * 1000).toLocaleString("en-US");
  /* u = distance along the axis from the A end; rho(u) = inside radius */
  const us = [], add = (u, r) => us.push([u, r]);
  profile(v.a, 40).forEach(([r, y]) => add(y, r));
  profile(v.b, 40).reverse().forEach(([r, y]) => add(v.overall - y, r));
  const radAt = u => u < v.a.depth ? v.a.rad(u) : u > v.overall - v.b.depth ? v.b.rad(v.overall - u) : v.D / 2;
  const nz = R.nozzles, tick = fs * 0.62;

  if (V) {
    const mt = fs * 5.2, mb = fs * 5.6, ml = fs * 9, mr = fs * 6;
    const k = Math.min((h - mt - mb) / v.overall, (w - ml - mr) / v.D), sup = fs * 2.6;
    const cx = ml + (w - ml - mr) / 2, y0 = mt + (h - mt - mb - v.overall * k) / 2, Y = u => y0 + u * k, X = r => cx + r * k;
    const yb = Y(v.overall), base = yb + sup, tl = Y(v.a.depth), bl = Y(v.a.depth + v.L), Rk = v.D / 2 * k, lv = z => Y(v.overall - z);
    if (R.support === "Skirt") { line("sup", X(-v.D / 2), bl, X(-v.D / 2), base); line("sup", X(v.D / 2), bl, X(v.D / 2), base); line("sup", X(-v.D / 2) - fs * .7, base, X(v.D / 2) + fs * .7, base); }
    else if (R.support === "Legs") for (const s of [-1, 1]) { const x = cx + s * Rk * 0.92; poly("supfill", [[x - fs * .22, bl - fs], [x + fs * .22, bl - fs], [x + fs * .22, base], [x - fs * .22, base]]); line("sup", x - fs * .7, base, x + fs * .7, base); }
    else if (R.support === "Foundation") poly("supfill", [[X(-v.D / 2) - fs * 1.5, yb + fs * .15], [X(v.D / 2) + fs * 1.5, yb + fs * .15], [X(v.D / 2) + fs * 1.5, yb + fs], [X(-v.D / 2) - fs * 1.5, yb + fs]]);
    else { line("sup", X(-v.D / 2) - fs, bl - fs * 2, X(-v.D / 2), bl - fs * 2); line("sup", X(v.D / 2), bl - fs * 2, X(v.D / 2) + fs, bl - fs * 2); }
    /* nozzles behind the shell */
    const topY = y0 - fs * 1.5, botY = base + fs * 0.9;
    const up = (id, fx, dn) => { const x = cx + fx * Rk, hw = Math.max(bore(dn) / 2 * k, fs * .16); const yy = surf(fx, 0); poly("noz", [[x - hw, topY], [x + hw, topY], [x + hw, yy + 1], [x - hw, yy + 1]]); line("fl", x - hw - tick * .6, topY, x + hw + tick * .6, topY); text("tag", x, topY - fs * .5, id); };
    const down = (id, fx, dn) => { const x = cx + fx * Rk, hw = Math.max(bore(dn) / 2 * k, fs * .16); const yy = surf(fx, 1); poly("noz", [[x - hw, yy - 1], [x + hw, yy - 1], [x + hw, botY], [x - hw, botY]]); line("fl", x - hw - tick * .6, botY, x + hw + tick * .6, botY); text("tag", x, botY + fs * 1.15, id); };
    const side = (id, s, y, dn) => { const hw = Math.max(bore(dn) / 2 * k, fs * .16), x1 = cx + s * Rk, x2 = x1 + s * fs * 1.5; poly("noz", [[x1, y - hw], [x2, y - hw], [x2, y + hw], [x1, y + hw]]); line("fl", x2, y - hw - tick * .5, x2, y + hw + tick * .5); if (id) text("tag", x2 + s * fs * .45, y + fs * .36, id, s < 0 ? "end" : "start"); };
    function surf(fx, bottom) { const hd = bottom ? v.b : v.a, r = Math.abs(fx) * v.D / 2; if (!hd.depth) return bottom ? yb : y0; let y = 0; for (let i = 0; i <= 200; i++) { y = hd.depth * i / 200; if (hd.rad(y) >= r) break; } return bottom ? yb - y * k : y0 + y * k; }
    const inShell = y => Math.min(bl - fs * .8, Math.max(tl + fs * .8, y)), hi = lv(R.lvl.hi), lo = lv(R.lvl.lo), mid = (tl + bl) / 2;
    const fx = { top: 0, top2: .62, top3: .32, top4: -.62, top5: -.32 };
    /* spread the top nozzles when a slim vessel would crowd their labels */
    const tops = nz.filter(n => n.place in fx).sort((a, b) => fx[a.place] - fx[b.place]), gap = fs * 2.2;
    if (tops.some((n, i) => i && (fx[n.place] - fx[tops[i - 1].place]) * Rk < gap)) { const f = tops.length > 1 ? Math.min(.84, Math.max(.6, gap * (tops.length - 1) / 2 / Rk)) : 0; tops.forEach((n, i) => fx[n.place] = -f + 2 * f * i / (tops.length - 1)); }
    /* side connections take the free height furthest from the level nozzles */
    const free = (cands, taken) => cands.map(c => tl + (bl - tl) * c).sort((a, b) => Math.min(...taken.map(t => Math.abs(t - b))) - Math.min(...taken.map(t => Math.abs(t - a))))[0];
    const yOut = yb - Math.max(R.outElev * k, fs * .5), loTap = R.slab ? Math.min(lo, yOut - fs * 1.8) : inShell(lo), yTT = inShell((lv(R.lvl.n) + loTap) / 2);
    const lvls = () => [inShell(hi), loTap, yTT];
    const yMan = free([.5, .4, .3, .2, .6], lvls());
    nz.forEach(n => {
      if (n.place in fx) up(n.id, fx[n.place], n.dn);
      else if (n.place === "outlet") down(n.id, 0, n.dn);
      else if (n.place === "drain") down(n.id, .6, n.dn);
      else if (n.place === "inlet") side(n.id, -1, inShell(hi - fs * 2.6), n.dn);
      else if (n.place === "over") side(n.id, -1, Math.max(inShell(hi - fs * .6), inShell(hi - fs * 2.6) + fs * 1.6), n.dn);
      else if (n.place === "rec") side(n.id, -1, inShell(mid + (bl - tl) * .15), n.dn);
      else if (n.place === "level") { side(n.id, 1, inShell(hi), n.dn); side(n.id, 1, loTap, n.dn); }
      else if (n.place === "side") side(n.id, 1, yTT, n.dn);
      else if (n.place === "man") side(n.id, 1, yMan, n.dn);
      else if (n.place === "outside") side(n.id, 1, yOut, n.dn);
      else if (n.place === "drainside") side(n.id, -1, yb - fs * .5, n.dn);
    });
    const outline = [...us.map(([u, r]) => [X(r), Y(u)]), ...us.slice().reverse().map(([u, r]) => [X(-r), Y(u)])];
    poly("body", outline);
    const ut = v.overall - R.lvl.n, liq = [[ut, radAt(ut)], ...us.filter(p => p[0] > ut)];
    poly("liquid", [...liq.map(([u, r]) => [X(r), Y(u)]), ...liq.slice().reverse().map(([u, r]) => [X(-r), Y(u)])]);
    if (R.vb && R.vortex) { const bw = Math.max(R.vortex.w * k, fs * 1.1) / 2, bh = Math.max(R.vortex.h * k, fs * .6); const cx = R.slab ? X(v.D / 2) - fs * 1.2 : X(0); poly("vb", [[cx - bw, yb - bh - fs * .15], [cx + bw, yb - bh - fs * .15], [cx + bw, yb - fs * .15], [cx - bw, yb - fs * .15]]); line("vbl", cx, yb - bh - fs * .15, cx, yb - fs * .15); }
    [["HLL", R.lvl.hi], ["NLL", R.lvl.n], ["LLL", R.lvl.lo]].forEach(([n, z]) => { const y = lv(z), r = radAt(v.overall - z); line("level", X(-r), y, X(r), y); text("lvl", n === "LLL" && y > yb - fs * 1.8 ? cx - r * k * .5 : cx, y - fs * .35, 2 * r * k > fs * 6 ? `${n} ${mm(z)}` : n); });
    line("tan", X(-v.D / 2), tl, X(v.D / 2), tl); line("tan", X(-v.D / 2), bl, X(v.D / 2), bl);
    poly("shell", outline);
    const dx = cx - Rk - fs * 5.4;
    line("dim", dx, tl, dx, bl); line("dim", dx - tick, tl, dx + tick, tl); line("dim", dx - tick, bl, dx + tick, bl);
    text("dimt", dx - fs * .6, (tl + bl) / 2, `${mm(v.L)} T-T`, "middle", -90);
    const dy = topY - fs * 2.1; line("dim", cx - Rk, dy, cx + Rk, dy); line("dim", cx - Rk, dy - tick, cx - Rk, dy + tick); line("dim", cx + Rk, dy - tick, cx + Rk, dy + tick);
    text("dimt", cx, dy - fs * .5, `${mm(v.D)} ID`);
  } else {
    const mt = fs * 4.2, mb = fs * 7.2, ml = fs * 5.6, mr = fs * 5;
    const k = Math.min((w - ml - mr) / v.overall, (h - mt - mb) / v.D), x0 = ml + (w - ml - mr - v.overall * k) / 2, cy = mt + (h - mt - mb) / 2, Rk = v.D / 2 * k;
    const X = u => x0 + u * k, lv = z => cy + Rk - z * k, tl = X(v.a.depth), bl = X(v.a.depth + v.L), Lk = v.L * k, base = cy + Rk + fs * 2.4;
    for (const f of [.2, .8]) { const x = tl + Lk * f, s = Math.max(fs * .9, Lk * .035); poly("supfill", [[x - s, cy + Rk * .86], [x + s, cy + Rk * .86], [x + s * .7, base], [x - s * .7, base]]); line("sup", x - s * 1.3, base, x + s * 1.3, base); }
    const vert = (id, f, dn, dir) => { const x = tl + Lk * f, hw = Math.max(bore(dn) / 2 * k, fs * .16), a = cy + dir * Rk, b = a + dir * fs * (dir > 0 ? 3 : 1.4); poly("noz", [[x - hw, a - dir], [x + hw, a - dir], [x + hw, b], [x - hw, b]]); line("fl", x - hw - tick * .6, b, x + hw + tick * .6, b); text("tag", x, dir > 0 ? b + fs * 1.15 : b - fs * .5, id); };
    const end = (id, right, z, dn) => { const hw = Math.max(bore(dn) / 2 * k, fs * .16), hd = right ? v.b : v.a, r = Math.abs(z - v.D / 2); let y = 0; for (let i = 0; i <= 200 && hd.depth; i++) { y = hd.depth * i / 200; if (hd.rad(y) >= r) break; } const s = right ? 1 : -1, x1 = right ? X(v.overall - y) - 1 : X(y) + 1, x2 = right ? X(v.overall) + fs * 1.2 : X(0) - fs * 1.2, yy = lv(z); poly("noz", [[x1, yy - hw], [x2, yy - hw], [x2, yy + hw], [x1, yy + hw]]); line("fl", x2, yy - hw - tick * .5, x2, yy + hw + tick * .5); text("tag", x2 + s * fs * .45, yy + fs * .36, id, right ? "start" : "end"); };
    const fx = { inlet: .07, top: .93, rec: .19, man: .33, top5: .46, top2: .58, top3: .7, top4: .82 };
    nz.forEach(n => {
      if (n.place in fx) vert(n.id, fx[n.place], n.dn, -1);
      else if (n.place === "outlet") vert(n.id, .92, n.dn, 1);
      else if (n.place === "drain") vert(n.id, .08, n.dn, 1);
      else if (n.place === "level") { end(n.id, 1, Math.min(R.lvl.hi, v.D * .93), n.dn); end(n.id, 1, Math.max(R.lvl.lo, v.D * .07), n.dn); }
      else if (n.place === "side") end(n.id, 0, v.D * .3, n.dn);
      else if (n.place === "over") end(n.id, 0, Math.min(R.lvl.hi, v.D * .93), n.dn);
    });
    const outline = [...us.map(([u, r]) => [X(u), cy - r * k]), ...us.slice().reverse().map(([u, r]) => [X(u), cy + r * k])];
    poly("body", outline);
    const zl = R.lvl.n - v.D / 2, wet = us.filter(([, r]) => -r < zl);
    if (wet.length) poly("liquid", [...wet.map(([u, r]) => [X(u), cy - Math.min(r, zl) * k]), ...wet.slice().reverse().map(([u, r]) => [X(u), cy + r * k])]);
    if (R.vb && R.vortex) { const x = tl + Lk * .92, yb = cy + Rk, bw = Math.max(R.vortex.w * k, fs * 1.1) / 2, bh = Math.max(R.vortex.h * k, fs * .6); poly("vb", [[x - bw, yb - bh - fs * .15], [x + bw, yb - bh - fs * .15], [x + bw, yb - fs * .15], [x - bw, yb - fs * .15]]); line("vbl", x, yb - bh - fs * .15, x, yb - fs * .15); }
    [["HLL", R.lvl.hi], ["NLL", R.lvl.n], ["LLL", R.lvl.lo]].forEach(([n, z]) => { const r = Math.abs(z - v.D / 2), at = hd => { let y = 0; for (let i = 0; i <= 100 && hd.depth; i++) { y = hd.depth * i / 100; if (hd.rad(y) >= r) break; } return y; }; const y = lv(z); line("level", X(at(v.a)), y, X(v.overall - at(v.b)), y); text("lvl", X(v.overall / 2), y - fs * .35, `${n} ${mm(z)}`); });
    line("tan", tl, cy - Rk, tl, cy + Rk); line("tan", bl, cy - Rk, bl, cy + Rk);
    poly("shell", outline);
    const dy = base + fs * 3.2; line("dim", tl, dy, bl, dy); line("dim", tl, dy - tick, tl, dy + tick); line("dim", bl, dy - tick, bl, dy + tick); text("dimt", (tl + bl) / 2, dy - fs * .5, `${mm(v.L)} T-T`);
    const dx = X(0) - fs * 4; line("dim", dx, cy - Rk, dx, cy + Rk); line("dim", dx - tick, cy - Rk, dx + tick, cy - Rk); line("dim", dx - tick, cy + Rk, dx + tick, cy + Rk); text("dimt", dx - fs * .6, cy, `${mm(v.D)} ID`, "middle", -90);
  }
  return out;
}
