// Companion screen: shows the PC's YouTube video, muted, while its tab is out of sight there.
(() => {
  const box = document.getElementById("video");
  const stage = document.getElementById("stage");
  const show = (on) => {
    box.hidden = !on;
    stage.classList.toggle("watching", on);
    if (!on) box.classList.remove("big");
  };
  // Some channels do not allow their video outside YouTube: say so instead of silently showing nothing.
  const blocked = document.createElement("p");
  const blockedText = window.t ? window.t("videoBlocked") : "THIS VIDEO CAN ONLY BE WATCHED ON THE PC";
  Object.assign(blocked, { id: "blocked", textContent: blockedText, hidden: true });
  document.getElementById("stage").append(blocked);
  let misses = 0, player, ready = false, loaded = "", dismissed = "", seekedAt = 0, settled = 0;

  // Captions come back with every video, so they are unloaded each time the player changes.
  function noCaptions() {
    player.unloadModule("captions");
    player.unloadModule("cc");
  }

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player("video-frame", {
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, mute: 1, rel: 0 },
      events: {
        onReady: () => { player.mute(); ready = true; },
        onApiChange: noCaptions,
        onStateChange: noCaptions,
        onError: (event) => { dismissed = loaded; blocked.hidden = ![101, 150].includes(event.data); show(false); },
      },
    });
  };
  const api = document.createElement("script");
  api.src = "https://www.youtube.com/iframe_api";
  document.head.append(api);

  box.addEventListener("click", () => box.classList.toggle("big")); // any tap: full screen and back

  let jump = null; // a seek asked from this screen that the PC has not reported yet
  addEventListener("deckseek", (event) => {
    if (box.hidden || !ready) return;
    jump = { t: event.detail, at: Date.now() };
    player.seekTo(event.detail, true);
  });

  async function follow() {
    const state = await fetch("/api/video").then((r) => r.json()).catch(() => ({}));
    if (state.id !== dismissed) blocked.hidden = true;
    if (!ready || !state.id || !state.hidden || state.paused || state.id === dismissed) {
      // One empty or late report must not flicker the screen: while the video is up, wait for a few in a row.
      const settled = !ready || state.paused || state.id === dismissed;
      if (!box.hidden && !settled && (misses += 1) < 6) return;
      if (!box.hidden && ready) player.pauseVideo();
      show(false);
      return;
    }
    misses = 0;
    // The screen takes the colour of what is on the video right now.
    if (state.color) document.documentElement.style.setProperty("--tone", readable(...state.color));
    const target = state.t + (state.paused ? 0 : state.age);
    if (box.hidden || loaded !== state.id) {
      show(true);
      loaded = state.id;
      seekedAt = Date.now();
      player.loadVideoById(state.id, target);
      return;
    }
    if (jump) {
      const passed = (Date.now() - jump.at) / 1000;
      if (passed < 8 && Math.abs(target - jump.t - passed) > 3) return;
      jump = null;
      seekedAt = Date.now();
    }
    if (state.paused || state.ad) return player.pauseVideo();
    if (player.getPlayerState() !== YT.PlayerState.PLAYING) player.playVideo();
    const drift = player.getCurrentTime() - target;
    // The picture is muted, so small drift is absorbed by briefly playing faster or slower; only big gaps jump.
    if (Math.abs(drift) > 1 && Date.now() - seekedAt > 4000) {
      seekedAt = Date.now();
      player.seekTo(target + 0.2, true);
    } else if (Math.abs(drift) > 0.06 && Math.abs(drift) <= 1 && Date.now() > settled) {
      const burst = Math.min(4000, (Math.abs(drift) / 0.25) * 1000);
      settled = Date.now() + burst + 1200;
      player.setPlaybackRate(drift < 0 ? 1.25 : 0.75);
      setTimeout(() => player.setPlaybackRate(1), burst);
    }
  }
  // With no year to point at, the dial becomes a meter: the PC's volume scrolling across its marks.
  const meter = document.createElement("canvas");
  Object.assign(meter, { id: "meter", width: 840, height: 40 });
  document.getElementById("dial").append(meter);
  const pen = meter.getContext("2d");
  // LED columns like a deck's level meter: newest in the middle, spreading outwards, with a falling peak.
  const COLUMNS = 30, ROWS = 6;
  const levels = new Array(COLUMNS).fill(0), peaks = new Array(COLUMNS).fill(0);
  let loudest = 8;
  (async function beat() {
    const live = !box.hidden || document.documentElement.classList.contains("music");
    if (live) {
      const raw = await fetch("/api/level").then((r) => r.json()).catch(() => 0);
      loudest = Math.max(8, raw, loudest * 0.995); // the PC may be playing quietly: scale to the recent maximum
      levels.unshift(Math.pow(raw / loudest, 2)); // squared so that the beats stand out
      levels.pop();
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent");
      pen.clearRect(0, 0, 840, 40);
      levels.forEach((level, age) => {
        peaks[age] = Math.max(level * ROWS, peaks[age] - 0.35);
        for (const x of [420 + age * 14 + 2, 420 - (age + 1) * 14 + 2]) {
          for (let row = 0; row < ROWS; row += 1) {
            const lit = row < Math.round(level * ROWS), peak = row === Math.ceil(peaks[age]) - 1;
            pen.fillStyle = lit || peak ? accent : "#ffffff";
            pen.globalAlpha = lit ? 1 - age / (COLUMNS * 1.4) : peak ? 0.55 : 0.06;
            pen.fillRect(x, 40 - (row + 1) * 6.6, 10, 4.6);
          }
        }
      });
      pen.globalAlpha = 1;
    }
    setTimeout(beat, live ? 45 : 500);
  })();

  (async function loop() { await follow(); setTimeout(loop, 400); })();
})();
