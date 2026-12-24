(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const backdrop = $("uniaLiveBackdrop");
  if (!backdrop) return;

  const voiceMap = {
    comfort: "Kore", joy: "Aoede", leah: "Zephyr", betty: "Autonoe", sasha: "Erinome",
    reborns: "Charon", jayden: "Fenrir", peter: "Orus", ray: "Algieba", kelvin: "Schedar"
  };
  const languagePrompts = {
    auto: "Detect the language the user is speaking and reply naturally in that same language. Support English with either a US or UK accent, French, Kiswahili, and Kenyan Sheng. Understand natural code-switching between English, Kiswahili, and Sheng. Do not force a translation.",
    "en-US": "Speak only natural United States English with a clear, friendly US accent.",
    "en-GB": "Speak only natural United Kingdom English with a clear, friendly British accent. Use British vocabulary and phrasing.",
    "fr-FR": "Speak only natural French as used in France, with a clear, friendly French accent.",
    "sw-KE": "Speak natural Kiswahili as used in Kenya. Keep the conversation friendly and easy to understand."
  };

  let socket = null;
  let stream = null;
  let audioContext = null;
  let micSource = null;
  let processor = null;
  let silentGain = null;
  let activeSources = [];
  let playbackCursor = 0;
  let sessionReady = false;
  let ending = false;
  let micMuted = false;
  let live = false;

  const voiceSelect = $("uniaLiveVoice");
  const languageSelect = $("uniaLiveLanguage");
  const settingsSheet = $("uniaLiveSettingsSheet");
  const muteButton = $("uniaLiveMute");
  const endButton = $("uniaLiveEnd");
  const status = $("uniaLiveStatus");
  const transcript = $("uniaLiveTranscript");
  const orb = $("uniaLiveOrb");

  function setStatus(value) { status.textContent = value; }
  function appendTranscript(speaker, text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    const hint = transcript.querySelector(".unia-live-hint");
    if (hint) hint.remove();
    const line = document.createElement("p");
    line.className = "unia-live-line";
    const label = document.createElement("b");
    label.textContent = speaker + ": ";
    line.append(label, document.createTextNode(clean));
    transcript.append(line);
    transcript.scrollTop = transcript.scrollHeight;
  }
  function toBase64(bytes) {
    let binary = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      binary += String.fromCharCode(...bytes.subarray(i, i + step));
    }
    return btoa(binary);
  }
  function resampleTo16k(input, inputRate) {
    if (inputRate === 16000) {
      const same = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) same[i] = Math.max(-1, Math.min(1, input[i])) * 32767;
      return same;
    }
    const ratio = inputRate / 16000;
    const outputLength = Math.max(1, Math.floor(input.length / ratio));
    const output = new Int16Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let total = 0;
      for (let j = start; j < Math.max(start + 1, end); j++) total += input[Math.min(j, input.length - 1)];
      const sample = total / Math.max(1, end - start);
      output[i] = Math.max(-1, Math.min(1, sample)) * (sample < 0 ? 32768 : 32767);
    }
    return output;
  }
  function stopPlayback() {
    for (const source of activeSources) {
      try { source.stop(); } catch (_) {}
      try { source.disconnect(); } catch (_) {}
    }
    activeSources = [];
    playbackCursor = audioContext ? audioContext.currentTime : 0;
  }
  function playPcm(base64) {
    if (!audioContext || !base64) return;
    const binary = atob(base64);
    const count = Math.floor(binary.length / 2);
    const samples = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let value = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8);
      if (value >= 32768) value -= 65536;
      samples[i] = value / 32768;
    }
    const buffer = audioContext.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);
    const startAt = Math.max(audioContext.currentTime + 0.025, playbackCursor);
    source.start(startAt);
    playbackCursor = startAt + buffer.duration;
    activeSources.push(source);
    source.onended = () => {
      activeSources = activeSources.filter((item) => item !== source);
      try { source.disconnect(); } catch (_) {}
    };
  }
  function connectMicrophone() {
    micSource = audioContext.createMediaStreamSource(stream);
    processor = audioContext.createScriptProcessor(4096, 1, 1);
    silentGain = audioContext.createGain();
    silentGain.gain.value = 0;
    processor.onaudioprocess = (event) => {
      if (!live || micMuted || !sessionReady || !socket || socket.readyState !== WebSocket.OPEN) return;
      const pcm = resampleTo16k(event.inputBuffer.getChannelData(0), audioContext.sampleRate);
      const bytes = new Uint8Array(pcm.length * 2);
      const view = new DataView(bytes.buffer);
      for (let i = 0; i < pcm.length; i++) view.setInt16(i * 2, pcm[i], true);
      socket.send(JSON.stringify({
        realtimeInput: { audio: { data: toBase64(bytes), mimeType: "audio/pcm;rate=16000" } }
      }));
    };
    micSource.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioContext.destination);
  }
  function cleanupMedia() {
    sessionReady = false;
    live = false;
    micMuted = false;
    stopPlayback();
    if (processor) { processor.onaudioprocess = null; try { processor.disconnect(); } catch (_) {} processor = null; }
    if (micSource) { try { micSource.disconnect(); } catch (_) {} micSource = null; }
    if (silentGain) { try { silentGain.disconnect(); } catch (_) {} silentGain = null; }
    if (stream) { stream.getTracks().forEach((track) => track.stop()); stream = null; }
    if (audioContext) { const ctx = audioContext; audioContext = null; ctx.close().catch(() => {}); }
    orb.classList.remove("active");
    muteButton.textContent = "Mute";
  }
  function stopLive() {
    ending = true;
    const current = socket;
    socket = null;
    cleanupMedia();
    if (current && current.readyState < WebSocket.CLOSING) {
      try { current.close(1000, "User ended UNIA Live Voice"); } catch (_) {}
    }
    setStatus("Conversation ended");
    ending = false;
  }
  function handleMessage(event) {
    let message;
    try { message = JSON.parse(typeof event.data === "string" ? event.data : ""); }
    catch (_) { return; }
    if (message.setupComplete) {
      sessionReady = true;
      setStatus("UNIA is here — listening");
      if (!window.uniaGreetingSent && socket && socket.readyState === WebSocket.OPEN) {
        window.uniaGreetingSent = true;
        socket.send(JSON.stringify({clientContent:{turns:[{role:"user",parts:[{text:"Greet the user aloud warmly: Hello! I'm UNIA, your voice assistant from UNITY AI. I'm here and listening. What would you like to talk about? Then continue naturally."}]}],turnComplete:true}}));
        setStatus("UNIA is introducing itself…");
      }
      return;
    }
    if (message.error || message.serverError) {
      setStatus("The live connection was interrupted. Please end and restart the conversation.");
      return;
    }
    if (message.goAway) {
      setStatus("This session is ending. Start a new conversation to continue.");
      return;
    }
    const content = message.serverContent;
    if (!content) return;
    if (content.inputTranscription?.text) appendTranscript("You", content.inputTranscription.text);
    if (content.outputTranscription?.text) appendTranscript("UNIA", content.outputTranscription.text);
    if (content.interrupted) {
      stopPlayback();
      setStatus("Listening — go ahead");
    }
    const parts = content.modelTurn?.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        if (part.inlineData?.data && String(part.inlineData.mimeType || "").startsWith("audio/pcm")) {
          playPcm(part.inlineData.data);
        }
      }
    }
    if (content.turnComplete && !content.interrupted) {
      setStatus(micMuted ? "Microphone muted" : "Listening — speak naturally");
    }
  }
  async function startLive() {
    if (live) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.WebSocket || !window.AudioContext) {
      setStatus("Live Voice needs a modern browser with microphone support.");
      return;
    }
    setStatus("Connecting to UNIA…");
    try {
      const mediaPromise = navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      if (typeof window.unityGetLiveSessionToken !== "function") {
        throw new Error("Please reload UNITY AI and try again.");
      }
      stream = await mediaPromise;
      const credentials = await window.unityGetLiveSessionToken();
      audioContext = new AudioContext({ latencyHint: "interactive" });
      await audioContext.resume();
      live = true;
      connectMicrophone();

      const token = encodeURIComponent(credentials.token);
      const url = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" + token;
      socket = new WebSocket(url);
      socket.onopen = () => {
        const selectedLanguage = localStorage.getItem("unity_unia_live_language_v1") || languageSelect.value || "auto";
        const selectedVoiceId = localStorage.getItem("unity_unia_live_voice_v1") || voiceSelect.value || "comfort";
        const selectedVoice = voiceMap[selectedVoiceId] || "Kore";
        const languageCode = selectedLanguage === "auto" ? "" : selectedLanguage === "sw-KE" ? "sw" : selectedLanguage;
        const speechConfig = {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: selectedVoice } }
        };
        if (languageCode) speechConfig.languageCode = languageCode;
        const prompt = [
          "You are UNIA, the live voice assistant inside UNITY AI, created by BIG UNITY ENTERTAINMENT in Kenya.",
          "Be warm, natural, concise, helpful, and conversational. Do not sound like a scripted call centre.",
          "Your name is UNIA. If asked who you are, say you are UNIA by UNITY AI.",
          "Use the selected UNIA voice identity.",
          languagePrompts[selectedLanguage] || languagePrompts.auto,
          "The user may interrupt you at any time. Stop speaking immediately when interrupted.",
          "Do not claim you can access phone controls or perform actions unless a connected tool actually allows it."
        ].join(" ");
        socket.send(JSON.stringify({
          setup: {
            model: credentials.model || "models/gemini-live-1",
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: prompt }] }
          }
        }));
      };
      socket.onmessage = handleMessage;
      socket.onerror = () => setStatus("Live connection error. Check your connection and try again.");
      socket.onclose = () => {
        if (!ending) {
          cleanupMedia();
          setStatus("Disconnected. Tap Start conversation to reconnect.");
        }
      };
      orb.classList.add("active");
      setStatus("Opening your live conversation…");
    } catch (error) {
      cleanupMedia();
      setStatus(error?.message || "UNIA Live Voice could not start. Please try again.");
    }
  }

  function openPanel() {
    backdrop.hidden = false;
    transcript.innerHTML = '<p class="unia-live-hint">UNIA is getting ready to talk with you.</p>';
    window.uniaGreetingSent = false;
    setStatus("Connecting to UNIA…");
    startLive();
  }
  $("uniaLiveOpen")?.addEventListener("click", openPanel);
  $("uniaLiveSettingsToggle")?.addEventListener("click", () => {
    const savedVoice = localStorage.getItem("unity_unia_live_voice_v1") || "comfort";
    const savedLanguage = localStorage.getItem("unity_unia_live_language_v1") || "auto";
    voiceSelect.value = voiceMap[savedVoice] ? savedVoice : "comfort";
    languageSelect.value = languagePrompts[savedLanguage] ? savedLanguage : "auto";
    settingsSheet.hidden = !settingsSheet.hidden;
  });
  $("uniaLiveSettingsDone")?.addEventListener("click", () => {
    localStorage.setItem("unity_unia_live_voice_v1", voiceSelect.value);
    localStorage.setItem("unity_unia_live_language_v1", languageSelect.value);
    settingsSheet.hidden = true;
  });
  $("uniaLiveClose")?.addEventListener("click", () => { stopLive(); backdrop.hidden = true; });
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) { stopLive(); backdrop.hidden = true; }
  });
  endButton.addEventListener("click", stopLive);
  muteButton.addEventListener("click", () => {
    if (!live) return;
    micMuted = !micMuted;
    muteButton.textContent = micMuted ? "Unmute" : "Mute";
    muteButton.setAttribute("aria-label", micMuted ? "Unmute microphone" : "Mute microphone");
    setStatus(micMuted ? "Microphone muted" : "Listening — speak naturally");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !backdrop.hidden) { stopLive(); backdrop.hidden = true; }
  });
  window.addEventListener("pagehide", stopLive);
})();