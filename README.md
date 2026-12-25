# Lips

**Teach your browser to read your lips.** Mouth five phrases without a sound, three times each. About a minute later the page tries to tell them apart. Try it: https://lips.plancodeship.com

Everything runs in the page: no server, no account, no build step needed, no framework. Your video and your lip movements stay on your device.

It picks from your own short list. It does not read free speech, and it does not work for someone who has not taught it. For reading whole sentences with a far bigger model, see [I Taught My Mac to Read My Lips](https://blogs.plancodeship.com/teaching-a-mac-to-read-my-lips).

## Run it

```bash
npx serve src        # any static file server will do
npm test             # Node 22 or newer, no packages to install
npm run build        # copies src/ to build/ and adds a version to every address
```

The camera needs `localhost` or HTTPS.

## How it works

1. **Find the lips.** Google's [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) gives points on the face for every picture (`src/track.js`).
2. **Describe the mouth.** Each picture becomes 26 numbers: twelve distances around the mouth, measured as if the head were straight, and fourteen guesses about face muscles (`shape` in `src/lips.js`).
3. **Find a phrase.** It starts when the lips move and ends when they rest (`Turns`).
4. **Compare.** Dynamic time warping measures how far a new phrase is from each example, on the shape of the mouth and on its speed. The nearest phrase wins, unless all are too far away (`Lips`).

There is no training step and no neural network of ours. Fifteen examples are enough to start.

The idea of teaching a device your own silent phrases is older: see [LipLearner](https://arxiv.org/abs/2302.05907) (2023).

## How good is it?

We do not know yet for people in general. On short phrases cut from one person's recordings it picked the right one of five 79% of the time, where guessing gets 20%. The settings were chosen on those same phrases, so expect less. Examples do not keep well: teach it again when you sit down again.

If you try it, an issue with your score, your browser and your phrases helps. Please do not send video.

## Privacy

- The page may only load files from its own address and from one folder on jsDelivr. Those files are checked against a SHA-256 before they run.
- Once the tracker is loaded, the page forbids itself to load or send anything more (`lock` in `src/track.js`). MediaPipe's usage statistics are blocked from the start.
- The camera goes off when the test ends, when anything fails, and when you leave.

## Files

| File | What it does |
|---|---|
| `src/lips.js` | The recogniser. No camera and no page, so it also runs in Node |
| `src/track.js` | Loads the face tracker and locks the page |
| `src/drawn.js` | A drawn mouth, for the first screen and for people without a camera |
| `src/app.js` | The steps: teach, try, test, score |
| `tests/` | Drawn faces and made-up movements, no recordings |

## Licence

MIT for the code here. `src/face_landmarker.bin` is Google's model, unchanged, under Apache 2.0: see `src/licence.txt`.
