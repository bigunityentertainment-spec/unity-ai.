(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const backdrop = $("uniaLiveBackdrop");
  if (!backdrop) return;

  const voiceMap = {
    comfort: "Kore", joy: "Laomedeia", leah: "Achernar", betty: "Gacrux", sasha: "Sulafat",
    reborns: "Algenib", jayden: "Enceladus", peter: "Charon", ray: "Algieba", kelvin: "Iapetus"
  };

  const status = $("uniaLiveStatus");
  const transcript = $("uniaLiveTranscript");
  const orb = $("uniaLiveOrb");
  const voiceSelect = $("uniaLiveVoice");
  const languageSelect = $("uniaLiveLanguage");
  const settingsSheet = $("uniaLiveSettingsSheet");
  const closeButton = $("uniaLiveClose");
  const settingsToggle = $("uniaLiveSettingsToggle");
  const controls = document.querySelector(".unia-live-controls");

  let mediaStream = null;
  let audioElement = null;
  let clientAi = null;
  let transport = null;
  let liveSession = null;
  let sdkPromise = null;
  let starting = false;
  let ending = false;
  let micMuted = false;
  let receiveTask = null;
  const transcriptRows = new Map();

  function addVoiceModeStyles() {
    if ($("unia-live-chat-style")) return;
    const style = document.createElement("style");
    style.id = "unia-live-chat-style";
    style.textContent = [
      ".unia-live-backdrop{background:#05070c!important;align-items:stretch!important}",
      ".unia-live-panel{min-height:100dvh!important;background:radial-gradient(ellipse at 50% 38%,#172f4d 0%,#0a1320 45%,#05070c 82%)!important;padding:calc(14px + env(safe-area-inset-top)) 18px calc(18px + env(safe-area-inset-bottom))!important}",
      ".unia-live-header{grid-template-columns:44px 1fr 38px!important}",
      ".unia-live-close{width:42px!important;height:42px!important;border-radius:14px!important;background:#111d2c!important;border:1px solid #314762!important}",
      ".unia-live-header small{color:#9eb2c9!important}",
      ".unia-live-main{max-width:700px!important;min-height:calc(100dvh - 90px)!important;justify-content:center!important;padding:20px 0!important}",
      ".unia-live-orb{width:178px!important;height:178px!important;margin:0 auto 24px!important}",
      ".unia-live-orb.active{box-shadow:0 0 100px #368ee977,inset 0 0 45px #6dbaff45!important}",
      ".unia-live-main h1{font-size:34px!important;letter-spacing:2px!important}",
      ".unia-live-subtitle{margin-top:8px!important;color:#b1c2d7!important;font-size:14px!important}",
      ".unia-live-status{min-height:24px!important;margin:18px 0 12px!important;color:#91c9ff!important;font-size:14px!important}",
      ".unia-live-transcript{width:100%!important;max-width:600px!important;min-height:90px!important;max-height:28dvh!important;margin:6px 0 24px!important;padding:16px!important;background:#081321aa!important;border:1px solid #263b54!important;border-radius:18px!important}",
      ".unia-live-hint{color:#91a5bd!important;font-size:13px!important}",
      ".unia-live-line{margin:0 0 12px!important;color:#edf4fc!important;font-size:14px!important;line-height:1.6!important}",
      ".unia-live-line b{color:#8fc7ff!important}",
      ".unia-live-controls{width:100%!important;display:flex!important;justify-content:center!important;gap:10px!important}",
      ".unia-live-mute{width:max-content!important;min-width:190px!important;max-width:100%!important;min-height:54px!important;height:54px!important;padding:0 23px!important;border-radius:999px!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:11px!important;white-space:nowrap!important;background:#1a2b42!important;border:1px solid #476487!important;color:#fff!important;font-size:14px!important;font-weight:650!important;box-shadow:0 8px 26px #0003!important}",
      ".unia-live-mute svg{width:20px!important;height:20px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.8!important;stroke-linecap:round!important;stroke-linejoin:round!important}",
      ".unia-live-end{display:none!important}",
      ".unia-live-footnote{margin-top:17px!important;color:#7e93ad!important;font-size:11px!important}",
      ".unia-live-settings-sheet{position:absolute!important;z-index:3!important;top:calc(68px + env(safe-area-inset-top))!important;right:18px!important;width:min(320px,calc(100vw - 36px))!important;padding:16px!important;border:1px solid #344a64!important;border-radius:18px!important;background:#101b2a!important;box-shadow:0 16px 50px #0009!important}",
      ".unia-live-settings-sheet[hidden]{display:none!important}",
      ".unia-live-settings-sheet label{display:flex!important;flex-direction:column!important;gap:7px!important;margin-bottom:13px!important;color:#bdc9d8!important;font-size:12px!important}",
      ".unia-live-settings-sheet select{height:42px!important;padding:0 10px!important;border:1px solid #334861!important;border-radius:10px!important;background:#0b1420!important;color:#f4f7fb!important}",
      ".unia-live-settings-sheet button{padding:9px 18px!important;border:1px solid #4773a0!important;border-radius:10px!important;background:#1b3b5c!important;color:#fff!important}",
      "@media(max-width:480px){.unia-live-panel{padding-left:15px!important;padding-right:15px!important}.unia-live-orb{width:158px!important;height:158px!important}.unia-live-transcript{max-height:26dvh!important}}",
      "@media(prefers-reduced-motion:reduce){.unia-live-orb span{animation:none!important}}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function setStatus(message) {
    if (status) status.textContent = String(message || "");
  }

  function showHint(message) {
    transcript.replaceChildren();
    const hint = document.createElement("p");
    hint.className = "unia-live-hint";
    hint.textContent = message;
    transcript.appendChild(hint);
    transcriptRows.clear();
  }

  function addTranscriptEvent(event) {
    const type = String(event.event_type || "");
    if (!type.startsWith("output.transcript.")) return;
    const id = String(event.transcript_id || "default-" + (event.source || "model"));
    const speaker = event.source === "user" ? "You" : "UNIA";
    let line = transcriptRows.get(id);

    if (!line && (type.endsWith(".start") || type.endsWith(".delta") || type.endsWith(".stop"))) {
      const hint = transcript.querySelector(".unia-live-hint");
      if (hint) hint.remove();
      line = document.createElement("p");
      line.className = "unia-live-line";
      const label = document.createElement("b");
      label.textContent = speaker + ": ";
      line.appendChild(label);
      line.appendChild(document.createTextNode(""));
      transcript.appendChild(line);
      transcriptRows.set(id, line);
    }
    if (line && typeof event.text === "string" && type.endsWith(".delta")) {
      line.lastChild.textContent += event.text;
      transcript.scrollTop = transcript.scrollHeight;
    }
    if (type.endsWith(".stop")) transcriptRows.delete(id);
  }

  async function loadSdk() {
    if (!sdkPromise) {
      sdkPromise = import("https://esm.sh/@google/genai@3.7.0?bundle");
    }
    return sdkPromise;
  }

  let warmSessionPromise = null;
  let warmSessionData = null;
  let warmSessionKey = "";
  let warmSessionAt = 0;

  function preferenceKey(preferences) {
    return [preferences.voice, preferences.language, preferences.identityId].join("|");
  }

  async function getWarmSession(preferences) {
    const key = preferenceKey(preferences);
    if (warmSessionData && warmSessionKey === key && Date.now() - warmSessionAt < 45000) {
      const expiry = warmSessionData.expiresAt ? new Date(warmSessionData.expiresAt).getTime() : 0;
      if (!expiry || expiry > Date.now() + 15000) return warmSessionData;
    }
    if (warmSessionPromise && warmSessionKey === key) return warmSessionPromise;
    warmSessionKey = key;
    warmSessionPromise = window.unityGetLiveSessionToken(preferences.voice, preferences.language, preferences.identityId)
      .then((data) => {
        warmSessionData = data;
        warmSessionAt = Date.now();
        return data;
      })
      .catch((error) => {
        warmSessionData = null;
        throw error;
      })
      .finally(() => { warmSessionPromise = null; });
    return warmSessionPromise;
  }

  function prewarmVoiceSession() {
    if (document.hidden || typeof window.unityGetLiveSessionToken !== "function") return;
    const preferences = getPreferences();
    getWarmSession(preferences).catch((error) => {
      console.debug("UNIA session prewarm deferred:", error && error.message ? error.message : error);
    });
  }

  function getPreferences() {
    const selectedVoiceId = localStorage.getItem("unity_unia_live_voice_v1") || "comfort";
    const selectedLanguage = localStorage.getItem("unity_unia_live_language_v1") || "auto";
    const identityNames = {
      comfort: "Comfort", joy: "Joy", leah: "Leah", betty: "Betty", sasha: "Sasha",
      reborns: "Reborns", jayden: "Jayden", peter: "Peter", ray: "Ray", kelvin: "Kelvin"
    };
    return {
      voice: voiceMap[selectedVoiceId] || "Kore",
      identity: identityNames[selectedVoiceId] || "Comfort",
      identityId: Object.prototype.hasOwnProperty.call(identityNames, selectedVoiceId) ? selectedVoiceId : "comfort",
      language: ["auto", "en-US", "en-GB", "fr-FR", "sw-KE"].includes(selectedLanguage) ? selectedLanguage : "auto"
    };
  }

  function cleanupMedia() {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => {
        try { track.stop(); } catch (_) {}
      });
      mediaStream = null;
    }
    if (audioElement) {
      try { audioElement.pause(); } catch (_) {}
      audioElement.srcObject = null;
    }
    transport = null;
    clientAi = null;
    orb.classList.remove("active");
    micMuted = false;
    updateMicButton();
  }

  function updateMicButton() {
    const button = $("uniaLiveMute");
    if (!button) return;
    button.setAttribute("aria-label", micMuted ? "Resume microphone" : "Pause microphone");
    button.innerHTML = micMuted
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9v3a3 3 0 0 0 5.2 2"/><path d="M15 9V5a3 3 0 0 0-5.8-1"/><path d="M5 11v1a7 7 0 0 0 12 4.9M19 11v1"/><path d="m3 3 18 18"/><path d="M12 19v3M8 22h8"/></svg><span>Resume microphone</span>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg><span>Pause microphone</span>';
  }

  async function stopLive(hidePanel, finalStatus) {
    if (ending) return;
    ending = true;
    starting = false;
    const current = liveSession;
    liveSession = null;
    if (current) {
      try { await current.complete(); } catch (error) { console.warn("UNIA session close:", error); }
    }
    cleanupMedia();
    if (hidePanel) backdrop.hidden = true;
    ending = false;
    setStatus(finalStatus || "Voice mode closed");
  }

  async function receiveEvents(session) {
    try {
      for await (const rawEvent of session.receive()) {
        if (ending || liveSession !== session) break;
        const event = rawEvent && typeof rawEvent === "object" ? rawEvent : {};
        addTranscriptEvent(event);

        if (event.event_type === "interaction.status_update") {
          const state = String(event.status || "");
          if (state === "in_progress") setStatus("UNIA is responding…");
          else if (state === "idle") setStatus(micMuted ? "Microphone paused" : "Listening — your turn");
          else if (state === "failed") setStatus("UNIA's live session reported a service error.");
          else if (state === "completed" || state === "cancelled") setStatus("Voice session ended");
        } else if (event.event_type === "output.interrupted") {
          setStatus("Listening — go ahead");
        } else if (event.event_type === "interaction.requires_reconnection") {
          setStatus("The connection was interrupted. Close voice mode and reopen it.");
        } else if (event.event_type === "error") {
          const detail = event.error && event.error.message ? event.error.message : event.message;
          setStatus(detail ? "Voice error: " + String(detail).slice(0, 140) : "UNIA encountered a voice service error.");
        }
      }
      if (!ending && liveSession === session) {
        await stopLive(false, "The live connection closed. Close voice mode and try again.");
      }
    } catch (error) {
      if (!ending && liveSession === session) {
        await stopLive(false, "Voice connection interrupted: " + (error && error.message ? error.message : "please try again"));
      }
    }
  }

  async function startLive() {
    if (starting || liveSession || ending) return;
    starting = true;
    showHint("Connecting securely to UNIA…");
    setStatus("Requesting microphone permission…");

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("This browser does not support microphone access. Open UNITY AI in Chrome.");
      }
      if (typeof window.unityGetLiveSessionToken !== "function") {
        throw new Error("The UNITY AI voice service did not load. Refresh the app and try again.");
      }

      const preferences = getPreferences();
      setStatus("Preparing your microphone and UNIA together…");

      // Start all independent setup work at the same time to reduce startup delay.
      const [streamResult, credentials, sdk] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        }),
        getWarmSession(preferences),
        loadSdk()
      ]);
      mediaStream = streamResult;

      if (!credentials || !credentials.interactionId || !credentials.authToken) {
        throw new Error("The voice service did not return a valid session.");
      }

      setStatus("Connecting to UNIA…");
      if (!sdk.GoogleGenAI || !sdk.InteractionWebRTCTransport) {
        throw new Error("The UNIA voice engine could not be loaded. Check your internet connection.");
      }

      audioElement = $("uniaLiveRemoteAudio");
      if (!audioElement) {
        audioElement = document.createElement("audio");
        audioElement.id = "uniaLiveRemoteAudio";
        audioElement.autoplay = true;
        audioElement.playsInline = true;
        audioElement.setAttribute("playsinline", "");
        audioElement.style.display = "none";
        backdrop.appendChild(audioElement);
      }

      clientAi = new sdk.GoogleGenAI({
        apiKey: credentials.authToken,
        apiVersion: "v1beta"
      });
      transport = new sdk.InteractionWebRTCTransport({
        mediaStream,
        audioElement
      });

      setStatus("Connecting to UNIA…");
      liveSession = await clientAi.interactions.connect(
        credentials.interactionId,
        { transport, api_version: "v1beta" },
        { timeout_ms: 30000 }
      );

      starting = false;
      orb.classList.add("active");
      setStatus("Listening — speak naturally");
      receiveTask = receiveEvents(liveSession);

      try { await audioElement.play(); } catch (_) {
        setStatus("Voice is connected. Tap the screen once to enable sound.");
      }

      await liveSession.send("Speak your opening greeting aloud immediately, without waiting for the user to speak first. Introduce yourself by your selected voice identity: Hello, I'm " + preferences.identity + " from UNITY AI. Ask warmly what the user would like to talk about today. Keep your assigned accent and voice character throughout the conversation.");
    } catch (error) {
      const name = error && error.name ? error.name : "";
      let message = error && error.message ? error.message : "UNIA voice mode could not start.";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        message = "Microphone permission was blocked. Allow microphone access for this site in Chrome, then reopen voice mode.";
      } else if (name === "NotFoundError") {
        message = "No microphone was found on this device.";
      } else if (name === "NotReadableError") {
        message = "The microphone is being used by another app. Close that app and try again.";
      }
      console.error("UNIA voice mode failed:", error);
      liveSession = null;
      cleanupMedia();
      starting = false;
      showHint(message);
      setStatus(message);
    }
  }

  function openPanel() {
    backdrop.hidden = false;
    showHint("UNIA is joining the conversation…");
    setStatus("Starting voice mode…");
    startLive();
  }

  addVoiceModeStyles();
  const brandSmall = document.querySelector(".unia-live-brand small");
  if (brandSmall) brandSmall.textContent = "Voice mode";
  const subtitle = document.querySelector(".unia-live-subtitle");
  if (subtitle) subtitle.textContent = "Talk naturally with UNIA";
  const footnote = document.querySelector(".unia-live-footnote");
  if (footnote) footnote.textContent = "Voice mode · Speak naturally. Interrupt UNIA whenever you like.";

  if (controls) {
    controls.innerHTML = '<button class="unia-live-mute" id="uniaLiveMute" type="button" aria-label="Pause microphone"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg><span>Pause microphone</span></button>';
  }

  const muteButton = $("uniaLiveMute");
  muteButton?.addEventListener("click", () => {
    if (!liveSession || !liveSession.transport) return;
    micMuted = !micMuted;
    liveSession.transport.setAudioEnabled(!micMuted);
    updateMicButton();
    setStatus(micMuted ? "Microphone paused" : "Listening — speak naturally");
  });

  $("uniaLiveOpen")?.addEventListener("click", openPanel);
  closeButton?.addEventListener("click", () => { void stopLive(true); });
  settingsToggle?.addEventListener("click", () => {
    const prefs = getPreferences();
    const voiceId = localStorage.getItem("unity_unia_live_voice_v1") || "comfort";
    voiceSelect.value = voiceMap[voiceId] ? voiceId : "comfort";
    languageSelect.value = prefs.language;
    settingsSheet.hidden = !settingsSheet.hidden;
  });
  $("uniaLiveSettingsDone")?.addEventListener("click", () => {
    localStorage.setItem("unity_unia_live_voice_v1", voiceSelect.value);
    localStorage.setItem("unity_unia_live_language_v1", languageSelect.value);
    settingsSheet.hidden = true;
    setStatus("Voice preferences saved for the next session");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !backdrop.hidden) void stopLive(true);
  });
  backdrop.addEventListener("click", () => {
    if (audioElement && audioElement.paused && liveSession) {
      audioElement.play().catch(() => {});
    }
  });
  window.addEventListener("pagehide", () => { void stopLive(false); });

  updateMicButton();

  // Warm the voice SDK while the app is open, before the user taps voice mode.
  // This removes the SDK download from the critical tap-to-connect path.
  loadSdk().catch((error) => {
    console.warn("UNIA voice engine preload will retry when voice mode opens:", error);
    sdkPromise = null;
  });

  // Create a short-lived, user-authenticated session before the user taps voice mode.
  // The selected identity is included, so each voice can be prewarmed separately.
  if (document.readyState === "complete") {
    setTimeout(prewarmVoiceSession, 1200);
  } else {
    window.addEventListener("load", () => setTimeout(prewarmVoiceSession, 1200), { once: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (!warmSessionData || Date.now() - warmSessionAt > 30000)) {
      setTimeout(prewarmVoiceSession, 300);
    }
  });
})();