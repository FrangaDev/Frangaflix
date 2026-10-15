"use strict";
// The default receiver can only fetch remote WebVTT subtitle URLs; local SRT files remain local.
window.FxCast = (() => {
  const el = (id) => document.getElementById(id),
    APP_ID = "CC1AD845";
  let ready = false,
    context = null,
    payload = null;
  const supportedSubtitle = (sub) => {
    const url = String(sub?.url || "");
    return (
      /^https:\/\//i.test(url) &&
      (/\.vtt(?:[?#]|$)/i.test(url) ||
        /vtt/i.test(String(sub.format || sub.type || sub.mime || "")))
    );
  };
  const setButton = (enabled, label = "▣ Transmitir") => {
    for (const id of ["player-cast", "detail-cast"]) {
      const button = el(id);
      if (!button) continue;
      button.disabled = id === "player-cast" ? !enabled : !ready;
      button.textContent = id === "detail-cast" ? "▣ Transmitir a TV" : label;
      button.title = enabled
        ? "Transmitir a un dispositivo Google Cast"
        : id === "detail-cast" && ready
          ? "Iniciá el reproductor propio para elegir una fuente y transmitirla"
          : "Google Cast no está disponible en este navegador";
    }
  };
  function initialize() {
    if (ready) return true;
    if (!window.cast?.framework || !window.chrome?.cast) return false;
    try {
      context = window.cast.framework.CastContext.getInstance();
      context.setOptions({
        receiverApplicationId: APP_ID,
        autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
      });
      ready = true;
      setButton(!!payload);
      context.addEventListener(
        window.cast.framework.CastContextEventType.CAST_STATE_CHANGED,
        (event) =>
          setButton(
            !!payload,
            event.castState === window.cast.framework.CastState.CONNECTED
              ? "▣ En TV"
              : "▣ Transmitir",
          ),
      );
      return true;
    } catch {
      return false;
    }
  }
  function update(next) {
    payload = next?.source?.url ? next : null;
    setButton(ready && !!payload);
  }
  function clear() {
    payload = null;
    setButton(false);
  }
  function language(sub) {
    const raw = String(sub?.lang || sub?.language || "es").toLowerCase();
    return raw === "spa" ? "es" : raw === "eng" ? "en" : raw;
  }
  function captionStyle() {
    const style = new chrome.cast.media.TextTrackStyle(),
      color = el("caption-color")?.value || "#ffffff",
      opacity = Math.max(
        0,
        Math.min(100, Number(el("caption-opacity")?.value) || 0),
      );
    style.foregroundColor = color;
    style.backgroundColor = el("caption-background")?.checked
      ? "#000000"
      : "#00000000";
    if (style.backgroundColor.length === 7)
      style.backgroundColor += Math.round(opacity * 2.55)
        .toString(16)
        .padStart(2, "0");
    style.fontScale = Math.max(
      0.5,
      Math.min(2, Number(el("caption-size")?.value || 26) / 26),
    );
    return style;
  }
  async function cast() {
    if (!payload) {
      el("player-status").textContent = "Elegí Frangaflix · propio y tocá Reproducir antes de transmitir.";
      return;
    }
    if (!initialize()) {
      el("player-status").textContent =
        "Google Cast no está disponible en este navegador.";
      return;
    }
    const video = payload.video,
      position = Number.isFinite(video?.currentTime) ? video.currentTime : 0;
    try {
      const session =
          context.getCurrentSession() || (await context.requestSession()),
        isHls = window.NativeSources?.kind?.(payload.source) === "hls",
        media = new chrome.cast.media.MediaInfo(
          payload.source.url,
          isHls
            ? "application/x-mpegURL"
            : payload.source.mime || payload.source.type || "video/mp4",
        ),
        metadata = new chrome.cast.media.GenericMediaMetadata();
      metadata.title = payload.media?.title || "Frangaflix";
      metadata.subtitle = payload.episode
        ? `Temporada ${payload.episode.season} · Episodio ${payload.episode.episode}`
        : "Frangaflix";
      if (payload.media?.poster)
        metadata.images = [new chrome.cast.Image(payload.media.poster)];
      media.metadata = metadata;
      const selected = payload.subtitles?.[Number(payload.selectedSubtitle)];
      if (supportedSubtitle(selected)) {
        const track = new chrome.cast.media.Track(
          1,
          chrome.cast.media.TrackType.TEXT,
        );
        track.trackContentId = selected.url;
        track.trackContentType = "text/vtt";
        track.subtype = chrome.cast.media.TextTrackType.SUBTITLES;
        track.name = selected.label || "Subtítulos";
        track.language = language(selected);
        media.tracks = [track];
        media.textTrackStyle = captionStyle();
      }
      const request = new chrome.cast.media.LoadRequest(media);
      request.currentTime = Math.max(0, position);
      request.autoplay = !video?.paused;
      if (media.tracks) request.activeTrackIds = [1];
      await session.loadMedia(request);
      el("player-status").textContent =
        selected && !media.tracks
          ? "Transmitiendo. Esta versión de subtítulos no es WebVTT, por eso no se pudo enviar al televisor."
          : "Transmitiendo al televisor" +
            (media.tracks ? " con subtítulos." : ".");
    } catch (error) {
      if (error !== chrome.cast.ErrorCode.CANCEL)
        el("player-status").textContent =
          "No pudimos iniciar la transmisión. Verificá que el Chromecast esté disponible y reintentá.";
    }
  }
  el("player-cast")?.addEventListener("click", cast);
  el("detail-cast")?.addEventListener("click", cast);
  if (!window.cast?.framework) {
    const sdk = document.createElement("script");
    sdk.src =
      "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
    sdk.async = true;
    document.head.append(sdk);
  }
  setTimeout(initialize, 0);
  return { initialize, update, clear, cast, supportedSubtitle };
})();
