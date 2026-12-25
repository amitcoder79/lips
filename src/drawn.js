// A drawn mouth that silently says a phrase. It moves on the first screen, and it can take the camera's place, so that
// everything on this page can be watched (and tested) without one.

// What the lips do for a group of letters: how far open, how wide and how far pushed forward, in distances between the
// eyes, and for how long. Many sounds share a shape. That is why lip reading is hard.
const SHAPES = {
	closed: [0, 0.54, 0, 95], bitten: [0.035, 0.56, -0.02, 90], round: [0.08, 0.36, 0.17, 120], oh: [0.21, 0.42, 0.12, 125], wide: [0.11, 0.66, 0, 115],
	open: [0.34, 0.57, 0.01, 135], teeth: [0.06, 0.58, 0, 70], pushed: [0.08, 0.43, 0.13, 85], rest: [0, 0.55, 0, 60],
};
const LETTERS = [
	[/^(oo|ou|ew|wh|w|u)/, "round"], [/^(sh|ch|j|r|qu)/, "pushed"], [/^(ow|oa|o)/, "oh"], [/^(ee|ea|ie|ey|ay|ai|y|e)/, "wide"], [/^(igh|i(?=[a-z]e))/, "open"], [/^i/, "wide"], [/^a/, "open"],
	[/^(ph|f|v)/, "bitten"], [/^(m+|b+|p+)/, "closed"], [/^(th|ck|ng|[^a-z ]|[a-z])/, "teeth"],
];
export const REST = { open: 0, wide: 0.55, out: 0 };

/** The shapes of a phrase in order, and the word each belongs to: [{ open, wide, out, ms, word }]. */
export function shapes(phrase) {
	const out = [];
	phrase.toLowerCase().split(/\s+/).filter(Boolean).forEach((text, word) => {
		// "I" on its own is said wide open.
		for (let left = text === "i" ? "a" : text.replace(/e$/, text.length > 3 ? "" : "e"); left; ) {
			const [found, name] = LETTERS.map(([r, n]) => [left.match(r), n]).find(([m]) => m) || [["x"], "teeth"];
			const [open, wide, forward, ms] = SHAPES[name];
			if (out.at(-1)?.name !== name) out.push({ name, open, wide, out: forward, ms, word });
			left = left.slice(found[0].length);
		}
	});
	return out;
}

/** The mouth at every moment of a phrase. `vary` makes each time a little different, as it is with people. */
export function saying(phrase, vary = 0) {
	const about = (v) => 1 + (Math.random() * 2 - 1) * v, pace = about(vary), size = about(vary * 0.7);
	const keys = [{ t: 0, ...REST, word: -1 }];
	for (const s of shapes(phrase)) {
		const t = keys.at(-1).t + s.ms * pace * about(vary * 0.8) * 1.15;
		keys.push({ t, open: s.open * size * about(vary * 0.5), wide: REST.wide + (s.wide - REST.wide) * size, out: s.out * size, word: s.word });
	}
	const ms = keys.at(-1).t + 170;
	keys.push({ t: ms, ...REST, word: keys.at(-1).word });
	return {
		ms,
		at(t) {
			const k = keys.findIndex((x) => x.t > t);
			if (t <= 0) return { ...REST, word: -1 };
			if (k < 0) return { ...REST, word: keys.at(-1).word };
			const a = keys[k - 1], b = keys[k], w = (1 - Math.cos((Math.PI * (t - a.t)) / (b.t - a.t))) / 2, mix = (n) => a[n] + (b[n] - a[n]) * w;
			return { open: mix("open"), wide: mix("wide"), out: mix("out"), word: a.word };
		},
	};
}

/** The same mouth as points of a face, numbered as MediaPipe numbers them, for the recogniser. */
export function points({ open, wide, out }, noise = 0) {
	const p = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 })), j = () => (Math.random() * 2 - 1) * noise;
	const put = (i, a, b, c = 0) => { p[i] = { x: 0.5 + (a + j()) * 0.16, y: 0.4 + (b + j()) * 0.16, z: (c + j()) * 0.16 }; };
	put(33, -0.5, 0); put(263, 0.5, 0); put(10, 0, -1); put(168, 0, -0.1, -0.1); put(1, 0, 0.5, -0.4); put(152, 0, 1.5 + open * 0.8); put(234, -0.85, 0.2, 0.6); put(454, 0.85, 0.2, 0.6);
	const ring = (list, w, up, down, y) => list.forEach((i, k) => { // From the right corner over the upper lip to the left one, and back below.
		const half = list.length / 2, top = k < half, s = top ? k / half : 2 - k / half, x = (s * 2 - 1) * w, bow = 1 - (s * 2 - 1) ** 2;
		put(i, x / 2, y + (top ? -up : down) * bow, -out * bow);
	});
	ring([61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146], wide, open / 2 + 0.1, open / 2 + 0.13, 0.9);
	ring([78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95], wide * 0.84, open / 2, open / 2, 0.9);
	return p;
}

/** Draws it in the middle of a canvas. `colours` are { lip, shade, inside, teeth, tongue }. */
export function draw(ctx, { open, wide, out }, width, height, colours) {
	const s = Math.min(width * 1.15, height * 1.7), W = wide * s, inner = W * 0.86, o = open * s, plump = 1 + out * 1.6;
	const up = 0.088 * s * plump, low = 0.118 * s * plump;
	const r = Math.min(1, o / (0.26 * s)); // A closed mouth runs out into its corners, an open one is round.
	const lens = (w, top, bottom, bow) => {
		ctx.beginPath();
		ctx.moveTo(-w / 2, 0);
		ctx.bezierCurveTo(-w * (0.34 + 0.13 * r), -top * (0.72 + 0.05 * r), -w * (0.16 + 0.1 * r), -top * 1.12 - bow, -w * 0.075, -top - bow);
		ctx.quadraticCurveTo(0, -top + bow * 1.3, w * 0.075, -top - bow);
		ctx.bezierCurveTo(w * (0.16 + 0.1 * r), -top * 1.12 - bow, w * (0.34 + 0.13 * r), -top * (0.72 + 0.05 * r), w / 2, 0);
		ctx.bezierCurveTo(w * (0.33 + 0.15 * r), bottom * (1.08 - 0.3 * r), w * (0.17 + 0.13 * r), bottom * 1.24, 0, bottom * 1.24);
		ctx.bezierCurveTo(-w * (0.17 + 0.13 * r), bottom * 1.24, -w * (0.33 + 0.15 * r), bottom * (1.08 - 0.3 * r), -w / 2, 0);
		ctx.closePath();
	};
	ctx.save();
	ctx.translate(width / 2, height / 2 - 0.01 * s);
	lens(W, o / 2 + up, o / 2 + low, 0.012 * s);
	ctx.fillStyle = colours.lip;
	ctx.fill();
	ctx.save(); // The upper lip lies in its own shade.
	ctx.clip();
	ctx.fillStyle = colours.shade;
	ctx.beginPath();
	ctx.moveTo(-W / 2, 0);
	ctx.quadraticCurveTo(0, 0.02 * s - o * 0.2, W / 2, 0);
	ctx.lineTo(W / 2, -s);
	ctx.lineTo(-W / 2, -s);
	ctx.fill();
	ctx.restore();
	if (o > 0.008 * s) {
		lens(inner, o / 2, o / 2, 0);
		ctx.fillStyle = colours.inside;
		ctx.fill();
		ctx.clip();
		ctx.fillStyle = colours.tongue;
		ctx.beginPath();
		ctx.ellipse(0, o * 0.78, inner * 0.3, o * 0.46, 0, 0, 7);
		ctx.fill();
		ctx.fillStyle = colours.teeth;
		ctx.beginPath();
		ctx.roundRect(-inner * (0.31 + 0.06 * r), -o * 0.75 - 0.02 * s, inner * (0.62 + 0.12 * r), o * 0.3 + 0.035 * s, 0.014 * s);
		ctx.fill();
	} else { // Closed: the line between the lips.
		ctx.strokeStyle = colours.inside;
		ctx.lineWidth = Math.max(1.5, 0.007 * s);
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(-W * 0.46, 0);
		ctx.quadraticCurveTo(-W * 0.2, 0.012 * s, 0, 0.004 * s);
		ctx.quadraticCurveTo(W * 0.2, 0.012 * s, W * 0.46, 0);
		ctx.stroke();
	}
	ctx.restore();
}
