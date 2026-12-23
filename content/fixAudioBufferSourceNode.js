// Keep original methods
const origStart = AudioBufferSourceNode.prototype.start;
const origConnect = AudioBufferSourceNode.prototype.connect;

const captureAudios = new WeakMap();

function appendCaptureAudio(audio) {
  const parent = document.body || document.documentElement;
  if (!audio.isConnected) parent.appendChild(audio);
}

function getCaptureAudio(ctx) {
  let audio = captureAudios.get(ctx);
  if (!audio) {
    audio = document.createElement("audio");
    audio.classList.add("librezamAudioBufferFix", "librezamFlag");
    audio.autoplay = true;
    audio.muted = true;
    captureAudios.set(ctx, audio);
    appendCaptureAudio(audio);
  }
  return audio;
}

function ensureStreamCapture(ctx) {
  if (ctx._hookedDestination) return;

  const streamDest = ctx.createMediaStreamDestination();
  streamDest.channelCount = 2;
  streamDest.channelCountMode = "explicit";
  streamDest.channelInterpretation = "speakers";
  ctx._hookedDestination = streamDest;

  const audio = getCaptureAudio(ctx);
  audio.srcObject = streamDest.stream;
  audio.play().catch(() => {});
}

function ensureMasterBus(ctx) {
  ensureStreamCapture(ctx);
  if (ctx._masterGain) return ctx._masterGain;

  const masterGain = ctx.createGain();
  masterGain.connect(ctx.destination);
  masterGain.connect(ctx._hookedDestination);
  ctx._masterGain = masterGain;
  return masterGain;
}

// Redirect direct connections to destination so playback is not duplicated.
function routeSourceToHook(source) {
  const ctx = source.context;
  ensureMasterBus(ctx);

  if (!source._librezamGain) {
    source._librezamGain = ctx.createGain();
    origConnect.call(source._librezamGain, ctx._masterGain);
  }
  if (!source._librezamRouted) {
    origConnect.call(source, source._librezamGain);
    source._librezamRouted = true;
  }
}

// Parallel tap to the capture bus only (for graphs that do not connect straight to destination).
function tapSourceForCapture(source) {
  if (source._librezamRouted || source._librezamCaptureTapped) return;
  const ctx = source.context;
  ensureStreamCapture(ctx);

  const tapGain = ctx.createGain();
  origConnect.call(source, tapGain);
  origConnect.call(tapGain, ctx._hookedDestination);
  source._librezamCaptureTapped = true;
}

AudioBufferSourceNode.prototype.connect = function (destination, ...args) {
  try {
    if (destination instanceof AudioNode && destination.context === this.context
        && destination === this.context.destination) {
      routeSourceToHook(this);
      return destination;
    }
  } catch (e) {
    console.error("Librezam connect hook error:", e);
  }
  return origConnect.apply(this, [destination, ...args]);
};

AudioBufferSourceNode.prototype.start = function (...args) {
  try {
    if (!this._librezamRouted) {
      tapSourceForCapture(this);
    }
  } catch (e) {
    console.error("Librezam start hook error:", e);
  }
  return origStart.apply(this, args);
};