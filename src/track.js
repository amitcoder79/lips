// Google's face tracker (MediaPipe, Apache 2.0). Its model comes from this site and its program from a public address, where
// everything is held against a fingerprint, so that only the version that was tested can run. Pictures and points never
// leave this page. The library would like to send usage statistics to Google and has no switch for that: the policy in
// index.html stops it. As soon as everything is there, `lock` forbids this page to load or send anything more.
const FROM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/";
const PARTS = { // The SHA-256 of each file. jsDelivr lists the same ones.
	"vision_bundle.mjs": "hBJD+ubodaq8FO4VeO24yj63GKqikUaF3tua0Zil5D4=",
	"wasm/vision_wasm_internal.js": "Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ=",
	"wasm/vision_wasm_internal.wasm": "GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI=",
};
const MODEL = "face_landmarker.bin";
const SLOW = 40; // Milliseconds for one picture. Above this the graphics chip is tried.

/** From now on this page cannot load or send anything. A second policy can only make the first one stricter. */
function lock() {
	const rule = document.createElement("meta");
	rule.httpEquiv = "Content-Security-Policy";
	rule.content = "default-src 'none'; script-src 'wasm-unsafe-eval'";
	document.head.append(rule);
}

async function get(address, options) {
	const answer = await fetch(address, options);
	if (!answer.ok) throw new Error(`${address} answered ${answer.status}`);
	return answer;
}

let made = null;
/** Loaded once, on demand. Resolves to start(video), which resolves to see(ms) -> { points, blend }, or null without a face. */
export function tracker() {
	made ||= make().catch((error) => { made = null; throw error; });
	return made;
}

async function make() {
	const part = async ([name, print]) => URL.createObjectURL(await (await get(FROM + name, { integrity: `sha256-${print}` })).blob());
	const [model, code, wasmLoaderPath, wasmBinaryPath] = await Promise.all([get(new URL(MODEL, import.meta.url)).then((r) => r.arrayBuffer()), ...Object.entries(PARTS).map(part)]);
	const { FaceLandmarker } = await import(code);
	const open = (delegate) => FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, { baseOptions: { modelAssetBuffer: new Uint8Array(model.slice(0)), delegate }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
	let last = 0;
	const look = (face, video, ms) => face.detectForVideo(video, (last = Math.max(last + 1, Math.round(ms)))); // It refuses times that do not move on.
	/** How long one picture takes, after a few to warm up. */
	const pace = async (face, video) => {
		const took = [];
		for (let k = 0; k < 9; k++) { const t = performance.now(); look(face, video, t); took.push(performance.now() - t); await new Promise((r) => setTimeout(r)); }
		return took.slice(4).sort((a, b) => a - b)[2];
	};
	// The processor first: it works everywhere and gives the same points everywhere. The choice is made once, before the first
	// example, because the two do not agree to the last digit.
	let face = await open("CPU"), chosen = false;
	return async (video) => {
		if (!chosen) {
			const slow = await pace(face, video);
			if (slow > SLOW) try { const other = await open("GPU"); if ((await pace(other, video)) < slow * 0.8) face = other; } catch { /* No usable graphics chip. */ }
			lock();
			chosen = true;
		}
		return (ms) => {
			const { faceLandmarks: [points], faceBlendshapes: [blend] = [] } = look(face, video, ms);
			return points ? { points, blend: Object.fromEntries((blend?.categories || []).map((c) => [c.categoryName, c.score])) } : null;
		};
	};
}
