// The page: what to mouth, what was seen, and what it was taken for. How lips move is in lips.js, the face tracker in track.js.
import { draw, points as drawnPoints, REST, saying } from "./drawn.js";
import { INNER, Lips, OUTER, shape, turned, Turns } from "./lips.js";

const $ = (id) => document.getElementById(id);
const HOME = "https://lips.plancodeship.com/";
const SETS = {
	// Each closes the lips, touches the teeth or rounds the mouth a different number of times, and in another order.
	everyday: ["good morning", "happy birthday", "what's for lunch", "see you later", "five more minutes"],
	alike: ["I love you", "olive juice", "elephant shoes"],
};
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const ROUNDS = 3, MOST = 8, LONGEST = 40;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let phrases = SETS.everyday, step = "welcome", source = null, paused = false;
let live = true; // The visitor's own mouth, or the drawn one.
let turns = new Turns(), lips = new Lips();
let queue = [], place = 0, again = 0, asked = []; // What to mouth, how far it is, and in the test what each was taken for.

const el = (tag, text = "", kind = "") => { const e = document.createElement(tag); if (text) e.textContent = text; if (kind) e.className = kind; return e; };
const shuffled = (list) => list.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

function go(next) {
	step = document.body.dataset.step = next;
	for (const id of ["welcome", "teach", "try", "exam", "score"]) $(id).hidden = id !== next;
	if (next !== "welcome" && matchMedia("(max-width: 899px)").matches) scrollTo({ top: 0 });
	const head = $(next).querySelector("h1, h2"); // So that a screen reader says where one is now.
	head.tabIndex = -1;
	head.focus({ preventScroll: true });
}
const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

// ---------------------------------------------------------------- the picture

const colours = () => { const c = getComputedStyle(document.documentElement).getPropertyValue("--ink"), dark = matchMedia("(prefers-color-scheme: dark)").matches; return { lip: dark ? "#e2606f" : "#d9515f", shade: dark ? "#c4475a" : "#bf3b4d", inside: dark ? "#2b0d13" : "#4a1019", teeth: "#fff8f3", tongue: dark ? "#a63a4b" : "#b0404f", ink: c }; };

/** A canvas with as many dots as the screen has. */
function sheet(canvas) {
	const scale = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
	if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) { canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale); }
	const ctx = canvas.getContext("2d");
	ctx.setTransform(scale, 0, 0, scale, 0, 0);
	ctx.clearRect(0, 0, w, h);
	return { ctx, w, h };
}

let view = null; // Where the lips are in the camera picture, moved smoothly so that the enlarged view does not shake.
/** The visitor's lips, upright, enlarged and mirrored, as in a mirror held close. Nothing else of the face is shown. */
function closeUp(video, points, aspect) {
	const { ctx, w, h } = sheet($("mouth")), W = video.videoWidth, H = video.videoHeight;
	if (points) {
		const at = (i) => [points[i].x * W, points[i].y * H], [r, l] = [at(33), at(263)], ring = OUTER.map(at);
		const now = { x: ring.reduce((t, p) => t + p[0], 0) / ring.length, y: ring.reduce((t, p) => t + p[1], 0) / ring.length, size: Math.hypot(l[0] - r[0], l[1] - r[1]), tilt: Math.atan2(l[1] - r[1], l[0] - r[0]) };
		view = view ? Object.fromEntries(Object.keys(now).map((k) => [k, view[k] + (now[k] - view[k]) * 0.25])) : now;
	}
	if (!view) return;
	const zoom = Math.min(w / (view.size * 1.25), h / (view.size * 0.86));
	ctx.save();
	ctx.translate(w / 2, h / 2);
	ctx.scale(-zoom, zoom);
	ctx.rotate(-view.tilt);
	ctx.translate(-view.x, -view.y);
	ctx.drawImage(video, 0, 0, W, H);
	if (points) {
		ctx.lineJoin = "round";
		ctx.lineWidth = 2.6 / zoom;
		ctx.strokeStyle = "#ff6f80";
		for (const ring of [OUTER, INNER]) {
			ctx.beginPath();
			ring.forEach((i, k) => ctx[k ? "lineTo" : "moveTo"](points[i].x * W, points[i].y * H));
			ctx.closePath();
			ctx.stroke();
		}
	}
	ctx.restore();
}

let past = []; // [{ t, open, wide, state }], the newest four seconds. This and lines like it are all the page keeps.
function trace(t, f, state) {
	past.push({ t, open: f ? f[0] : 0, wide: f ? f[4] : 0, state });
	past = past.filter((x) => x.t > t - 4000);
	const { ctx, w, h } = sheet($("trace")), x = (p) => w - ((t - p.t) / 4000) * w, usual = past.reduce((s, p) => s + p.wide, 0) / past.length;
	const { color: busy, borderTopColor: faint, caretColor: soft } = getComputedStyle($("trace")); // Colours as the page has them now, light or dark.
	for (const [key, middle, big, plain] of [["wide", h * 0.32, h * 1.1, faint], ["open", h * 0.62, h * 1.2, soft]]) {
		for (let k = 1; k < past.length; k++) {
			const a = past[k - 1], b = past[k], y = (p) => Math.min(h - 3, Math.max(3, key === "open" ? h - 10 - p.open * big : middle - (p.wide - usual) * big));
			ctx.beginPath();
			ctx.strokeStyle = b.state === "moving" ? busy : plain;
			ctx.lineWidth = b.state === "moving" ? 2.5 : 1.5;
			ctx.moveTo(x(a), y(a));
			ctx.lineTo(x(b), y(b));
			ctx.stroke();
		}
	}
}

/** The first screen: the drawn mouth says one phrase after the other, and the words follow it. */
let hero = 0;
function perform() {
	const me = ++hero, cue = $("cue");
	let k = 0, now = null, began = 0;
	const next = () => { const text = phrases[k++ % phrases.length] || "good morning"; now = saying(text); began = performance.now() + 700; cue.replaceChildren(...text.split(/\s+/).flatMap((w, i) => [...(i ? [" "] : []), el("b", w)])); };
	next();
	const paint = (time) => {
		if (me !== hero || step !== "welcome") return;
		const t = calm.matches ? now.ms * 0.35 : time - began, m = now.at(t), { ctx, w, h } = sheet($("mouth"));
		draw(ctx, m, w, h * 0.86, colours());
		[...cue.querySelectorAll("b")].forEach((b, i) => b.classList.toggle("said", calm.matches || i < m.word || t > now.ms));
		if (calm.matches) return;
		if (t > now.ms + 1300) next();
		requestAnimationFrame(paint);
	};
	requestAnimationFrame(paint);
}

// ---------------------------------------------------------------- where the pictures come from

/** The visitor's camera. Gives every picture to `seen` as { t, points, blend, aspect }. */
async function camera(seen) {
	if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("no camera here"), { name: "InsideAnApp" });
	const video = $("video"), wanted = { audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } };
	const broken = (e) => { throw Object.assign(new Error(String(e?.message || e)), { name: "Tracker" }); };
	const nudge = setTimeout(() => trouble("Your browser is asking whether this page may use the camera. Look near the address."), 7000);
	const granted = navigator.mediaDevices.getUserMedia(wanted).catch((e) => { if (e.name !== "OverconstrainedError") throw e; return navigator.mediaDevices.getUserMedia({ audio: false, video: true }); }).finally(() => { clearTimeout(nudge); trouble(); });
	const off = async (e) => { (await granted.catch(() => null))?.getTracks().forEach((t) => t.stop()); video.srcObject = null; throw e; };
	const [stream, start] = await Promise.all([granted, import("./track.js").then((m) => m.tracker()).catch(broken)]).catch(off);
	video.srcObject = stream;
	const see = await video.play().then(() => start(video).catch(broken)).catch(off);
	let on = true, was = 0;
	const stop = () => { on = false; stream.getTracks().forEach((track) => track.stop()); video.srcObject = null; view = null; };
	const halt = (text) => { if (!on) return; stop(); fresh(); trouble(`${text} Your examples are gone. Turn the camera on to start again.`); };
	const each = video.requestVideoFrameCallback ? (f) => video.requestVideoFrameCallback(f) : (f) => requestAnimationFrame(f);
	const work = () => {
		if (!on) return;
		each(work);
		if (video.readyState < 2 || (!video.requestVideoFrameCallback && video.currentTime === was)) return;
		was = video.currentTime;
		const t = performance.now(), aspect = video.videoWidth / video.videoHeight;
		let found;
		try { found = see(t); } catch { return halt("The face tracker stopped."); }
		closeUp(video, found?.points, aspect);
		seen({ t, aspect, ...(found || {}) });
	};
	each(work);
	stream.getVideoTracks()[0].addEventListener("ended", () => halt("The camera stopped."));
	return { stop };
}

/** The drawn mouth in the camera's place. It mouths what the page asks for, a little differently each time. */
function drawn(seen) {
	let on = true, word = null, from = 0, last = 0;
	const loop = (time) => {
		if (!on) return;
		requestAnimationFrame(loop);
		if (time - last < 30) return;
		last = time;
		if (turns.state === "ready" && !paused && !word) { word = saying(step === "try" ? shuffled(phrases)[0] : queue[place] || phrases[0], 0.16); from = time + 500; }
		const m = word ? word.at(time - from) : REST, { ctx, w, h } = sheet($("mouth"));
		if (word && time - from > word.ms + 700) word = null;
		draw(ctx, m, w, h * 0.9, colours());
		seen({ t: time, aspect: 1, points: drawnPoints(m, 0.004), blend: {} });
	};
	requestAnimationFrame(loop);
	return { stop() { on = false; } };
}

// ---------------------------------------------------------------- what is going on

const CUES = { settle: "Relax your mouth", ready: "Now mouth it", moving: "Reading", done: "Got it" };
let away = 0, times = [], shown = 0;
/** One picture. */
function seen({ t, points, blend, aspect }) {
	times = [...times.filter((x) => x > t - 3000), t];
	const f = points && shape(points, aspect, blend), side = points ? turned(points, aspect) : 0;
	if (paused) { trace(t, f, "idle"); return state("settle", "Paused"); }
	const now = turns.see(t, f && side < 0.62 ? f : null);
	trace(t, f, now);
	if (f && side < 0.62) away = 0; else away ||= t;
	if (away && t - away > 500) {
		const text = points ? "Look at the screen" : "I can’t see your face";
		if (t - away > 1500) put("aside", text); // For those who hear the page.
		return state("settle", text);
	}
	put("aside", "");
	if (now === "done") { shown = t; state("done", CUES.done); return heard(turns.phrase); }
	if (t - shown > 450) state(now, now === "ready" && step === "try" ? "Mouth any phrase" : CUES[now]);
	if (live && step !== "exam" && times.length > 5 && t - times[0] > 2500 && (times.length - 1) / ((t - times[0]) / 1000) < 11) hint("Only a few pictures a second arrive, so it may miss things. More light on your face usually helps.");
}
function state(name, text) {
	if ($("stage").dataset.state !== name) $("stage").dataset.state = name;
	put("cue", live ? text : ""); // Nobody has to do anything while the drawn mouth is at it.
}
/** The line under what the visitor is doing. */
function hint(text = "") { const line = { teach: "hint", try: "alike", exam: "last" }[step]; if (line) put(line, text); }

/** A whole phrase was seen. What it means depends on what the page was asking for. */
function heard(phrase) {
	if (phrase.cut) return put({ teach: "hint", try: "sure", exam: "last" }[step], "That went on for long. Close your mouth for a moment after each phrase.");
	if (step === "teach") {
		lips.add(queue[place], phrase);
		hint();
		place++;
		if (place < queue.length) return prompt();
		// One example may have gone wrong. It is asked for again, twice at most, before anything is judged by it.
		const odd = again < 2 ? lips.odd() : -1;
		if (odd < 0) return ready();
		again++;
		queue.push(lips.drop(odd));
		prompt();
		$("redo").disabled = true; // The last one is not the odd one.
		return hint(`One of ${live ? "your" : "the"} examples of “${queue[place]}” looked different from the others. ${live ? "Mouth it once more." : "Here it comes once more."}`);
	}
	const found = lips.which(phrase);
	if (step === "try") return guess(found);
	if (step === "exam" && place < queue.length) {
		asked.push({ said: queue[place], taken: found.name || "none of them" });
		place++;
		return question();
	}
}

// Teaching: every phrase once in each round, in a new order, and never the same one twice in a row.
function lessons(rounds) {
	const out = [];
	for (let r = 0; r < rounds; r++) {
		let some = shuffled(phrases);
		while (phrases.length > 1 && some[0] === out.at(-1)) some = shuffled(phrases);
		out.push(...some);
	}
	return out;
}
function teach(rounds) {
	if (!source) return fresh();
	queue = lessons(rounds);
	place = again = 0;
	paused = false;
	$("pause").textContent = "Pause";
	go("teach");
	hint();
	turns.again(true);
	prompt();
}
function prompt() {
	const n = phrases.length;
	$("round").textContent = place < queue.length - (queue.length % n) ? `Round ${Math.floor(place / n) + 1} of ${Math.floor(queue.length / n)}` : "Once more";
	$("prompt").textContent = queue[place];
	$("redo").disabled = !place;
	$("grid").replaceChildren(...phrases.map((p) => {
		const li = el("li", p), dots = el("span"), had = lips.examples.filter((e) => e.name === p).length, all = had + queue.slice(place).filter((q) => q === p).length;
		dots.append(...Array.from({ length: all }, (_, k) => el("i", "", k < had ? "on" : "")));
		dots.setAttribute("aria-label", `${had} of ${all}`);
		li.append(dots);
		if (p === queue[place]) li.setAttribute("aria-current", "step");
		return li;
	}));
}
function redo() {
	if (step !== "teach" || $("redo").disabled) return;
	lips.undo();
	place--;
	turns.again(true);
	prompt();
	hint(`Mouth “${queue[place]}” once more.`);
}

// Trying: any phrase, as often as they like.
function ready() {
	go("try");
	const { right, tries, alike } = lips.report();
	$("report").textContent = tries ? `Each of the ${tries} examples was checked against the others. ${right} matched their own phrase.` : "";
	hint(alike.length ? `${alike.map(([a, b]) => `“${a}” and “${b}”`).join(", ")} look alike on ${live ? "your" : "these"} lips. ${alike.length > 1 ? "Those are" : "That is"} where it will go wrong.` : "");
	$("guess").textContent = "…";
	$("guess").className = "phrase";
	$("sure").textContent = "";
	bars(phrases.map((name) => ({ name, p: 0 })));
}
function bars(all) {
	const list = $("bars"), best = Math.max(...all.map((x) => x.p));
	if (list.children.length !== phrases.length) list.replaceChildren(...phrases.map((p) => { const li = el("li"); li.append(el("span", p), el("div")); return li; }));
	phrases.forEach((p, k) => {
		const li = list.children[k], x = all.find((c) => c.name === p)?.p || 0;
		li.children[0].textContent = p;
		li.children[1].style.setProperty("--p", x.toFixed(3));
		li.classList.toggle("best", best > 0 && x === best);
	});
}
function guess({ name, sure, all }) {
	$("guess").textContent = name || "None of your phrases";
	$("guess").className = name ? "phrase" : "phrase none";
	$("sure").textContent = !name ? "It was unlike everything you taught it." : sure ? "It is sure." : `It is not sure. It could also be “${all[1].name}”.`;
	bars(name ? all : all.map((x) => ({ ...x, p: 0 })));
}

// The test: the page guesses first and only then looks at what it had asked for.
function exam() {
	queue = lessons(Math.max(2, Math.ceil(8 / phrases.length)));
	place = 0;
	asked = [];
	go("exam");
	turns.again(true);
	$("last").textContent = "";
	question();
}
function question() {
	$("marks").replaceChildren(...queue.map((_, k) => { const a = asked[k], good = a && a.said === a.taken, li = el("li", a ? (good ? "✓" : "✗") : "", a ? (good ? "right" : "wrong") : ""); if (a) li.setAttribute("aria-label", good ? "right" : "wrong"); return li; }));
	const last = asked.at(-1);
	if (last) $("last").textContent = last.said === last.taken ? `It read “${last.taken}”. Right.` : `${live ? "You mouthed" : "The drawn mouth said"} “${last.said}”. It read “${last.taken}”.`;
	if (place >= queue.length) return void setTimeout(() => step === "exam" && score(), 1100);
	$("count").textContent = `${place + 1} of ${queue.length}`;
	$("asked").textContent = queue[place];
}
function score() {
	const right = asked.filter((a) => a.said === a.taken).length, n = asked.length, luck = Math.round(n / phrases.length);
	source?.stop(); // Nobody has to be filmed while reading a score.
	source = null;
	state("idle", "");
	const { ctx, w, h } = sheet($("mouth"));
	draw(ctx, REST, w, h, colours());
	$("mouth").setAttribute("aria-label", "A drawn mouth at rest");
	put("still", live ? "The camera is off now." : "");
	go("score");
	$("result").textContent = `${right} of ${n}`;
	$("luck").textContent = `Guessing would get about ${luck}. It had ${lips.examples.length} examples to learn from, all of them ${live ? "yours" : "from the drawn mouth"}.`;
	const missed = {};
	for (const a of asked) if (a.said !== a.taken) missed[`“${a.said}” was read as “${a.taken}”`] = (missed[`“${a.said}” was read as “${a.taken}”`] || 0) + 1;
	$("missed").replaceChildren(...Object.entries(missed).map(([t, k]) => el("li", k > 1 ? `${t}, ${k} times` : t)));
	const text = `I taught my browser to read my lips, without a sound: ${right} of ${n} right with ${phrases.length} phrases. Guessing would get about ${luck}.`;
	$("share").href = `https://x.com/intent/tweet?${new URLSearchParams({ text, url: HOME })}`;
	$("share").hidden = $("copy").hidden = !live; // The drawn mouth's score is nobody's.
	$("copy").onclick = async () => { try { await navigator.clipboard.writeText(`${text} ${HOME}`); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Copying is blocked here"; } setTimeout(() => { $("copy").textContent = "Copy it"; }, 1800); };
}

/** More rounds with the examples there are. After a test the camera is off, so it has to come back first. */
async function further() {
	if (!source) {
		$("again").disabled = true;
		try {
			const back = live ? await camera(seen) : drawn(seen);
			if (step !== "score") return back.stop(); // They have gone on meanwhile.
			source = back;
			turns = new Turns();
			label();
		} catch { return put("still", "The camera did not come back. “Start over” begins again."); } finally { $("again").disabled = false; }
	}
	teach(2);
}

// ---------------------------------------------------------------- the first screen

const HEADS = { // Who mouths what, on each screen.
	teach: ["Mouth this without a sound", "Just watch. The drawn mouth says this, and no camera is on"],
	try: ["Now mouth any of them", "Now it says any of them"],
	exam: ["Mouth this. The page has to guess it from your lips", "The drawn mouth says this. The page has to guess it"],
	score: ["How well it read your lips", "How well it read the drawn mouth"],
};
function label() {
	for (const [id, heads] of Object.entries(HEADS)) $(id).querySelector("h2").textContent = heads[live ? 0 : 1];
	$("mouth").setAttribute("aria-label", live ? "Your lips, enlarged" : "A drawn mouth silently says the phrases");
}

const clean = (text) => text.replace(/[^\p{L}\p{M}\p{N}'’ ?!.,\u200c\u200d-]/gu, "").replace(/\s+/g, " ").trim().slice(0, LONGEST);
function own() { return [...new Map([...$("own").querySelectorAll("input")].map((i) => clean(i.value)).filter(Boolean).map((p) => [p.toLowerCase(), p])).values()]; }
function choose() {
	const set = document.querySelector("input[name=set]:checked").value;
	if (set === "own" && !$("own").children.length) $("own").append(...Array.from({ length: 6 }, (_, k) => Object.assign(el("input"), { placeholder: ["lights on", "next slide", "call mom", "make it louder", "not now", "one more"][k], maxLength: LONGEST, ariaLabel: `Phrase ${k + 1}`, autocomplete: "off", oninput: choose })));
	phrases = set === "own" ? own() : SETS[set];
	$("own").hidden = set !== "own";
	$("chosen").hidden = set === "own";
	$("chosen").replaceChildren(...phrases.map((p) => el("li", p)));
	$("howmany").textContent = NUMBERS[phrases.length >= 2 ? phrases.length : 5];
	$("setnote").textContent = { everyday: "", alike: "These three are a hard test. People have confused them on the lips for generations.", own: "Two to six phrases. Two or more words each work best, and different ones." }[set];
	$("setnote").hidden = !$("setnote").textContent;
	$("start").disabled = phrases.length < 2 || phrases.length > MOST;
	$("watch").disabled = $("start").disabled || phrases.some((p) => !/[aeiouy]/i.test(p)); // The drawn mouth knows Latin letters only.
	perform();
}

const TROUBLE = {
	NotAllowedError: "The camera is blocked. Allow it for this page, near the address or in your settings, then try again. If you came here from another app, open the page in Safari or Chrome.",
	NotFoundError: "No camera was found. You can watch the drawn mouth instead.",
	NotReadableError: "Another program is using the camera. Close it, then try again.",
	InsideAnApp: "This window cannot use a camera. If you came here from another app, open the page in Safari or Chrome.",
	Tracker: "The face tracker did not start. Check your connection, then load the page again. It needs a recent Chrome, Edge, Firefox or Safari (16.4 or newer).",
	AbortError: "The camera did not start. Try again.",
};
function trouble(text = "", link = false) {
	$("trouble").replaceChildren(text);
	if (link) $("trouble").append(" ", Object.assign(el("button", "Copy the link"), { onclick: async (e) => { try { await navigator.clipboard.writeText(HOME); e.target.textContent = "Copied"; } catch { e.target.replaceWith(HOME); } } }));
	$("trouble").hidden = !text;
	if (text) $("trouble").scrollIntoView({ block: "nearest" });
}
async function begin(filmed) {
	const busy = (on) => { for (const id of ["start", "watch", "sets"]) $(id).disabled = on; $("own").inert = on; put("wait", on && filmed ? "Loading the face tracker, about 7 MB the first time." : ""); };
	live = filmed;
	trouble();
	busy(true);
	try {
		turns = new Turns();
		lips = new Lips();
		past = [];
		source = live ? await camera(seen) : drawn(seen);
		hero++;
		label();
		teach(ROUNDS);
		if (live) hint("Everything is loaded. You can go offline now, for example with airplane mode, and it still works.");
	} catch (error) {
		trouble(TROUBLE[error?.name] || "The camera did not start. Try again, or open the page in another browser.", ["InsideAnApp", "NotAllowedError"].includes(error?.name));
	} finally {
		busy(false);
		if (step === "welcome") choose();
	}
}
function fresh() {
	source?.stop();
	source = null;
	paused = false;
	state("idle", "");
	put("aside", "");
	$("mouth").setAttribute("aria-label", "A drawn mouth silently says a phrase");
	go("welcome");
	choose();
}
function pause() {
	if (step !== "teach") return;
	paused = !paused;
	$("pause").textContent = paused ? "Carry on" : "Pause";
	if (!paused) turns.again(true);
}

$("sets").addEventListener("change", choose);
$("start").onclick = () => begin(true);
$("watch").onclick = () => begin(false);
$("redo").onclick = redo;
$("pause").onclick = pause;
$("test").onclick = exam;
$("more").onclick = $("again").onclick = further;
$("fresh").onclick = fresh;
addEventListener("pagehide", () => { source?.stop(); source = null; });
addEventListener("pageshow", (e) => { if (e.persisted && !source && !["welcome", "score"].includes(step)) fresh(); }); // Back again, and the camera is off.
document.addEventListener("visibilitychange", () => { if (step !== "welcome") turns.again(true); }); // Pictures stop while the page is hidden.
calm.addEventListener?.("change", () => step === "welcome" && perform());
addEventListener("resize", () => step === "welcome" && calm.matches && perform());
choose();
