// Everything about how lips move, and nothing about the camera or the page. Runs in the browser and in Node (see tests/).
//
//   shape(points, aspect, blend)   one picture  -> 26 numbers that describe the mouth, whatever way the head is turned
//   new Turns(...)                 many pictures -> where one silent phrase starts and ends
//   new Lips()                     a few examples of each phrase -> which phrase a new one is, or none of them

// MediaPipe's numbers for the points that are used. "Upper" and "lower" pairs run from the right corner to the left one.
const EYE_R = 33, EYE_L = 263, BROW = 10, NOSE = 168, CHIN = 152, CORNER_R = 61, CORNER_L = 291, INNER_R = 78, INNER_L = 308;
const TOP = 0, UNDER_TOP = 13, OVER_BOTTOM = 14, BOTTOM = 17;
const GAPS = [[81, 178], [82, 87], [13, 14], [312, 317], [311, 402]];
/** The lips' outer and inner edge, in drawing order. */
export const OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
export const INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

// MediaPipe also guesses how much each face muscle works. These are the ones that shape the mouth; left and right are averaged.
const MUSCLES = [
	["jawOpen"], ["mouthClose"], ["mouthFunnel"], ["mouthPucker"], ["mouthRollLower"], ["mouthRollUpper"], ["mouthShrugLower"], ["mouthShrugUpper"],
	["mouthPressLeft", "mouthPressRight"], ["mouthLowerDownLeft", "mouthLowerDownRight"], ["mouthUpperUpLeft", "mouthUpperUpRight"],
	["mouthSmileLeft", "mouthSmileRight"], ["mouthStretchLeft", "mouthStretchRight"], ["jawForward"],
];
const MEASURES = 12;
/** How many numbers describe one picture. */
export const SIZE = MEASURES + MUSCLES.length;
export const RATE = 25; // Pictures a second after resampling, so that every camera gives the same.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** The mouth in one picture. Lengths are in distances between the eyes, seen as if the person looked straight ahead. */
export function shape(points, aspect = 1, blend = {}) {
	const at = (i) => [points[i].x * aspect, points[i].y, points[i].z * aspect];
	const right = at(EYE_R), left = at(EYE_L), eyes = mid(right, left), size = Math.hypot(...sub(left, right)) || 1e-6;
	const across = unit(sub(left, right)), up = sub(at(BROW), at(NOSE));
	const down = unit(sub([0, 0, 0], sub(up, across.map((v) => v * dot(up, across))))), out = cross(across, down);
	const local = (i) => { const d = sub(at(i), eyes); return [dot(d, across) / size, dot(d, down) / size, dot(d, out) / size]; };
	const p = Object.fromEntries([...new Set([TOP, UNDER_TOP, OVER_BOTTOM, BOTTOM, CHIN, CORNER_R, CORNER_L, INNER_R, INNER_L, ...GAPS.flat()])].map((i) => [i, local(i)]));
	const wide = (a, b) => Math.hypot(...sub(p[a], p[b])), high = (a, b) => p[b][1] - p[a][1];
	const gap = GAPS.map(([a, b]) => high(a, b)), corners = (p[CORNER_R][1] + p[CORNER_L][1]) / 2;
	const measures = [
		gap[2], (gap[1] + gap[3]) / 2, (gap[0] + gap[4]) / 2, // How far open: in the middle, beside it, near the corners.
		wide(INNER_R, INNER_L), wide(CORNER_R, CORNER_L), // How wide.
		p[TOP][1], p[BOTTOM][1], p[CHIN][1], // Where the upper lip, the lower lip and the chin are.
		high(TOP, UNDER_TOP), high(OVER_BOTTOM, BOTTOM), // How thick each lip looks. Pressed or bitten lips look thin.
		corners - (p[UNDER_TOP][1] + p[OVER_BOTTOM][1]) / 2, // Corners up or down.
		(p[TOP][2] + p[UNDER_TOP][2] + p[OVER_BOTTOM][2] + p[BOTTOM][2]) / 4 - (p[CORNER_R][2] + p[CORNER_L][2]) / 2, // Pushed forward.
	];
	return Float32Array.from([...measures, ...MUSCLES.map((names) => names.reduce((t, n) => t + (blend[n] || 0), 0) / names.length)]);
}

/** How far the head is turned to the side, about 0 when straight and 1 when fully in profile. */
export function turned(points, aspect = 1) {
	const nose = points[1].x * aspect, a = points[234].x * aspect, b = points[454].x * aspect;
	return Math.abs((nose - a) / (b - a || 1e-6) - 0.5) * 2;
}

/** [{ t (ms), f }] -> evenly spaced pictures, lightly smoothed. */
export function even(frames, rate = RATE) {
	if (frames.length < 2) return frames.map((x) => x.f);
	const step = 1000 / rate, first = frames[0].t, count = Math.max(2, Math.round((frames.at(-1).t - first) / step) + 1), out = [];
	for (let k = 0, j = 0; k < count; k++) {
		const t = first + k * step;
		while (j < frames.length - 2 && frames[j + 1].t < t) j++;
		const a = frames[j], b = frames[j + 1], w = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1)));
		out.push(a.f.map((v, d) => v + (b.f[d] - v) * w));
	}
	return out.map((f, k) => { const a = out[Math.max(0, k - 1)], b = out[Math.min(count - 1, k + 1)]; return f.map((v, d) => (a[d] + 2 * v + b[d]) / 4); });
}

const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };

// The numbers that show movement best, and the least change that counts, in distances between the eyes (the last two in
// parts of MediaPipe's 0 to 1). A person's own flicker at rest raises these limits, never lowers them.
const WATCH = [[0, 0.03], [3, 0.045], [4, 0.045], [6, 0.03], [8, 0.018], [9, 0.022], [MEASURES + 2, 0.12], [MEASURES + 3, 0.16]];

/**
 * Finds one silent phrase after the other. Feed it every picture with `see`. It answers with what it is waiting for:
 * "settle" (relax the mouth), "ready", "moving", and once with "done", when `phrase` holds the pictures of it.
 */
export class Turns {
	constructor({ quiet = 480, settle = 700, least = 240, most = 4500 } = {}) {
		Object.assign(this, { quiet, settle, least, most });
		this.again();
	}

	/** Start over with the resting mouth. `keep` holds on to the limits that were found before. */
	again(keep = false) {
		this.state = "settle";
		this.seen = [];
		this.phrase = null;
		if (!keep) this.limits = null;
	}

	/** The largest change over the newest `ms`, and over three pictures at least, as a share of what counts as movement. */
	swing(ms) {
		const from = this.seen.at(-1).t - ms, some = this.seen.filter((x, k) => x.t >= from || k > this.seen.length - 4);
		if (some.length < 3) return 0;
		return Math.max(...WATCH.map(([d], k) => { const v = some.map((x) => x.f[d]); return (Math.max(...v) - Math.min(...v)) / this.limits[k]; }));
	}

	see(time, f) {
		// A camera that stalls must not look like a mouth at rest, so no gap counts for more than a fifth of a second.
		const t = this.clock = this.clock === undefined ? time : this.clock + Math.min(200, Math.max(0, time - this.before));
		this.before = time;
		if (this.state === "done") this.again(true); // Said once, whatever comes next.
		if (!f) { // No face. What was begun is void.
			if (this.lost === undefined) this.lost = t;
			if (t - this.lost > 400) this.again(true);
			return this.state;
		}
		this.lost = undefined;
		this.seen.push({ t, f });
		if (this.state === "settle") {
			this.seen = this.seen.filter((x) => x.t >= t - this.settle);
			if (t - this.seen[0].t < this.settle * 0.7) return this.state; // With few pictures a second the oldest one is not much older.
			// Twice the flicker of this moment, but a mouth that is moving is not resting.
			const own = WATCH.map(([d, least]) => { const v = this.seen.map((x) => x.f[d]), range = Math.max(...v) - Math.min(...v); return { least, range }; });
			if (own.some(({ least, range }) => range > least * 1.6)) return this.state;
			this.limits = own.map(({ least, range }, k) => Math.max(least, range * 1.8, (this.limits?.[k] || 0) * 0.7));
			this.state = "ready";
		} else if (this.state === "ready") {
			this.seen = this.seen.filter((x) => x.t >= t - 900);
			if (this.swing(200) > 1) {
				this.began = t;
				this.state = "moving";
			}
		} else if (this.state === "moving") {
			const still = this.swing(this.quiet) < 1;
			if (still || t - this.began > this.most) {
				const end = still ? t - this.quiet + 80 : t, start = this.began - 280;
				const body = this.seen.filter((x) => x.t >= start && x.t <= end);
				if (end - this.began < this.least) return this.again(true), this.state; // A twitch or a swallow.
				this.phrase = { frames: body, ms: end - this.began, cut: !still };
				this.state = "done";
			}
		}
		return this.state;
	}
}

/** The way from `a` to `b` when each may be stretched in time: the mean distance along the best path. */
export function warp(a, b, weight, band = TUNE.band) {
	const n = a.shape.length, m = b.shape.length, size = weight.length, room = Math.max(3, Math.ceil(band * Math.max(n, m)));
	let before = new Float64Array(m + 1).fill(Infinity), now = new Float64Array(m + 1);
	before[0] = 0;
	for (let i = 1; i <= n; i++) {
		now.fill(Infinity);
		const centre = (i * m) / n, from = Math.max(1, Math.floor(centre - room)), to = Math.min(m, Math.ceil(centre + room));
		for (let j = from; j <= to; j++) {
			const p = a.shape[i - 1], q = b.shape[j - 1], v = a.speed[i - 1], w = b.speed[j - 1];
			let x = 0, y = 0;
			for (let d = 0; d < size; d++) {
				const s = p[d] - q[d], r = v[d] - w[d];
				x += weight[d] * s * s;
				y += weight[d] * r * r;
			}
			const cost = Math.sqrt(x) + TUNE.speed * Math.sqrt(y);
			now[j] = Math.min(before[j - 1] + 2 * cost, before[j] + cost, now[j - 1] + cost);
		}
		[before, now] = [now, before];
	}
	return before[m] / (n + m);
}

/** Chosen on phrases that one person had mouthed many times inside whole sentences. See README.md. */
export const TUNE = {
	speed: 1, // How much the speed of the lips counts beside their shape.
	length: 0.35, // How much a different length counts.
	nearest: 2, // A phrase is as far away as the mean of its nearest examples.
	band: 0.2, // How far one may run ahead of the other, as a share of the length.
	guessed: 0.5, // How much MediaPipe's guesses about the muscles count. The rest is for what is measured.
};

const least = (d) => (d < MEASURES ? 0.012 : 0.03); // A number that moves less than this is only flicker.
const AHEAD = 1.18; // The next phrase must be this much further away before the page says that it is sure.

/** Learns a few phrases from a few examples each, and says which of them a new one is. */
export class Lips {
	constructor() { this.examples = []; }

	/** `phrase` as Turns gives it. Kept with its place in time, so that the last one can be taken back. */
	add(name, phrase) {
		this.examples.push({ name, ...Lips.ready(phrase) });
		this.fitted = null;
	}

	undo() { this.fitted = null; return this.examples.pop()?.name; }
	clear() { this.examples = []; this.fitted = null; }
	get names() { return [...new Set(this.examples.map((e) => e.name))]; }

	/**
	 * Evenly spaced, and seen from the phrase's own average, since a resting mouth is hard to catch. Big and small mouthing
	 * are brought half way together.
	 */
	static ready({ frames }) {
		const raw = even(frames), last = raw.length - 1, each = (of) => Float32Array.from({ length: SIZE }, (_, d) => of(d));
		const mean = each((d) => raw.reduce((t, f) => t + f[d], 0) / raw.length);
		const size = each((d) => Math.sqrt(Math.max(least(d), Math.sqrt(raw.reduce((t, f) => t + (f[d] - mean[d]) ** 2, 0) / raw.length))));
		const shape = raw.map((f) => f.map((v, d) => (v - mean[d]) / size[d]));
		const speed = shape.map((_, k) => { const a = shape[Math.max(0, k - 2)], b = shape[Math.min(last, k + 2)]; return b.map((v, d) => v - a[d]); });
		return { shape, speed };
	}

	/** Every number counts by how much it moves for this person. */
	fit() {
		if (this.fitted) return this.fitted;
		const spread = new Float64Array(SIZE), all = this.examples.flatMap((e) => e.shape);
		for (const f of all) for (let d = 0; d < SIZE; d++) spread[d] += f[d] * f[d];
		const weight = Float64Array.from(spread, (s, d) => (d < MEASURES ? (1 - TUNE.guessed) / MEASURES : TUNE.guessed / MUSCLES.length) / Math.max(least(d), s / Math.max(1, all.length)));
		this.fitted = { weight };
		// Each example is held against all others, as if it were new. That gives the scale, the limit and the look-alikes.
		const tries = this.examples.map((e, i) => ({ name: e.name, far: this.far(e, i) })).filter((x) => x.far.some((c) => c.name === x.name) && x.far.length > 1);
		const own = tries.map((x) => x.far.find((c) => c.name === x.name).d), other = tries.map((x) => Math.min(...x.far.filter((c) => c.name !== x.name).map((c) => c.d)));
		const typical = median(own) || 1, likely = (scale) => tries.reduce((t, x) => t + Math.log(Math.max(1e-6, chances(x.far, scale).find((c) => c.name === x.name).p)), 0);
		const scales = [0.06, 0.09, 0.13, 0.18, 0.25, 0.35, 0.5].map((k) => k * typical);
		this.fitted.scale = tries.length ? scales.reduce((a, b) => (likely(b) > likely(a) ? b : a)) : 0.2 * typical;
		// Further away than this is none of the phrases: a little more than the worst of its own, but not past most of the others.
		// Three examples can be very alike by chance, so a third of the way to the others is always allowed.
		const others = median(other);
		this.fitted.limit = tries.length ? Math.max(typical + 0.35 * (others - typical), Math.min(Math.max(...own) * 1.15, Math.max(typical * 1.3, (typical + others) / 2))) : Infinity;
		this.fitted.right = tries.filter((x) => x.far.reduce((a, b) => (b.d < a.d ? b : a)).name === x.name).length;
		this.fitted.tries = tries.length;
		this.fitted.mixed = {};
		for (const x of tries) {
			const [a, b] = [...x.far].sort((p, q) => p.d - q.d);
			const rival = a.name === x.name ? b : a;
			if (a.name !== x.name || b.d < a.d * 1.12) { const key = [x.name, rival.name].sort().join("\n"); this.fitted.mixed[key] = (this.fitted.mixed[key] || 0) + 1; }
		}
		return this.fitted;
	}

	/** How far `one` is from every phrase, without example number `skip`. */
	far(one, skip = -1) {
		const { weight } = this.fitted || this.fit(), by = new Map();
		this.examples.forEach((e, i) => {
			if (i === skip) return;
			const d = warp(one, e, weight) + TUNE.length * Math.abs(Math.log(one.shape.length / e.shape.length));
			by.set(e.name, [...(by.get(e.name) || []), d]);
		});
		return [...by].map(([name, d]) => { const near = d.sort((a, b) => a - b).slice(0, TUNE.nearest); return { name, d: near.reduce((a, b) => a + b, 0) / near.length }; });
	}

	/**
	 * { name, sure, all: [{ name, p }] best first }. The name is null when it is unlike every phrase. `sure` is a plain yes or
	 * no: near enough, and clearly nearer than the next. Fifteen examples cannot support a percentage.
	 */
	which(phrase) {
		const { scale, limit } = this.fit(), far = this.far(Lips.ready(phrase)).sort((a, b) => a.d - b.d), all = chances(far, scale);
		const [first, next] = far, none = first.d > limit;
		return { name: none ? null : first.name, sure: !none && first.d < limit * 0.9 && (!next || next.d > first.d * AHEAD), all, near: first.d / limit, ahead: next ? next.d / first.d : Infinity };
	}

	/** The place of the one example that fits its own phrase worst, if it really does not fit, or -1. Someone coughed, or mouthed another one. */
	odd() {
		if (this.names.length < 2) return -1;
		this.fit();
		let worst = -1, by = 1.45;
		this.examples.forEach((e, i) => {
			const own = this.examples.map((x, k) => k).filter((k) => k !== i && this.examples[k].name === e.name);
			if (own.length < 2) return;
			const to = (a, b) => warp(this.examples[a], this.examples[b], this.fitted.weight), mine = own.reduce((t, k) => t + to(i, k), 0) / own.length;
			const among = own.flatMap((a, x) => own.slice(x + 1).map((b) => to(a, b))), usual = among.reduce((t, v) => t + v, 0) / among.length;
			const nearest = this.far(e, i).reduce((a, b) => (b.d < a.d ? b : a));
			if (nearest.name !== e.name && mine / usual > by) [worst, by] = [i, mine / usual];
		});
		return worst;
	}

	/** Take one example out and give back its phrase. */
	drop(place) { this.fitted = null; return this.examples.splice(place, 1)[0]?.name; }

	/** What the examples say about themselves: how many were told apart when held out, and which phrases look alike. */
	report() {
		const { right, tries, mixed } = this.fit();
		return { right, tries, alike: Object.entries(mixed).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([key]) => key.split("\n")) };
	}
}

/** Distances into chances. */
function chances(far, scale) {
	const least = Math.min(...far.map((c) => c.d)), e = far.map((c) => Math.exp((least - c.d) / scale)), sum = e.reduce((a, b) => a + b, 0);
	return far.map((c, i) => ({ name: c.name, p: e[i] / sum }));
}
