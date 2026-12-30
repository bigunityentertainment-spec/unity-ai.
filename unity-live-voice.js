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
  const choiceLayer = $("uniaLiveChoiceLayer");
  const choiceTitle = $("uniaLiveChoiceTitle");
  const choiceList = $("uniaLiveChoiceList");
  const voiceChoiceButton = $("uniaLiveVoiceChoice");
  const languageChoiceButton = $("uniaLiveLanguageChoice");
  const voiceOptions = [
    {group:"Female voices",items:[["comfort","Comfort","British English"],["joy","Joy","American English"],["leah","Leah","Australian English"],["betty","Betty","South African English"],["sasha","Sasha","French-accented English"]]},
    {group:"Male voices",items:[["reborns","Reborns","Indian English"],["jayden","Jayden","American English"],["peter","Peter","British English"],["ray","Ray","Australian English"],["kelvin","Kelvin","Kenyan English"]]}
  ];
  const languageOptions = [
    ["auto","Automatic","English, French, Kiswahili & Sheng"],
    ["en-US","English (US)","United States"],
    ["en-GB","English (UK)","United Kingdom"],
    ["fr-FR","French","Français"],
    ["sw-KE","Kiswahili","Kenya"]
  ];
  function closeChoiceLayer() {
    if (choiceLayer) choiceLayer.hidden = true;
  }
  function openChoiceLayer(kind) {
    if (!choiceLayer || !choiceList) return;
    const isVoice = kind === "voice";
    choiceTitle.textContent = isVoice ? "Choose your voice" : "Choose conversation language";
    choiceList.innerHTML = "";
    const selected = isVoice ? voiceSelect.value : languageSelect.value;
    const groups = isVoice ? voiceOptions : [{group:"Available languages",items:languageOptions}];
    groups.forEach(group => {
      const heading = document.createElement("div");
      heading.className = "unia-choice-group";
      heading.textContent = group.group;
      choiceList.appendChild(heading);
      group.items.forEach(item => {
        const [value,label,detail] = item;
        const option = document.createElement("button");
        option.type = "button";
        option.className = "unia-choice-option";
        option.setAttribute("aria-pressed",value === selected ? "true" : "false");
        option.innerHTML = '<span class="unia-choice-copy"><strong></strong><small></small></span><span class="unia-choice-check" aria-hidden="true"></span>';
        option.querySelector("strong").textContent = label;
        option.querySelector("small").textContent = detail;
        option.addEventListener("click",() => {
          if (isVoice) voiceSelect.value = value;
          else languageSelect.value = value;
          updateChoiceLabels();
          closeChoiceLayer();
        });
        choiceList.appendChild(option);
      });
    });
    choiceLayer.hidden = false;
  }
  function updateChoiceLabels() {
    if (voiceChoiceButton) {
      const selected = voiceOptions.flatMap(group => group.items).find(item => item[0] === voiceSelect.value);
      voiceChoiceButton.textContent = selected ? selected[1] + " — " + selected[2] : "Choose a voice";
    }
    if (languageChoiceButton) {
      const selected = languageOptions.find(item => item[0] === languageSelect.value);
      languageChoiceButton.textContent = selected ? selected[1] + (selected[2] ? " — " + selected[2] : "") : "Choose a language";
    }
  }
  voiceChoiceButton?.addEventListener("click",() => openChoiceLayer("voice"));
  languageChoiceButton?.addEventListener("click",() => openChoiceLayer("language"));
  $("uniaLiveChoiceClose")?.addEventListener("click",closeChoiceLayer);
  choiceLayer?.addEventListener("click",event => { if (event.target === choiceLayer) closeChoiceLayer(); });

  const controls = document.querySelector(".unia-live-controls");

  let mediaStream = null;
  let audioElement = null;
  let clientAi = null;
  let transport = null;
  let liveSession = null;
  let sdkPromise = null;
  let starting = false;
  let ending = false;
  let sessionGeneration = 0;
  let micMuted = false;
  let receiveTask = null;
  const transcriptRows = new Map();

  function addVoiceModeStyles() {
    if ($("unia-live-chat-style")) return;
    const style = document.createElement("style");
    style.id = "unia-live-chat-style";
    if (!$("uniaCloudFilterDefs")) {
      const defs = document.createElement("div");
      defs.id = "uniaCloudFilterDefs";
      defs.setAttribute("aria-hidden", "true");
      defs.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
      defs.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"><filter id="uniaCloudTexture" x="-25%" y="-25%" width="150%" height="150%"><feTurbulence type="fractalNoise" baseFrequency="0.009 0.016" numOctaves="3" seed="12" result="cloudNoise"><animate attributeName="baseFrequency" dur="16s" values="0.009 0.016;0.014 0.008;0.008 0.013;0.009 0.016" repeatCount="indefinite"/></feTurbulence><feDisplacementMap in="SourceGraphic" in2="cloudNoise" scale="34" xChannelSelector="R" yChannelSelector="G"/></filter></svg>';
      backdrop.appendChild(defs);
    }
    style.textContent = [
      ".unia-live-backdrop{position:fixed!important;inset:0!important;z-index:12000!important;background:#000!important;color:#fff!important;overflow:hidden!important;align-items:stretch!important}",
      ".unia-live-panel{position:relative!important;width:100%!important;height:100dvh!important;min-height:100dvh!important;display:flex!important;flex-direction:column!important;overflow:hidden!important;background:#000!important;padding:calc(13px + env(safe-area-inset-top)) 16px calc(12px + env(safe-area-inset-bottom))!important}",
      ".unia-live-header{position:relative!important;z-index:5!important;flex:0 0 58px!important;width:100%!important;max-width:900px!important;margin:0 auto!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important}",
      ".unia-live-close{width:48px!important;height:48px!important;flex:0 0 48px!important;border:0!important;border-radius:50%!important;background:#242427!important;color:#fff!important;font-size:0!important;display:grid!important;place-items:center!important}",
      ".unia-live-close:before{content:''!important;width:20px!important;height:14px!important;border-top:2px solid #fff!important;border-bottom:2px solid #fff!important;display:block!important}",
      ".unia-live-close:after{content:''!important;position:absolute!important;width:20px!important;border-top:2px solid #fff!important}",
      ".unia-live-brand{position:absolute!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;text-align:center!important;white-space:nowrap!important}",
      ".unia-live-brand strong{display:block!important;color:#fff!important;font-size:13px!important;letter-spacing:2px!important}",
      ".unia-live-brand small{display:block!important;margin-top:3px!important;color:#9b9ba3!important;font-size:10px!important}",
      ".unia-live-header-actions{display:flex!important;align-items:center!important;gap:4px!important;padding:4px!important;border-radius:999px!important;background:#242427!important}",
      ".unia-live-header-mark,.unia-live-captions-toggle{width:44px!important;height:44px!important;display:grid!important;place-items:center!important;border:0!important;border-radius:50%!important;background:transparent!important;color:#fff!important;font-size:21px!important}",
      ".unia-live-header-mark svg,.unia-live-captions-toggle svg{width:23px!important;height:23px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.9!important;stroke-linecap:round!important;stroke-linejoin:round!important}",
      ".unia-live-main{flex:1 1 auto!important;min-height:0!important;width:100%!important;max-width:900px!important;margin:0 auto!important;padding:8px 0 18px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;text-align:center!important;overflow:hidden!important}",
      ".unia-live-orb{position:relative!important;isolation:isolate!important;flex:0 0 auto!important;width:clamp(190px,54vw,270px)!important;height:clamp(190px,54vw,270px)!important;margin:0 auto 26px!important;overflow:hidden!important;border:1px solid #7eafff33!important;border-radius:50%!important;background:radial-gradient(ellipse at 70% 30%,#9ac8ff 0%,#5797fa 35%,#dceeff 62%,#8fb7f2 100%)!important;box-shadow:0 0 55px #3d82ed22!important}",
      ".unia-live-orb:before{content:''!important;position:absolute!important;inset:-18%!important;border-radius:50%!important;background:radial-gradient(ellipse at 25% 68%,#fff 0%,#f1f8ffed 16%,transparent 48%),radial-gradient(ellipse at 72% 28%,#9dccffee 0%,transparent 46%),radial-gradient(ellipse at 55% 70%,#c6e3ffee 0%,transparent 55%)!important;filter:url(#uniaCloudTexture) blur(8px)!important;animation:uniaCloudMist 11s ease-in-out infinite alternate!important;z-index:0!important;pointer-events:none!important}",
      ".unia-live-orb:after{content:''!important;position:absolute!important;inset:8%!important;border-radius:50%!important;background:radial-gradient(ellipse at 38% 42%,#ffffff99 0%,transparent 42%)!important;filter:blur(14px)!important;animation:uniaOrbGlow 4s ease-in-out infinite alternate!important;z-index:2!important;pointer-events:none!important}",
      ".unia-live-orb span{display:block!important;position:absolute!important;inset:-12%!important;border-radius:50%!important;pointer-events:none!important;filter:blur(13px)!important;z-index:1!important;will-change:transform!important}",
      ".unia-live-orb span:nth-child(1){background:radial-gradient(ellipse at 28% 66%,#fff 0%,#ffffff 13%,#eaf5ff 27%,#b9dcffdd 42%,transparent 66%)!important;filter:url(#uniaCloudTexture) blur(7px)!important;animation:uniaCloudFlowOne 8s ease-in-out infinite alternate!important}",
      ".unia-live-orb span:nth-child(2){background:radial-gradient(ellipse at 72% 28%,#c4e4ff 0%,#82baffee 19%,#579effbb 35%,transparent 63%)!important;filter:url(#uniaCloudTexture) blur(9px)!important;animation:uniaCloudFlowTwo 10s ease-in-out infinite alternate!important;mix-blend-mode:screen!important}",
      ".unia-live-orb span:nth-child(3){background:radial-gradient(ellipse at 50% 54%,#ffffffed 0%,#ffffff88 18%,#dceeff66 38%,transparent 62%)!important;filter:url(#uniaCloudTexture) blur(11px)!important;animation:uniaCloudFlowThree 7s ease-in-out infinite alternate!important}",
      ".unia-live-orb span:nth-child(4),.unia-live-orb span:nth-child(5){display:none!important}",
      ".unia-live-orb.active{box-shadow:0 0 85px #4b92ff40!important;animation:uniaOrbPulse 2.8s ease-in-out infinite!important}",
      "@keyframes uniaOrbDrift{0%{transform:translate(-5%,-2%) rotate(-8deg) scale(1)}100%{transform:translate(6%,4%) rotate(9deg) scale(1.08)}}",
      "@keyframes uniaCloudFlowOne{0%{transform:translate(-17%,12%) scale(1.03)}50%{transform:translate(10%,-8%) scale(1.16)}100%{transform:translate(20%,10%) scale(1.06)}}",
      "@keyframes uniaCloudFlowTwo{0%{transform:translate(18%,-12%) scale(1.08)}50%{transform:translate(-12%,8%) scale(1.18)}100%{transform:translate(-18%,-7%) scale(1.04)}}",
      "@keyframes uniaCloudFlowThree{0%{transform:translate(-8%,-13%) scale(.95);opacity:.35}100%{transform:translate(12%,13%) scale(1.18);opacity:.8}}",
      "@keyframes uniaCloudMist{0%{transform:translate3d(-8%,5%,0) scale(1)}50%{transform:translate3d(5%,-4%,0) scale(1.08)}100%{transform:translate3d(9%,6%,0) scale(1.02)}}",
      "@keyframes uniaOrbGlow{0%{opacity:.5;transform:scale(.92)}100%{opacity:1;transform:scale(1.08)}}",
      "@keyframes uniaOrbPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.025)}}",
      ".unia-live-main h1{margin:0!important;color:#fff!important;font-size:28px!important;font-weight:650!important;letter-spacing:1px!important}",
      ".unia-live-subtitle{margin:8px 0 0!important;color:#b4b4bc!important;font-size:14px!important}",
      ".unia-live-status{min-height:22px!important;margin:16px 0 0!important;color:#d2d2da!important;font-size:14px!important}",
      ".unia-live-transcript{width:min(100%,600px)!important;max-height:23dvh!important;min-height:54px!important;margin:16px 0 0!important;padding:12px 14px!important;overflow:auto!important;text-align:left!important;border:1px solid #33343a!important;border-radius:16px!important;background:#17171a!important}",
      ".unia-live-transcript[hidden]{display:none!important}",
      ".unia-live-hint{margin:0!important;color:#a4a4ac!important;text-align:center!important;font-size:12px!important}",
      ".unia-live-line{color:#f1f1f4!important;font-size:13px!important;line-height:1.55!important}",
      ".unia-live-line b{color:#b8d8ff!important}",
      ".unia-live-footnote{display:none!important}",
      ".unia-live-bottom-controls{position:relative!important;z-index:5!important;flex:0 0 auto!important;display:flex!important;align-items:center!important;gap:10px!important;width:100%!important;max-width:900px!important;margin:0 auto!important;padding:8px 4px 4px!important}",
      ".unia-live-composer{flex:1 1 auto!important;min-width:0!important;min-height:58px!important;display:flex!important;align-items:center!important;gap:10px!important;padding:5px 13px!important;border:1px solid #39393e!important;border-radius:999px!important;background:#242427!important;transition:border-radius .2s ease!important}",
      ".unia-live-composer.expanded{align-items:flex-end!important;border-radius:22px!important}",
      ".unia-live-expand{width:36px!important;height:42px!important;flex:0 0 36px!important;border:0!important;background:transparent!important;color:#fff!important;font-size:29px!important;font-weight:300!important;display:grid!important;place-items:center!important}",
      ".unia-live-text-input{width:100%!important;min-width:0!important;max-height:110px!important;min-height:36px!important;resize:none!important;overflow-y:auto!important;border:0!important;outline:0!important;background:transparent!important;color:#fff!important;font:inherit!important;font-size:15px!important;line-height:1.4!important;padding:8px 0!important}",
      ".unia-live-text-input::placeholder{color:#a6a6ad!important;opacity:1!important}",
      ".unia-live-mute,.unia-live-end{width:58px!important;height:58px!important;min-width:58px!important;min-height:58px!important;flex:0 0 58px!important;padding:0!important;display:grid!important;place-items:center!important;border:0!important;border-radius:50%!important;font-size:0!important}",
      ".unia-live-mute{background:#29292d!important;color:#fff!important;border:1px solid #44444b!important}",
      ".unia-live-mute.muted{background:#d33143!important;border-color:#d33143!important}",
      ".unia-live-mute svg{width:23px!important;height:23px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.8!important;stroke-linecap:round!important;stroke-linejoin:round!important}",
      ".unia-live-end{background:#fff!important;color:#111!important;font-size:30px!important;font-weight:300!important}",
      ".unia-live-settings-sheet{position:absolute!important;z-index:10!important;top:calc(74px + env(safe-area-inset-top))!important;left:16px!important;right:16px!important;width:auto!important;max-width:420px!important;box-sizing:border-box!important;margin:0 auto!important;padding:18px!important;border:1px solid #3b3b42!important;border-radius:18px!important;background:#242427!important;box-shadow:0 16px 50px #000b!important;overflow:hidden!important}",
      ".unia-live-settings-sheet[hidden]{display:none!important}",
      ".unia-live-settings-sheet label{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:8px!important;width:100%!important;min-width:0!important;box-sizing:border-box!important;margin:0 0 16px!important;color:#eee!important;font-size:13px!important}",
      ".unia-live-settings-sheet select{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;height:48px!important;box-sizing:border-box!important;margin:0!important;padding:0 36px 0 12px!important;border:1px solid #494951!important;border-radius:12px!important;background:#17171a!important;color:#fff!important;font:inherit!important;font-size:14px!important;line-height:normal!important}",
      ".unia-live-settings-sheet button{display:block!important;width:100%!important;max-width:100%!important;height:48px!important;box-sizing:border-box!important;margin:2px 0 0!important;padding:0 18px!important;border:0!important;border-radius:999px!important;background:#fff!important;color:#111!important;font-size:15px!important;font-weight:700!important}",
      ".unia-live-header-mark[aria-pressed=true],.unia-live-captions-toggle[aria-pressed=true]{background:#44444b!important}",
      "@media(max-width:420px){.unia-live-panel{padding-left:12px!important;padding-right:12px!important}.unia-live-orb{width:clamp(176px,54vw,218px)!important;height:clamp(176px,54vw,218px)!important}.unia-live-bottom-controls{gap:7px!important;padding-left:0!important;padding-right:0!important}.unia-live-mute,.unia-live-end{width:54px!important;height:54px!important;min-width:54px!important;min-height:54px!important;flex-basis:54px!important}.unia-live-composer{min-height:54px!important;padding:4px 10px!important}.unia-live-header-mark,.unia-live-captions-toggle{width:40px!important;height:40px!important}}",
      "@media(max-width:420px){.unia-live-settings-sheet{left:12px!important;right:12px!important;padding:16px!important;max-width:none!important}.unia-live-settings-sheet select{font-size:13px!important}}",
      "@media(prefers-reduced-motion:reduce){.unia-live-orb,.unia-live-orb:before,.unia-live-orb:after,.unia-live-orb span{animation:none!important}}"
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
    const requestPromise = window.unityGetLiveSessionToken(preferences.voice, preferences.language, preferences.identityId)
      .then((data) => {
        if (warmSessionKey === key) {
          warmSessionData = data;
          warmSessionAt = Date.now();
        }
        return data;
      })
      .catch((error) => {
        if (warmSessionKey === key) warmSessionData = null;
        throw error;
      })
      .finally(() => {
        if (warmSessionPromise === requestPromise) warmSessionPromise = null;
      });
    warmSessionPromise = requestPromise;
    return requestPromise;
  }

  function getPreferences() {
    const selectedVoiceId = localStorage.getItem("unity_unia_live_voice_v1") || "comfort";
    const selectedLanguage = localStorage.getItem("unity_unia_live_language_v1") || "auto";
    const identityNames = {
      comfort: "Comfort", joy: "Joy", leah: "Leah", betty: "Betty", sasha: "Sasha",
      reborns: "Reborns", jayden: "Jayden", peter: "Peter", ray: "Ray", kelvin: "Kelvin"
    };
    const accentNames = {
      comfort: "British English", joy: "American English", leah: "Australian English",
      betty: "South African English", sasha: "French-accented English",
      reborns: "Indian English", jayden: "American English", peter: "British English",
      ray: "Australian English", kelvin: "Kenyan English"
    };
    return {
      voice: voiceMap[selectedVoiceId] || "Kore",
      identity: identityNames[selectedVoiceId] || "Comfort",
      accent: accentNames[selectedVoiceId] || "British English",
      identityId: Object.prototype.hasOwnProperty.call(identityNames, selectedVoiceId) ? selectedVoiceId : "comfort",
      language: ["auto", "en-US", "en-GB", "fr-FR", "sw-KE"].includes(selectedLanguage) ? selectedLanguage : "auto"
    };
  }

  // The SDK is preloaded as the app opens. Once the signed-in user session is
  // ready, prepare a short-lived voice interaction/token in the background.
  // This does not open the voice panel, request microphone access or start audio.
  let voiceAuthReady = false;
  let voicePreparationPromise = null;

  async function prepareLiveVoice() {
    if (!voiceAuthReady) return;
    if (voicePreparationPromise) return voicePreparationPromise;
    const preferences = getPreferences();
    voicePreparationPromise = getWarmSession(preferences)
      .catch((error) => {
        console.warn("UNIA background voice preparation will retry when Live Voice opens:", error);
      })
      .finally(() => { voicePreparationPromise = null; });
    return voicePreparationPromise;
  }

  window.addEventListener("unity-ai-auth-ready", (event) => {
    voiceAuthReady = event.detail?.signedIn === true;
    if (!voiceAuthReady) {
      warmSessionData = null;
      warmSessionKey = "";
      warmSessionAt = 0;
      return;
    }
    void prepareLiveVoice();
  });

  // If authentication completed before this deferred module loaded, consume
  // the current state immediately instead of missing the startup event.
  if (window.__unityAuthReady?.signedIn === true) {
    voiceAuthReady = true;
    void prepareLiveVoice();
  }

  // If the app is resumed after being in the background, refresh an expired
  // preparation quietly. The real audio connection still waits for a user tap.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void prepareLiveVoice();
  });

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
    button.classList.toggle("muted", micMuted);
    button.setAttribute("aria-label", micMuted ? "Unmute microphone" : "Mute microphone");
    button.setAttribute("title", micMuted ? "Unmute microphone" : "Mute microphone");
    button.innerHTML = micMuted
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/><path d="m3 3 18 18"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>';
  }

  function stopLive(hidePanel, finalStatus) {
    // Invalidate every pending startup/connect callback before touching the UI.
    // A connection that finishes after the user taps X must never start audio.
    sessionGeneration += 1;
    starting = false;
    ending = false;
    const current = liveSession;
    liveSession = null;
    if (hidePanel) backdrop.hidden = true;
    closeChoiceLayer();
    if (settingsSheet) settingsSheet.hidden = true;
    cleanupMedia();
    setStatus(finalStatus || "Voice mode closed");
    if (current) {
      try {
        const closing = current.complete();
        Promise.resolve(closing).catch(error => console.warn("UNIA session close:", error));
      } catch (error) {
        console.warn("UNIA session close:", error);
      }
    }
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
    const attemptGeneration = ++sessionGeneration;
    const isCurrentAttempt = () => attemptGeneration === sessionGeneration && !backdrop.hidden;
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
      // X may have been tapped while permission, token creation or SDK loading was pending.
      if (!isCurrentAttempt()) {
        streamResult.getTracks().forEach(track => { try { track.stop(); } catch (_) {} });
        return;
      }
      // Each provider interaction is single-use. Do not reuse its token on a later call.
      if (warmSessionData === credentials) {
        warmSessionData = null;
        warmSessionKey = "";
        warmSessionAt = 0;
      }
      mediaStream = streamResult;
      mediaStream.getAudioTracks().forEach((track) => { track.enabled = !micMuted; });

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
      const connectedSession = await clientAi.interactions.connect(
        credentials.interactionId,
        { transport, api_version: "v1beta" },
        { timeout_ms: 30000 }
      );
      if (!isCurrentAttempt()) {
        try {
          const closing = connectedSession.complete();
          Promise.resolve(closing).catch(error => console.warn("Late UNIA connection close:", error));
        } catch (error) {
          console.warn("Late UNIA connection close:", error);
        }
        // stopLive already released this attempt's microphone. Do not touch shared
        // globals here: the user may have reopened voice mode in a newer session.
        return;
      }
      liveSession = connectedSession;

      starting = false;
      orb.classList.add("active");
      setStatus("Listening — speak naturally");
      receiveTask = receiveEvents(liveSession);

      try { await audioElement.play(); } catch (_) {
        setStatus("Voice is connected. Tap the screen once to enable sound.");
      }

      if (credentials.model !== "gemini-live-duplex-1" && isCurrentAttempt() && liveSession === connectedSession) {
        await connectedSession.send("Speak your opening greeting aloud immediately, without waiting for the user to speak first. Introduce yourself by your selected voice identity: Hello, I'm " + preferences.identity + " from UNITY AI. Ask warmly what the user would like to talk about today. Keep your assigned accent and voice character throughout the conversation.");
      }
    } catch (error) {
      if (!isCurrentAttempt()) {
        // The close handler already cleaned up this cancelled attempt. A newer
        // session may now own the shared media elements, so leave them untouched.
        return;
      }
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
    // A new open gets its own generation; late work from a previous open is stale.
    sessionGeneration += 1;
    starting = false;
    ending = false;
    backdrop.hidden = false;
    const preferences = getPreferences();
    const identity = $("uniaLiveIdentity");
    if (identity) identity.textContent = preferences.identity + " · " + preferences.accent;
    const captionsButton = $("uniaLiveCaptionsToggle");
    if (captionsButton) captionsButton.setAttribute("aria-pressed", transcript.hidden ? "false" : "true");
    showHint("Your live captions will appear here.");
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
    micMuted = !micMuted;
    if (liveSession && liveSession.transport) {
      liveSession.transport.setAudioEnabled(!micMuted);
    }
    if (mediaStream) {
      mediaStream.getAudioTracks().forEach((track) => { track.enabled = !micMuted; });
    }
    updateMicButton();
    setStatus(micMuted ? "Microphone muted" : "Listening — speak naturally");
  });

  $("uniaLiveOpen")?.addEventListener("click", openPanel);
  closeButton?.addEventListener("click", async () => {
    await stopLive(true);
    $("openSidebar")?.click();
  });
  $("uniaLiveEnd")?.addEventListener("click", () => { void stopLive(true); });
  settingsToggle?.addEventListener("click", () => {
    const prefs = getPreferences();
    voiceSelect.value = voiceMap[prefs.identityId] ? prefs.identityId : "comfort";
    languageSelect.value = prefs.language;
    updateChoiceLabels();
    settingsSheet.hidden = !settingsSheet.hidden;
    settingsToggle.setAttribute("aria-pressed", settingsSheet.hidden ? "false" : "true");
  });
  $("uniaLiveSettingsDone")?.addEventListener("click", () => {
    localStorage.setItem("unity_unia_live_voice_v1", voiceSelect.value);
    localStorage.setItem("unity_unia_live_language_v1", languageSelect.value);
    const prefs = getPreferences();
    const identity = $("uniaLiveIdentity");
    if (identity) identity.textContent = prefs.identity + " · " + prefs.accent;
    settingsSheet.hidden = true;
    settingsToggle.setAttribute("aria-pressed", "false");
    warmSessionData = null;
    warmSessionKey = "";
    warmSessionAt = 0;
    void prepareLiveVoice();
    setStatus("Voice preferences saved for the next session");
  });

  $("uniaLiveCaptionsToggle")?.addEventListener("click", () => {
    transcript.hidden = !transcript.hidden;
    $("uniaLiveCaptionsToggle").setAttribute("aria-pressed", transcript.hidden ? "false" : "true");
    $("uniaLiveCaptionsToggle").setAttribute("aria-label", transcript.hidden ? "Show captions" : "Hide captions");
  });

  const textInput = $("uniaLiveTextInput");
  const composer = $("uniaLiveComposer");
  $("uniaLiveTextExpand")?.addEventListener("click", () => {
    composer?.classList.toggle("expanded");
    textInput?.focus();
  });
  textInput?.addEventListener("input", () => {
    textInput.style.height = "36px";
    textInput.style.height = Math.min(textInput.scrollHeight, 110) + "px";
  });
  textInput?.addEventListener("keydown", async (event) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    const message = textInput.value.trim();
    if (!message) return;
    if (!liveSession) {
      setStatus("UNIA is still connecting. You can speak as soon as the connection is ready.");
      return;
    }
    if (warmSessionData?.model === "gemini-live-duplex-1") {
      setStatus("This live English session accepts spoken input. Please speak instead of typing.");
      return;
    }
    const line = document.createElement("p");
    line.className = "unia-live-line";
    const label = document.createElement("b");
    label.textContent = "You: ";
    line.appendChild(label);
    line.appendChild(document.createTextNode(message));
    const hint = transcript.querySelector(".unia-live-hint");
    if (hint) hint.remove();
    transcript.appendChild(line);
    transcript.hidden = false;
    $("uniaLiveCaptionsToggle")?.setAttribute("aria-pressed", "true");
    try {
      await liveSession.send(message);
      textInput.value = "";
      textInput.style.height = "36px";
      composer?.classList.remove("expanded");
      setStatus("Listening — speak naturally");
    } catch (error) {
      setStatus("Your message could not be sent. Please try again.");
      console.warn("UNIA text turn failed:", error);
    }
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

  loadSdk().catch((error) => {
    console.warn("UNIA voice engine preload will retry when voice mode opens:", error);
    sdkPromise = null;
  });

  // Create a provider interaction only after the user starts live voice.
  // This avoids unused background sessions consuming provider capacity.
})();