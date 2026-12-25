// node --test tests/     Drawn faces and made-up movements. No camera, no recording and no download.
import assert from "node:assert/strict";
import { test } from "node:test";
import { even, Lips, shape, SIZE, turned, Turns, warp } from "../src/lips.js";

/** A face as MediaPipe would give it: `mouth` is { open, wide, out } in distances between the eyes. */
function face({ open = 0, wide = 0.55, out = 0 } = {}, { x = 0.5, y = 0.5, size = 0.12, turn = 0, tilt = 0, aspect = 16 / 9 } = {}) {
	const p = {};
	const put = (i, a, b, c = 0) => { p[i] = [a, b, c]; };
	put(33, -0.5, 0); put(263, 0.5, 0); put(10, 0, -1); put(168, 0, -0.1, -0.1); put(1, 0, 0.5, -0.4); put(152, 0, 1.5 + open * 0.8); put(234, -0.85, 0.2, 0.6); put(454, 0.85, 0.2, 0.6);
	const lip = (i, k, top) => put(i, k * wide * 0.5, 0.9 + (top ? -0.5 : 0.5) * open * (1 - k * k * 0.7), -out * (1 - k * k));
	for (const [a, b, k] of [[81, 178, -0.5], [82, 87, -0.25], [13, 14, 0], [312, 317, 0.25], [311, 402, 0.5]]) lip(a, k, true), lip(b, k, false);
	put(78, -wide * 0.42, 0.9); put(308, wide * 0.42, 0.9); put(61, -wide / 2, 0.9); put(291, wide / 2, 0.9);
	put(0, 0, 0.9 - open / 2 - 0.1, -out); put(17, 0, 0.9 + open / 2 + 0.13, -out);
	const [ct, st, cr, sr] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)], points = Array.from({ length: 478 }, () => ({ x, y, z: 0 }));
	for (const [i, [a, b, c]] of Object.entries(p)) {
		const u = a * ct + c * st, w = -a * st + c * ct; // Turned to the side, then tilted.
		points[i] = { x: x + (u * cr - b * sr) * size / aspect, y: y + (u * sr + b * cr) * size, z: w * size / aspect };
	}
	return points;
}
const near = (a, b, by) => a.every((v, i) => Math.abs(v - b[i]) < by);

test("the same mouth gives the same numbers wherever the head is", () => {
	const mouth = { open: 0.3, wide: 0.5, out: 0.1 }, straight = shape(face(mouth), 16 / 9);
	assert.equal(straight.length, SIZE);
	assert.ok(near(shape(face(mouth, { x: 0.3, y: 0.7, size: 0.2 }), 16 / 9), straight, 1e-4), "nearer and elsewhere");
	assert.ok(near(shape(face(mouth, { tilt: 0.35 }), 16 / 9), straight, 1e-4), "tilted");
	assert.ok(near(shape(face(mouth, { turn: 0.3 }), 16 / 9), straight, 0.02), "turned a little");
	assert.ok(near(shape(face(mouth, { aspect: 3 / 4 }), 3 / 4), straight, 1e-4), "on a phone held upright");
	assert.ok(!near(shape(face({ ...mouth, open: 0.1 }), 16 / 9), straight, 0.05), "another mouth differs");
	assert.ok(turned(face(mouth), 16 / 9) < 0.05 && turned(face(mouth, { turn: 0.8 }), 16 / 9) > 0.3);
});

test("pictures are spaced evenly whatever the camera does", () => {
	const ramp = (times) => times.map((t) => ({ t, f: Float32Array.of(t / 1000, 1) }));
	const a = even(ramp(Array.from({ length: 31 }, (_, k) => k * 33.3))), b = even(ramp([0, 90, 130, 300, 333, 480, 700, 760, 999]));
	assert.equal(a.length, 26);
	assert.equal(b.length, 26);
	assert.ok(a.slice(1, -1).every((f, k) => Math.abs(f[0] - (k + 1) / 25) < 0.005) && b.slice(1, -1).every((f, k) => Math.abs(f[0] - (k + 1) / 25) < 0.005));
});

// Phrases as movements: [when (0 to 1), open, wide, out]. Said again they are longer or shorter, bigger or smaller, and noisy.
const PHRASES = {
	"play music": [[0, 0, 0.55, 0], [0.12, 0, 0.55, 0], [0.3, 0.3, 0.62, 0], [0.45, 0.02, 0.56, 0], [0.6, 0.08, 0.42, 0.14], [0.8, 0.12, 0.6, 0.02], [1, 0, 0.55, 0]],
	"what time is it": [[0, 0, 0.4, 0.12], [0.15, 0.25, 0.5, 0.02], [0.35, 0.36, 0.58, 0], [0.5, 0, 0.55, 0], [0.7, 0.12, 0.6, 0], [1, 0.06, 0.58, 0]],
	"good morning": [[0, 0.08, 0.42, 0.12], [0.25, 0.05, 0.5, 0.04], [0.38, 0, 0.55, 0], [0.55, 0.28, 0.42, 0.14], [0.75, 0.05, 0.56, 0], [1, 0.05, 0.58, 0]],
	"volume up": [[0, 0.02, 0.56, 0], [0.2, 0.26, 0.5, 0.05], [0.42, 0.06, 0.42, 0.15], [0.6, 0, 0.55, 0], [0.8, 0.28, 0.56, 0], [1, 0, 0.55, 0]],
};
let seed = 7;
const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, about = (v, by) => v * (1 + (chance() * 2 - 1) * by);
function mouthed(points, { ms = 1100, noise = 0.004, before = 900, after = 900, fps = 30, strong = 1 } = {}, clock = 0) {
	const long = about(ms, 0.18), big = strong * about(1, 0.15), out = [], step = 1000 / fps;
	for (let t = 0; t < before + long + after; t += step) {
		const at = (t - before) / long; let m = [0, 0, 0.55, 0];
		if (at >= 0 && at <= 1) { const k = Math.max(1, points.findIndex((p) => p[0] >= at)), a = points[k - 1], b = points[k], w = (at - a[0]) / (b[0] - a[0] || 1); m = a.map((v, i) => v + (b[i] - v) * w); }
		const j = () => (chance() * 2 - 1) * noise;
		out.push({ t: clock + t, f: shape(face({ open: Math.max(0, m[1] * big + j()), wide: 0.55 + (m[2] - 0.55) * big + j(), out: m[3] * big + j() }, { size: 0.12 }), 16 / 9) });
	}
	return out;
}
function find(frames, turns = new Turns()) {
	const got = [];
	for (const { t, f } of frames) if (turns.see(t, f) === "done") got.push(turns.phrase);
	return got;
}

test("each phrase is found once, from its beginning to its end", () => {
	for (const [name, points] of Object.entries(PHRASES)) for (const fps of [5.4, 6, 6.9, 8, 15, 24, 30, 60]) {
		const frames = mouthed(points, { fps }), got = find(frames);
		assert.equal(got.length, 1, `${name} at ${fps} pictures a second`);
		const [from, to] = [got[0].frames[0].t, got[0].frames.at(-1).t], end = frames.at(-1).t - 900;
		const by = fps < 15 ? 420 : 260; // With few pictures the edges are rougher.
		assert.ok(from <= (fps < 15 ? 1100 : 1000) && from >= 480 && Math.abs(to - end) < by, `${name} at ${fps}: ${from} to ${to}, but it was 900 to ${end}`);
	}
});

test("a resting mouth, a twitch and a missing face give nothing", () => {
	assert.equal(find(mouthed(PHRASES["play music"], { before: 4000, after: 0, ms: 1 })).length, 0);
	assert.equal(find(mouthed([[0, 0, 0.55, 0], [0.5, 0.06, 0.55, 0], [1, 0, 0.55, 0]], { ms: 110 })).length, 0, "a twitch");
	const turns = new Turns(), frames = mouthed(PHRASES["good morning"]);
	assert.equal(find(frames.map((x, k) => (k > 38 && k < 62 ? { ...x, f: null } : x)), turns).length, 0, "the face left in the middle");
	const later = frames.map((x) => ({ ...x, t: x.t + 9000 }));
	assert.equal(find(later, turns).length, 1, "and it goes on afterwards");
});

test("a phrase is told once, even if the face is lost right after it", () => {
	const turns = new Turns(), frames = mouthed(PHRASES["play music"]);
	let told = 0, last = 0;
	for (const { t, f } of frames) { last = t; if (turns.see(t, f) === "done") { told++; break; } }
	for (let k = 1; k <= 20; k++) told += turns.see(last + k * 33, null) === "done";
	assert.equal(told, 1);
	assert.equal(find(mouthed(PHRASES["good morning"], {}, last + 800), turns).length, 1, "and the next one is told, too");
});

test("a short stop of the camera does not cut a phrase in two", () => {
	const frames = mouthed(PHRASES["what time is it"], { ms: 1500 }), got = find(frames.filter(({ t }) => t < 1450 || t > 2000));
	assert.equal(got.length, 1);
	const whole = find(frames)[0], share = got[0].frames.length / whole.frames.length;
	assert.ok(share > 0.5 && got[0].frames.at(-1).f.every((v, d) => Math.abs(v - whole.frames.at(-1).f[d]) < 0.03), "it goes on after the gap, to the same end");
});

test("a moving mouth is not taken for the resting one", () => {
	const turns = new Turns(), talk = mouthed(PHRASES["play music"], { before: 0, after: 0, ms: 1500 });
	for (const { t, f } of talk) assert.equal(turns.see(t, f), "settle");
});

test("two phrases after each other are two", () => {
	const a = mouthed(PHRASES["play music"]), b = mouthed(PHRASES["what time is it"], {}, a.at(-1).t + 33);
	assert.equal(find([...a, ...b]).length, 2);
});

const taught = (names, times = 3) => {
	const lips = new Lips();
	for (let k = 0; k < times; k++) for (const n of names) lips.add(n, find(mouthed(PHRASES[n]))[0]);
	return lips;
};

test("three examples each are enough to tell four phrases apart", () => {
	const names = Object.keys(PHRASES), lips = taught(names);
	let right = 0, all = 0;
	for (let k = 0; k < 8; k++) for (const n of names) { const r = lips.which(find(mouthed(PHRASES[n]))[0]); all++; right += r.name === n; assert.ok(Math.abs(r.all.reduce((t, x) => t + x.p, 0) - 1) < 1e-9); }
	assert.ok(right >= all * 0.9, `${right} of ${all}`);
	const { right: held, tries, alike } = lips.report();
	assert.deepEqual([tries, held >= 11, alike], [12, true, []]);
});

test("a taught phrase is not turned away because its examples happened to be very alike", () => {
	const names = Object.keys(PHRASES);
	let away = 0;
	for (let k = 0; k < 40; k++) { const lips = taught(names); for (const n of names) away += lips.which(find(mouthed(PHRASES[n]))[0]).name !== n; }
	assert.ok(away <= 2, `${away} of 160`);
});

test("something else is not taken for one of them", () => {
	const lips = taught(["play music", "good morning", "volume up"]);
	const other = [[0, 0.3, 0.7, 0], [0.2, 0.02, 0.35, 0.2], [0.4, 0.34, 0.7, 0], [0.6, 0.02, 0.35, 0.2], [0.8, 0.34, 0.7, 0], [1, 0.02, 0.35, 0.2]];
	let taken = 0;
	for (let k = 0; k < 10; k++) taken += lips.which(find(mouthed(other, { ms: 1700 }))[0]).name !== null;
	assert.ok(taken <= 1, `${taken} of 10`);
});

test("strong and weak mouthing are the same phrase, and it is seldom sure of something else", () => {
	const names = Object.keys(PHRASES), lips = taught(names), sure = {};
	for (const strong of [0.65, 1, 1.4]) for (const n of names) for (let k = 0; k < 5; k++) {
		const r = lips.which(find(mouthed(PHRASES[n], { strong }))[0]);
		assert.equal(r.all[0].name, n, `${n} mouthed at ${strong} of its strength`);
		sure[strong] = (sure[strong] || 0) + r.sure;
	}
	assert.ok(sure[1] >= 14, `sure of ${JSON.stringify(sure)}, 20 of each`);
	const some = taught(names.slice(0, 3));
	let wrong = 0;
	for (let k = 0; k < 20; k++) wrong += some.which(find(mouthed(PHRASES[names[3]]))[0]).sure;
	assert.ok(wrong <= 4, `sure of ${wrong} of 20 that it was never taught`);
});

test("one wrong example among good ones is pointed out, and can be taken out", () => {
	const names = ["play music", "good morning", "volume up"], good = taught(names);
	assert.equal(good.odd(), -1, "nothing is wrong with these");
	const lips = taught(names, 2);
	lips.add("good morning", find(mouthed(PHRASES["good morning"]))[0]);
	lips.add("play music", find(mouthed(PHRASES["volume up"]))[0]); // The visitor mouthed another phrase than the one shown.
	lips.add("volume up", find(mouthed(PHRASES["volume up"]))[0]);
	assert.equal(lips.odd(), 7);
	assert.equal(lips.drop(7), "play music");
	assert.deepEqual([lips.examples.length, lips.odd(), lips.drop(99)], [8, -1, undefined]);
	assert.equal(taught(["play music"]).odd(), -1, "one phrase alone has nothing to be mistaken for");
});

test("phrases that look the same are named as look-alikes", () => {
	const lips = new Lips(), names = ["olive juice", "I love you", "play music"], same = PHRASES["what time is it"];
	for (let k = 0; k < 3; k++) for (const n of names) lips.add(n, find(mouthed(n === "play music" ? PHRASES[n] : same))[0]);
	assert.deepEqual(lips.report().alike.map((x) => [...x].sort()), [["I love you", "olive juice"]]);
});

test("the last example can be taken back, and one phrase alone works", () => {
	const lips = taught(["play music"], 2);
	assert.equal(lips.which(find(mouthed(PHRASES["play music"]))[0]).all.length, 1);
	assert.equal(lips.undo(), "play music");
	assert.equal(lips.examples.length, 1);
	lips.clear();
	assert.deepEqual([lips.names, lips.undo()], [[], undefined]);
});

test("time warping: a movement is nearer to its slower self than to another", () => {
	const lips = new Lips(), [a, slow, b] = [["play music", 800], ["play music", 1300], ["volume up", 800]].map(([n, ms]) => Lips.ready(find(mouthed(PHRASES[n], { ms, noise: 0 }))[0]));
	const weight = new Float64Array(SIZE).fill(1);
	assert.ok(warp(a, slow, weight) < warp(a, b, weight));
	assert.ok(Math.abs(warp(a, b, weight) - warp(b, a, weight)) < 0.02, "about the same both ways");
	assert.equal(warp(a, a, weight), 0);
	assert.equal(lips.names.length, 0);
});
