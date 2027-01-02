// Creature generator for the expansion monsters. A plan builds a body (in metres, facing +X, feet on y = 0) and returns
// anchors: back (points on the top of the body), head ({ at, r }) and eyes. Form modifiers then add spikes, leaves,
// glow spots, crowns, horns and armour at those anchors, each sunk into the body so nothing floats.
import { V, ball, low, cone, cyl, taper, gem, box, disc, dome, oct, blade, stick, glow, leafy, wet, seg, chain, mix, each, around } from './kit.js';

const A = (v) => [v.x, v.y, v.z];
const leg = (c, top, foot, r, footC = null) => [seg(c, top, foot, r, 'taper'), low(footC ?? c, [foot.x, r * 0.6, foot.z], [r * 2.6, r * 1.2, r * 2.2])];
// Points along the top of an ellipsoid (centre c, radii rx, ry, rz) from t0 to t1 of its length, n of them.
const topLine = (c, rx, ry, n, t0 = -0.6, t1 = 0.5) => each(n, (i, t) => { const u = t0 + (t1 - t0) * t; return [V(c.x + u * rx, c.y + ry * Math.sqrt(Math.max(0, 1 - u * u)) * 0.98, c.z)]; });
const eyes = (head, r, fwd = 0.55, up = 0.25, side = 0.45, size = 0.22) => [-1, 1].map((s) => V(head.x + r * fwd, head.y + r * up, head.z + s * r * side)).map((p) => ({ at: p, r: r * size }));

export const PLANS = {
  quad(P) {
    const { s, c, o = {} } = P, legH = s * (o.legs ?? 0.42), bh = s * (o.bh ?? 0.45), bw = s * (o.bw ?? 0.42), y = legH + bh * 0.35;
    const body = V(0, y, 0), out = [ball(c.body, A(body), [s, bh, bw]), ball(c.belly, [0, y - bh * 0.18, 0], [s * 0.8, bh * 0.7, bw * 0.85])];
    for (const x of [s * 0.3, -s * 0.3]) for (const z of [-1, 1]) out.push(...leg(c.body, V(x, y - bh * 0.1, z * bw * 0.28), V(x + s * 0.03, 0, z * bw * 0.36), s * (o.legR ?? 0.07), c.dark));
    const hr = s * (o.head ?? 0.36), neck = o.neck ?? 0.35, head = V(s * 0.55 + hr * 0.2, y + bh * 0.25 + s * neck * 0.5, 0);
    out.push(seg(c.body, V(s * 0.35, y + bh * 0.1, 0), head, hr * 0.42), ball(c.body, A(head), [hr * 1.1, hr, hr * 0.95]));
    out.push(ball(c.belly, [head.x + hr * 0.5, head.y - hr * 0.15, 0], [hr * (o.snout ?? 0.7), hr * 0.5, hr * 0.55]), ball(c.dark, [head.x + hr * (0.5 + (o.snout ?? 0.7) * 0.45), head.y - hr * 0.08, 0], [hr * 0.18, hr * 0.15, hr * 0.2]));
    const ear = o.ears ?? 'point';
    if (ear !== 'none') out.push(...[-1, 1].map((z) => ear === 'round' ? ball(c.accent, [head.x - hr * 0.1, head.y + hr * 0.3, z * hr * 0.4], [hr * 0.35, hr * 0.35, hr * 0.12])
      : ear === 'long' ? cone(c.accent, [head.x - hr * 0.2, head.y + hr * 0.75, z * hr * 0.3], [hr * 0.22, hr * 0.9, hr * 0.12], [z * 0.25, 0, 0.35])
      : cone(c.accent, [head.x - hr * 0.1, head.y + hr * 0.55, z * hr * 0.3], [hr * 0.28, hr * 0.5, hr * 0.14], [z * 0.3, 0, 0.15])));
    const tl = o.tail ?? 'long';
    if (tl === 'bushy') out.push(ball(c.accent, [-s * 0.6, y + bh * 0.15, 0], [s * 0.45, s * 0.22, s * 0.2], [0, 0, 0.5]));
    else if (tl !== 'none') out.push(...chain(c.body, [V(-s * 0.42, y + bh * 0.05, 0), V(-s * 0.7, y + bh * (tl === 'drag' ? -0.3 : 0.1), 0), V(-s * 0.95, tl === 'drag' ? s * 0.06 : y + bh * 0.4, 0)], s * 0.08, s * 0.03));
    if (tl === 'drag') out.push(low(c.body, [-s * 0.95, s * 0.04, 0], [s * 0.1, s * 0.08, s * 0.08]));
    // Wings (drakes): a bone arm from each shoulder with a membrane slung from it back to the body.
    if (o.wings) for (const z of [-1, 1]) {
      const sh = V(s * 0.12, y + bh * 0.42, z * bw * 0.3), el = V(-s * 0.05, y + bh * 0.5 + s * 0.45, z * s * 0.62), tip = V(-s * 0.35, y + bh * 0.5 + s * 0.3, z * s * 1.05);
      out.push(seg(c.dark, sh, el, s * 0.045), seg(c.dark, el, tip, s * 0.03), ball(c.dark, A(el), [s * 0.06, s * 0.06, s * 0.06]));
      for (const [a, b, w] of [[sh, el, 0.5], [el, tip, 0.42]]) {
        const m = a.clone().lerp(b, 0.5), d = b.clone().sub(a), len = d.length(), roll = Math.atan2(d.y, Math.abs(d.z));
        out.push(leafy({ ...box(c.accent, [m.x - s * w * 0.42, m.y - s * 0.015, m.z], [s * w, s * 0.025, len * 1.02]), rot: [-z * roll, 0, 0] }));
      }
    }
    return { parts: out, back: topLine(body, s * 0.5, bh * 0.5, 5), head: { at: head, r: hr * 0.5 }, eyes: eyes(head, hr * 0.5, 0.7, 0.3, 0.6) };
  },
  bird(P) {
    const { s, c, o = {} } = P, legH = s * (o.legs ?? 0.35), y = legH + s * 0.25, body = V(0, y, 0), out = [];
    out.push(ball(c.body, A(body), [s, s * 0.55, s * 0.55]), ball(c.belly, [s * 0.1, y - s * 0.08, 0], [s * 0.7, s * 0.42, s * 0.45]));
    for (const z of [-1, 1]) {
      out.push(seg(c.dark, V(0, y - s * 0.15, z * s * 0.1), V(0.02 * s, 0.02, z * s * 0.12), s * 0.025, 'stick'), ...each(3, (i) => seg(c.dark, V(0.02 * s, 0.015, z * s * 0.12), V(0.02 * s + Math.cos((i - 1) * 0.6) * s * 0.12, 0.012, z * s * 0.12 + Math.sin((i - 1) * 0.6) * s * 0.12), s * 0.012, 'stick')));
      const spread = o.spread ? 1 : 0;
      out.push(leafy({ ...box(c.accent, [-s * 0.08, y + s * (0.05 + spread * 0.12), z * s * (0.3 + spread * 0.35)], [s * 0.7, s * 0.05, s * (0.3 + spread * 0.6)]), rot: [z * (spread ? -0.35 : 0.4), 0, -0.12] }));
    }
    const hr = s * (o.head ?? 0.32), head = V(s * 0.42, y + s * 0.3, 0);
    out.push(ball(c.body, A(head), [hr, hr, hr]), cone(c.beak, [head.x + hr * 0.6, head.y - hr * 0.05, 0], [hr * 0.3, hr * (o.beak ?? 0.7), hr * 0.3], [0, 0, -Math.PI / 2 - (o.beakDown ?? 0.15)]));
    out.push(...each(3, (i) => leafy({ ...box(c.accent, [-s * 0.62, y + s * 0.02, (i - 1) * s * 0.1], [s * 0.4, s * 0.04, s * 0.12]), rot: [0, (i - 1) * 0.3, 0.25] })));
    if (o.tuft) out.push(...[-1, 1].map((z) => cone(c.accent, [head.x - hr * 0.1, head.y + hr * 0.5, z * hr * 0.25], [hr * 0.2, hr * 0.5, hr * 0.15], [z * 0.3, 0, 0.2])));
    return { parts: out, back: topLine(body, s * 0.5, s * 0.27, 4, -0.5, 0.3), head: { at: head, r: hr * 0.5 }, eyes: eyes(head, hr * 0.5, 0.55, 0.3, 0.75, 0.28) };
  },
  crab(P) {
    const { s, c, o = {} } = P, y = s * 0.32, body = V(0, y, 0), out = [ball(c.body, A(body), [s * 0.8, s * 0.38, s]), ball(c.belly, [0, y - s * 0.1, 0], [s * 0.7, s * 0.2, s * 0.9])];
    for (const z of [-1, 1]) for (let i = 0; i < 3; i++) { const x = -s * 0.2 + i * s * 0.17, k = V(x - s * 0.05, y + s * 0.15, z * s * 0.72), f = V(x - s * 0.1, 0, z * s * 0.85); out.push(...chain(c.dark, [V(x, y, z * s * 0.35), k, f], s * 0.05, s * 0.03)); }
    const claw = o.claw ?? 0.32;
    for (const z of [-1, 1]) { const e = V(s * 0.62, y + s * 0.1, z * s * 0.45); out.push(...chain(c.body, [V(s * 0.25, y, z * s * 0.35), V(s * 0.45, y + s * 0.15, z * s * 0.5), e], s * 0.07), ball(c.accent, [e.x + s * claw * 0.3, e.y, e.z], [s * claw, s * claw * 0.55, s * claw * 0.5]), cone(c.accent, [e.x + s * claw * 0.65, e.y + s * claw * 0.12, e.z], [s * 0.07, s * claw * 0.6, s * 0.06], [0, 0, -1.7]), cone(c.accent, [e.x + s * claw * 0.6, e.y - s * claw * 0.12, e.z], [s * 0.06, s * claw * 0.5, s * 0.05], [0, 0, -1.4])); }
    const head = V(s * 0.15, y + s * 0.12, 0);
    out.push(...[-1, 1].map((z) => seg(c.dark, V(s * 0.3, y + s * 0.1, z * s * 0.12), V(s * 0.36, y + s * 0.32, z * s * 0.14), s * 0.025, 'stick')));
    return { parts: out, back: topLine(body, s * 0.4, s * 0.19, 4, -0.5, 0.4), head: { at: head, r: s * 0.1 }, eyes: [-1, 1].map((z) => ({ at: V(s * 0.36, y + s * 0.34, z * s * 0.14), r: s * 0.05 })) };
  },
  scorpion(P) {
    const { s, c } = P, y = s * 0.22, body = V(0, y, 0), out = [ball(c.body, A(body), [s * 0.7, s * 0.25, s * 0.45]), ball(c.body, [s * 0.35, y, 0], [s * 0.3, s * 0.2, s * 0.32])];
    for (const z of [-1, 1]) for (let i = 0; i < 4; i++) { const x = -s * 0.22 + i * s * 0.13; out.push(...chain(c.dark, [V(x, y, z * s * 0.15), V(x - s * 0.04, y + s * 0.12, z * s * 0.38), V(x - s * 0.08, 0, z * s * 0.5)], s * 0.035, s * 0.02)); }
    for (const z of [-1, 1]) { const e = V(s * 0.75, y + s * 0.05, z * s * 0.3); out.push(...chain(c.body, [V(s * 0.4, y, z * s * 0.12), V(s * 0.55, y + s * 0.08, z * s * 0.3), e], s * 0.05), ball(c.accent, [e.x + s * 0.1, e.y, e.z], [s * 0.25, s * 0.12, s * 0.12]), cone(c.accent, [e.x + s * 0.25, e.y + s * 0.03, e.z], [s * 0.05, s * 0.18, s * 0.04], [0, 0, -1.65])); }
    const tail = [V(-s * 0.3, y + s * 0.05, 0), V(-s * 0.55, y + s * 0.2, 0), V(-s * 0.62, y + s * 0.5, 0), V(-s * 0.48, y + s * 0.78, 0), V(-s * 0.25, y + s * 0.85, 0)];
    out.push(...tail.slice(1).map((p, i) => ball(c.body, A(p.clone().lerp(tail[i], 0.5)), [s * 0.16, s * 0.16, s * 0.16])), ...chain(c.body, tail, s * 0.07, s * 0.05), glow(cone(c.glow, [-s * 0.15, y + s * 0.8, 0], [s * 0.06, s * 0.2, s * 0.06], [0, 0, -2.2])));
    const head = V(s * 0.38, y + s * 0.02, 0);
    return { parts: out, back: topLine(body, s * 0.35, s * 0.12, 4), head: { at: head, r: s * 0.12 }, eyes: eyes(head, s * 0.12, 0.6, 0.55, 0.45) };
  },
  serpent(P) {
    const { s, c, o = {} } = P, n = 14, R = s * 0.11, out = [], pts = [];
    for (let i = 0; i < n; i++) { const a = i / (n - 1) * Math.PI * (o.coil ?? 1.6), rr = s * (0.42 - i * 0.025); pts.push(V(-Math.cos(a) * rr * 0.6 - s * 0.1, R * (1 - i / n * 0.35), Math.sin(a) * rr)); }
    pts.reverse();
    pts.forEach((p, i) => out.push(ball(i % 2 ? c.body : c.accent, [p.x, p.y, p.z], [R * 2.4 * (0.6 + i / n * 0.4), R * 2 * (0.6 + i / n * 0.4), R * 2.4 * (0.6 + i / n * 0.4)])));
    const last = pts[n - 1], neck = [last, V(last.x + s * 0.15, s * 0.3, last.z * 0.5), V(last.x + s * 0.3, s * 0.42, last.z * 0.3)];
    out.push(...chain(c.body, neck, R * 0.9, R * 0.8));
    const hr = R * 1.6, head = V(neck[2].x + hr * 0.5, neck[2].y + hr * 0.1, neck[2].z);
    out.push(ball(c.body, A(head), [hr * 1.5, hr * 0.8, hr]), ball(c.belly, [head.x + hr * 0.3, head.y - hr * 0.2, head.z], [hr * 1.0, hr * 0.4, hr * 0.8]), blade('#e0405a', [head.x + hr * 0.95, head.y - hr * 0.1, head.z], [hr * 0.1, hr * 0.5, hr * 0.05], [0, 0, -Math.PI / 2]));
    return { parts: out, back: pts.slice(2, 8).map((p) => V(p.x, p.y + R * 0.8, p.z)), head: { at: head, r: hr * 0.55 }, eyes: eyes(head, hr * 0.55, 0.45, 0.5, 0.75, 0.3) };
  },
  turtle(P) {
    const { s, c, o = {} } = P, y = s * 0.2, out = [dome(c.accent, [0, y + s * 0.2, 0], [s, s * 0.5, s * 0.85]), oct(c.belly, [0, y - 0.0, 0], [s * 0.95, s * 0.08, s * 0.8])];
    out.push(...around(6, (a) => box(mix(c.accent, '#000000', 0.2), [Math.cos(a) * s * 0.22, y + s * 0.36, Math.sin(a) * s * 0.2], [s * 0.18, s * 0.06, s * 0.16], [Math.sin(a) * 0.5, -a, -Math.cos(a) * 0.5])), box(mix(c.accent, '#ffffff', 0.15), [0, y + s * 0.44, 0], [s * 0.2, s * 0.04, s * 0.2]));
    for (const x of [s * 0.3, -s * 0.3]) for (const z of [-1, 1]) out.push(ball(c.body, [x, y * 0.55, z * s * 0.36], [s * 0.18, y * 1.2, s * 0.18]));
    const hr = s * 0.2, head = V(s * 0.55 + hr * 0.4, y + s * 0.12, 0);
    out.push(seg(c.body, V(s * 0.35, y + s * 0.05, 0), head, hr * 0.4), ball(c.body, A(head), [hr * 1.3, hr, hr]), cone(c.body, [-s * 0.55, y, 0], [s * 0.1, s * 0.2, s * 0.08], [0, 0, Math.PI / 2 + 0.2]));
    if (o.jaw) out.push(cone(c.dark, [head.x + hr * 0.7, head.y - hr * 0.1, 0], [hr * 0.5, hr * 0.5, hr * 0.6], [0, 0, -Math.PI / 2 - 0.4]));
    return { parts: out, back: topLine(V(0, y - s * 0.05, 0), s * 0.45, s * 0.46, 5, -0.5, 0.5), head: { at: head, r: hr * 0.5 }, eyes: eyes(head, hr * 0.55, 0.5, 0.35, 0.6) };
  },
  golem(P) {
    const { s, c, o = {} } = P, h = s, legH = h * 0.32, out = [];
    for (const z of [-1, 1]) out.push(box(c.dark, [0, legH / 2, z * h * 0.14], [h * 0.18, legH + 0.01, h * 0.16]), box(c.dark, [h * 0.03, h * 0.03, z * h * 0.14], [h * 0.26, h * 0.06, h * 0.2]));
    const ty = legH + h * 0.2, torso = V(0, ty, 0);
    out.push(box(c.body, [0, ty, 0], [h * 0.36, h * 0.42, h * 0.5]), box(c.belly, [h * 0.17, ty, 0], [h * 0.06, h * 0.3, h * 0.3]));
    const head = V(h * 0.04, ty + h * 0.3, 0);
    out.push(box(c.body, A(head), [h * 0.22, h * 0.2, h * 0.22]));
    for (const z of [-1, 1]) { const sh = V(0, ty + h * 0.15, z * h * 0.3), hand = V(h * 0.06, h * 0.12, z * h * 0.36); out.push(ball(c.accent, A(sh), [h * 0.22, h * 0.2, h * 0.2]), seg(c.body, sh, hand, h * 0.07), (o.round ? ball : box)(c.accent, [hand.x, h * 0.07 + 0.01, hand.z], [h * 0.16, h * 0.16, h * 0.16])); }
    return { parts: out, back: [V(-h * 0.1, ty + h * 0.21, -h * 0.12), V(-h * 0.1, ty + h * 0.21, h * 0.12), V(0, ty + h * 0.25, -h * 0.3), V(0, ty + h * 0.25, h * 0.3), V(-h * 0.05, ty + h * 0.21, 0)], head: { at: head, r: h * 0.1 }, eyes: [-1, 1].map((z) => ({ at: V(head.x + h * 0.11, head.y + h * 0.02, z * h * 0.05), r: h * 0.03 })) };
  },
  slime(P) {
    const { s, c } = P, out = [dome(c.body, [0, s * 0.3, 0], [s, s * 0.6, s * 0.9]), dome(mix(c.body, '#ffffff', 0.2), [-s * 0.05, s * 0.62, 0], [s * 0.45, s * 0.3, s * 0.4]), ...around(6, (a) => dome(c.body, [Math.cos(a) * s * 0.45, s * 0.04, Math.sin(a) * s * 0.4], [s * 0.2, s * 0.08, s * 0.2])),
      box(c.dark, [s * 0.36, s * 0.25, 0], [s * 0.05, s * 0.05, s * 0.2])];
    const head = V(s * 0.25, s * 0.45, 0);
    return { parts: out, back: topLine(V(0, 0, 0), s * 0.4, s * 0.58, 4, -0.5, 0.5), head: { at: V(0, s * 0.66, 0), r: s * 0.12 }, eyes: [-1, 1].map((z) => ({ at: V(s * 0.33, s * 0.42, z * s * 0.13), r: s * 0.07 })) };
  },
  jelly(P) {
    const { s, c } = P, bellY = s * 0.75, out = [glow(dome(c.glow, [0, bellY, 0], [s * 0.7, s * 0.45, s * 0.7])), wet(dome(c.body, [0, bellY + 0.01, 0], [s * 0.78, s * 0.5, s * 0.78]))];
    out.push(...around(7, (a, i) => chain(i % 2 ? c.accent : c.body, [V(Math.cos(a) * s * 0.22, bellY - s * 0.2, Math.sin(a) * s * 0.22), V(Math.cos(a + 0.4) * s * 0.28, bellY * 0.55, Math.sin(a + 0.4) * s * 0.28), V(Math.cos(a) * s * 0.3, 0.0, Math.sin(a) * s * 0.3)], s * 0.035, s * 0.015)));
    out.push(...around(7, (a) => low(c.accent, [Math.cos(a) * s * 0.3, s * 0.01, Math.sin(a) * s * 0.3], [s * 0.05, s * 0.04, s * 0.05])));
    const head = V(0, bellY + s * 0.15, 0);
    return { parts: out, back: topLine(V(0, bellY - s * 0.22, 0), s * 0.3, s * 0.46, 3, -0.4, 0.4), head: { at: V(0, bellY + s * 0.2, 0), r: s * 0.15 }, eyes: [-1, 1].map((z) => ({ at: V(s * 0.32, bellY - s * 0.02, z * s * 0.12), r: s * 0.05 })) };
  },
  wisp(P) {
    const { s, c } = P, y = s * 0.8, out = [glow(ball(c.glow, [0, y, 0], [s * 0.4, s * 0.4, s * 0.4])), wet(ball(c.body, [0, y, 0], [s * 0.6, s * 0.6, s * 0.6]))];
    const trail = [V(0, y - s * 0.2, 0), V(-s * 0.15, y * 0.6, s * 0.1), V(-s * 0.1, y * 0.3, -s * 0.12), V(-s * 0.2, 0.0, 0)];
    out.push(...chain(c.glow, trail, s * 0.12, s * 0.04).map(glow), glow(low(c.glow, [-s * 0.2, s * 0.02, 0], [s * 0.1, s * 0.05, s * 0.1])));
    out.push(...around(3, (a) => [seg(c.accent, V(0, y, 0), V(Math.cos(a) * s * 0.45, y + Math.sin(a * 2) * s * 0.15, Math.sin(a) * s * 0.45), s * 0.012, 'stick'), glow(gem(c.accent, [Math.cos(a) * s * 0.45, y + Math.sin(a * 2) * s * 0.15, Math.sin(a) * s * 0.45], [s * 0.08, s * 0.1, s * 0.08]))]).flat());
    return { parts: out, back: topLine(V(0, y, 0), s * 0.2, s * 0.3, 3, -0.5, 0.5), head: { at: V(0, y + s * 0.1, 0), r: s * 0.2 }, eyes: [-1, 1].map((z) => ({ at: V(s * 0.27, y + s * 0.05, z * s * 0.09), r: s * 0.05 })) };
  },
  bat(P) {
    const { s, c } = P, y = s * 0.45, body = V(0, y, 0), out = [ball(c.body, A(body), [s * 0.4, s * 0.5, s * 0.38])];
    for (const z of [-1, 1]) {
      out.push(seg(c.dark, V(0, y - s * 0.2, z * s * 0.08), V(0, 0.0, z * s * 0.1), s * 0.02, 'stick'), low(c.dark, [0, s * 0.01, z * s * 0.1], [s * 0.08, s * 0.03, s * 0.06]));
      const sh = V(0, y + s * 0.12, z * s * 0.15), tip = V(-s * 0.05, y + s * 0.45, z * s * 0.75), low_ = V(-s * 0.05, y - s * 0.15, z * s * 0.55);
      out.push(seg(c.dark, sh, tip, s * 0.025), seg(c.dark, tip, low_, s * 0.02), leafy({ ...box(c.accent, [-s * 0.03, y + s * 0.12, z * s * 0.45], [s * 0.02, s * 0.45, s * 0.6]), rot: [z * 0.35, 0, 0] }));
    }
    const hr = s * 0.24, head = V(s * 0.05, y + s * 0.3, 0);
    out.push(ball(c.body, A(head), [hr, hr * 0.9, hr]), ...[-1, 1].map((z) => cone(c.accent, [head.x - hr * 0.1, head.y + hr * 0.55, z * hr * 0.3], [hr * 0.3, hr * 0.7, hr * 0.15], [z * 0.3, 0, 0])), cone('#f4f4f4', [head.x + hr * 0.45, head.y - hr * 0.3, hr * 0.12], [hr * 0.08, hr * 0.2, hr * 0.08], [Math.PI, 0, 0]));
    return { parts: out, back: [V(-s * 0.18, y + s * 0.05, 0), V(-s * 0.15, y + s * 0.15, 0)], head: { at: head, r: hr * 0.5 }, eyes: eyes(head, hr * 0.5, 0.75, 0.15, 0.5) };
  },
  plant(P) {
    const { s, c, o = {} } = P, y = s * 0.5, out = [];
    if (o.cactus) out.push(oct(c.body, [0, s * 0.45, 0], [s * 0.5, s * 0.9, s * 0.5]), dome(c.body, [0, s * 0.9, 0], [s * 0.5, s * 0.2, s * 0.5]), ...[-1, 1].flatMap((z) => chain(c.body, [V(0, s * 0.45, z * s * 0.2), V(0, s * 0.5, z * s * 0.45), V(0, s * 0.75, z * s * 0.5)], s * 0.1, s * 0.09)),
      ...each(12, (i) => cone('#f4ecd8', [Math.cos(i * 1.7) * s * 0.24, s * (0.15 + (i % 6) * 0.13), Math.sin(i * 1.7) * s * 0.24], [s * 0.03, s * 0.1, s * 0.03], [Math.sin(i * 1.7) * 1.4, 0, -Math.cos(i * 1.7) * 1.4])), ...[-1, 1].map((z) => low(c.dark, [s * 0.1, 0.01, z * s * 0.2], [s * 0.3, s * 0.08, s * 0.15])));
    else { out.push(ball(c.body, [0, y, 0], [s * 0.7, s * 0.65, s * 0.7]), ...around(5, (a) => chain(c.dark, [V(Math.cos(a) * s * 0.15, y - s * 0.2, Math.sin(a) * s * 0.15), V(Math.cos(a) * s * 0.35, s * 0.15, Math.sin(a) * s * 0.35), V(Math.cos(a) * s * 0.45, 0, Math.sin(a) * s * 0.45)], s * 0.05, s * 0.025)),
      ...around(6, (a) => leafy(seg(c.accent, V(Math.cos(a) * s * 0.2, y + s * 0.2, Math.sin(a) * s * 0.2), V(Math.cos(a) * s * 0.55, y + s * 0.5, Math.sin(a) * s * 0.55), s * 0.08, 'gem'))), box(c.dark, [s * 0.34, y - s * 0.05, 0], [s * 0.04, s * 0.06, s * 0.3])); }
    const head = V(0, o.cactus ? s * 0.7 : y, 0);
    return { parts: out, back: topLine(V(0, o.cactus ? s * 0.6 : y, 0), s * 0.25, o.cactus ? s * 0.4 : s * 0.33, 3, -0.6, 0.6), head: { at: V(0, o.cactus ? s * 0.95 : y + s * 0.3, 0), r: s * 0.12 }, eyes: [-1, 1].map((z) => ({ at: V(o.cactus ? s * 0.25 : s * 0.33, head.y + s * 0.08, z * s * 0.12), r: s * 0.06 })) };
  },
  fish(P) {
    const { s, c } = P, y = s * 0.245, body = V(0, y, 0), out = [ball(c.body, A(body), [s, s * 0.5, s * 0.35]), ball(c.belly, [s * 0.05, y - s * 0.1, 0], [s * 0.8, s * 0.3, s * 0.3])];
    out.push(...[-1, 1].map((z) => leafy({ ...box(c.accent, [s * 0.1, y * 0.45, z * s * 0.2], [s * 0.22, y * 0.95, s * 0.03]), rot: [z * 0.4, 0, 0.3] })), leafy({ ...box(c.accent, [-s * 0.6, y + s * 0.05, 0], [s * 0.3, s * 0.45, s * 0.03]), rot: [0, 0, 0.2] }), leafy({ ...box(c.accent, [-s * 0.05, y + s * 0.3, 0], [s * 0.4, s * 0.15, s * 0.02]), rot: [0, 0, -0.2] }));
    const hr = s * 0.2, head = V(s * 0.35, y + s * 0.05, 0);
    out.push(box(c.dark, [s * 0.47, y - s * 0.07, 0], [s * 0.05, s * 0.04, s * 0.2]), ...chain(c.dark, [V(s * 0.3, y + s * 0.15, 0), V(s * 0.5, y + s * 0.5, 0), V(s * 0.75, y + s * 0.45, 0)], s * 0.015), glow(ball(c.glow, [s * 0.78, y + s * 0.42, 0], [s * 0.12, s * 0.12, s * 0.12])));
    return { parts: out, back: topLine(body, s * 0.45, s * 0.24, 4, -0.6, 0.3), head: { at: head, r: hr * 0.5 }, eyes: eyes(head, hr * 0.6, 0.4, 0.3, 0.9, 0.3) };
  },
  snail(P) {
    const { s, c } = P, out = [ball(c.body, [s * 0.1, s * 0.1, 0], [s * 1.1, s * 0.22, s * 0.4]), ball(c.accent, [-s * 0.08, s * 0.42, 0], [s * 0.6, s * 0.6, s * 0.42]), ball(mix(c.accent, '#ffffff', 0.25), [-s * 0.02, s * 0.48, 0], [s * 0.35, s * 0.35, s * 0.44]), ball(c.accent, [s * 0.02, s * 0.52, 0], [s * 0.16, s * 0.16, s * 0.45])];
    const head = V(s * 0.55, s * 0.18, 0);
    out.push(ball(c.body, A(head), [s * 0.25, s * 0.22, s * 0.25]), ...[-1, 1].map((z) => seg(c.body, V(head.x, head.y + s * 0.05, z * s * 0.05), V(head.x + s * 0.05, head.y + s * 0.3, z * s * 0.1), s * 0.02, 'stick')));
    return { parts: out, back: topLine(V(-s * 0.08, s * 0.42, 0), s * 0.25, s * 0.3, 4, -0.7, 0.7), head: { at: head, r: s * 0.1 }, eyes: [-1, 1].map((z) => ({ at: V(head.x + s * 0.05, head.y + s * 0.32, z * s * 0.1), r: s * 0.035 })) };
  },
  insect(P) {
    const { s, c, o = {} } = P, y = s * 0.25, body = V(-s * 0.05, y, 0), out = [ball(c.body, A(body), [s * 0.75, s * 0.32, s * 0.55]), ball(c.dark, [-s * 0.05, y - s * 0.08, 0], [s * 0.7, s * 0.15, s * 0.5]), ball(c.accent, [s * 0.35, y - s * 0.02, 0], [s * 0.25, s * 0.2, s * 0.25])];
    for (const z of [-1, 1]) for (let i = 0; i < 3; i++) { const x = -s * 0.2 + i * s * 0.18; out.push(...chain(c.dark, [V(x, y - s * 0.05, z * s * 0.2), V(x, y + s * 0.05, z * s * 0.4), V(x + s * 0.03, 0, z * s * 0.5)], s * 0.035, s * 0.02)); }
    if (o.horn) out.push(cone(c.accent, [s * 0.5, y + s * 0.12, 0], [s * 0.08, s * 0.3, s * 0.08], [0, 0, -0.8]));
    out.push(...[-1, 1].map((z) => seg(c.dark, V(s * 0.45, y + s * 0.03, z * s * 0.06), V(s * 0.65, y + s * 0.2, z * s * 0.18), s * 0.01, 'stick')));
    const head = V(s * 0.35, y, 0);
    return { parts: out, back: topLine(body, s * 0.35, s * 0.16, 5, -0.7, 0.6), head: { at: head, r: s * 0.12 }, eyes: eyes(head, s * 0.12, 0.8, 0.3, 0.7) };
  },
  mushroom(P) {
    const { s, c } = P, out = [cyl(c.belly, [0, s * 0.35, 0], [s * 0.4, s * 0.5, s * 0.4]), dome(c.body, [0, s * 0.68, 0], [s, s * 0.45, s]), ...each(5, (i) => ball('#f4ecd8', [Math.cos(i * 1.3) * s * 0.28, s * 0.71 + (i % 2) * s * 0.02, Math.sin(i * 1.3) * s * 0.28], [s * 0.12, s * 0.08, s * 0.12]))];
    for (const z of [-1, 1]) out.push(...leg(c.dark, V(0, s * 0.15, z * s * 0.1), V(s * 0.02, 0, z * s * 0.14), s * 0.06));
    for (const z of [-1, 1]) out.push(seg(c.belly, V(0, s * 0.4, z * s * 0.18), V(s * 0.1, s * 0.25, z * s * 0.3), s * 0.04));
    const head = V(s * 0.12, s * 0.45, 0);
    return { parts: out, back: topLine(V(0, s * 0.455, 0), s * 0.4, s * 0.4, 5, -0.4, 0.4), head: { at: V(0, s * 0.86, 0), r: s * 0.12 }, eyes: [-1, 1].map((z) => ({ at: V(s * 0.2, s * 0.42, z * s * 0.08), r: s * 0.045 })) };
  },
  imp(P) {
    const { s, c } = P, h = s, out = [];
    for (const z of [-1, 1]) out.push(...leg(c.dark, V(0, h * 0.4, z * h * 0.08), V(h * 0.02, 0, z * h * 0.1), h * 0.04));
    out.push(ball(c.body, [0, h * 0.5, 0], [h * 0.3, h * 0.35, h * 0.3]), ball(c.belly, [h * 0.06, h * 0.48, 0], [h * 0.2, h * 0.25, h * 0.22]));
    const head = V(h * 0.02, h * 0.78, 0);
    out.push(ball(c.body, A(head), [h * 0.26, h * 0.24, h * 0.24]), ...[-1, 1].map((z) => cone(c.accent, [head.x, head.y + h * 0.05, z * h * 0.15], [h * 0.06, h * 0.2, h * 0.05], [z * 1.2, 0, 0])));
    for (const z of [-1, 1]) out.push(...chain(c.body, [V(0, h * 0.6, z * h * 0.13), V(h * 0.05, h * 0.45, z * h * 0.22), V(h * 0.12, h * 0.38, z * h * 0.24)], h * 0.03, h * 0.025));
    out.push(...chain(c.dark, [V(-h * 0.12, h * 0.42, 0), V(-h * 0.3, h * 0.3, 0), V(-h * 0.38, h * 0.45, 0)], h * 0.025, h * 0.015), cone(c.accent, [-h * 0.39, h * 0.5, 0], [h * 0.06, h * 0.1, h * 0.03]));
    return { parts: out, back: [V(-h * 0.1, h * 0.62, 0), V(-h * 0.08, h * 0.52, -h * 0.08), V(-h * 0.08, h * 0.52, h * 0.08)], head: { at: head, r: h * 0.12 }, eyes: eyes(head, h * 0.12, 0.85, 0.2, 0.45, 0.25) };
  },
};

// Form modifiers. kind: base | shared | kindred | feral; tier: 0..2 (1 = Lv30, 2 = Lv60).
export function decorate(rig, P, form) {
  const { s, c } = P, out = [], { back, head, eyes: eyeList } = rig, sz = (k) => s * k;
  const glowC = form.kind === 'feral' ? P.feralGlow ?? '#ff7a66' : form.kind === 'kindred' ? P.kindGlow ?? '#86ff98' : c.glow;
  // Eyes: dark on the base form, glowing on evolved forms.
  for (const e of eyeList) out.push(form.kind === 'base' ? ball('#1a1410', A(e.at), [e.r * 2, e.r * 2, e.r * 2]) : glow(ball(glowC, A(e.at), [e.r * 2, e.r * 2, e.r * 2])));
  if (form.kind === 'shared' || form.tier >= 1) back.forEach((p, i) => i % 2 === 0 && out.push(glow(ball(c.glow, [p.x, p.y - sz(0.01), p.z], [sz(0.07), sz(0.05), sz(0.07)]))));
  if (form.kind === 'kindred') {
    back.forEach((p, i) => { out.push(leafy({ ...gem(i % 2 ? '#7ac86a' : '#9ae07a', [p.x, p.y + sz(0.06), p.z], [sz(0.12), sz(0.18), sz(0.04)]), rot: [0, i, (i % 2 ? 0.4 : -0.4)] })); if (i % 2) out.push(ball(P.flower ?? '#ff9ad8', [p.x, p.y + sz(0.04), p.z + sz(0.04)], [sz(0.07), sz(0.07), sz(0.07)])); });
    if (form.tier >= 2) out.push(...around(6, (a) => glow(gem(glowC, [head.at.x + Math.cos(a) * head.r * 0.6, head.at.y + head.r * 0.7, head.at.z + Math.sin(a) * head.r * 0.6], [head.r * 0.3, head.r * 0.6, head.r * 0.3]))), oct(c.accent, [head.at.x, head.at.y + head.r * 0.5, head.at.z], [head.r * 1.5, head.r * 0.2, head.r * 1.5]));
  }
  if (form.kind === 'feral') {
    back.forEach((p, i) => out.push(cone(i % 2 ? c.dark : mix(c.dark, '#ffffff', 0.15), [p.x, p.y + sz(0.06 + form.tier * 0.04), p.z], [sz(0.07 + form.tier * 0.03), sz(0.18 + form.tier * 0.1), sz(0.07 + form.tier * 0.03)], [0, 0, 0.35])));
    if (form.tier >= 2) {
      out.push(...[-1, 1].map((z) => chain(c.dark, [V(head.at.x - head.r * 0.2, head.at.y + head.r * 0.6, head.at.z + z * head.r * 0.5), V(head.at.x - head.r * 0.9, head.at.y + head.r * 1.6, head.at.z + z * head.r * 1.0), V(head.at.x - head.r * 0.4, head.at.y + head.r * 2.4, head.at.z + z * head.r * 1.3)], head.r * 0.3, head.r * 0.08)).flat());
      back.forEach((p, i) => i % 2 === 1 && out.push(box(mix(c.dark, '#000000', 0.2), [p.x, p.y - sz(0.01), p.z], [sz(0.16), sz(0.05), sz(0.2)], [0, 0, 0.1])));
    }
  }
  if (form.kind === 'shared') out.push(...back.slice(0, 2).map((p) => box(c.accent, [p.x, p.y, p.z], [sz(0.12), sz(0.03), sz(0.14)])));
  return out;
}
