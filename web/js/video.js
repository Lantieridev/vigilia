// Companion screen: shows the PC's YouTube video, muted, while its tab is out of sight there.
(() => {
  const box = document.getElementById("video");
  const stage = document.getElementById("stage");
  const show = (on) => {
    box.hidden = !on;
    stage.classList.toggle("watching", on);
    if (!on) box.classList.remove("big");
  };
  let player, ready = false, loaded = "", dismissed = "", seekedAt = 0, settled = 0;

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
        onError: () => { dismissed = loaded; show(false); },
      },
    });
  };
  const api = document.createElement("script");
  api.src = "https://www.youtube.com/iframe_api";
  document.head.append(api);

  box.addEventListener("click", () => box.classList.toggle("big")); // any tap: full screen and back

  async function follow() {
    const state = await fetch("/api/video").then((r) => r.json()).catch(() => ({}));
    if (!ready || !state.id || !state.hidden || state.id === dismissed) {
      if (!box.hidden && ready) player.pauseVideo();
      show(false);
      return;
    }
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
  (async function loop() { await follow(); setTimeout(loop, 400); })();
})();
