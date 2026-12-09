import React, { forwardRef, useImperativeHandle, useRef } from "react";
import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  RTCRtpSender,
  RTCRtpReceiver,
  MediaStream,
  mediaDevices,
} from "react-native-webrtc";
import { Platform } from "react-native";
import InCallManager from "react-native-incall-manager";
import { WebRtcBridge as ToneBridge } from "./WebRtcBridge";

/**
 * Native WebRTC engine (react-native-webrtc). Same sendMessage(action, payload)
 * / onMessage contract as the WebView bridge, so CallContext barely changes.
 * The hidden WebView bridge is kept only for ringtones/tones (never for RTC).
 */

const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

const TONE_ACTIONS = new Set([
  "START_OUTGOING_RING",
  "START_INCOMING_RING",
  "STOP_RINGING",
]);

const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

const VIDEO_CONSTRAINTS = {
  facingMode: "user",
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30, max: 30 },
};

export const NativeRtcBridge = forwardRef(({ onMessage }, ref) => {
  const toneRef = useRef(null);
  const s = useRef({
    pc: null,
    local: null,
    remote: null,
    ice: DEFAULT_ICE_SERVERS,
    queued: [],
    pendingSdp: null,
    callId: null,
    callType: "audio",
    offerFor: null,
    processedOffer: null,
    processedAnswer: null,
    queue: Promise.resolve(),
    remoteVersion: 0,
    localVersion: 0,
    needsNegotiation: false,
    statsTimer: null,
  }).current;

  const emit = (data) => {
    try {
      onMessage && onMessage(data);
    } catch {}
  };

  const serializeSdp = (d) => (d ? { type: d.type, sdp: d.sdp } : null);

  const tuneSenders = (pc) => {
    pc.getSenders().forEach(async (sender) => {
      try {
        if (!sender.track || !sender.getParameters) return;
        const params = sender.getParameters();
        if (!params.encodings || !params.encodings.length) {
          params.encodings = [{}];
        }
        if (sender.track.kind === "video") {
          params.encodings[0].maxBitrate = 1500000;
          params.encodings[0].maxFramerate = 30;
          params.degradationPreference = "maintain-framerate";
        } else {
          params.encodings[0].maxBitrate = 40000;
        }
        await sender.setParameters(params);
      } catch (e) {
        // best-effort tuning only
      }
    });
  };

  // iOS: answering from CallKit ends the CallKit call a moment later, and the system
  // then deactivates the audio session. Start ours now and once more after that settles.
  const startAudioSession = (callType) => {
    const media = callType === "video" ? "video" : "audio";
    InCallManager.start({ media });
    if (Platform.OS === "ios") {
      setTimeout(() => {
        if (s.pc) InCallManager.start({ media });
      }, 1200);
    }
  };

  const reportMediaGaps = (callType) => {
    if (!s.local || s.local.getAudioTracks().length === 0) {
      emit({ type: "MEDIA_WARNING", code: "no_mic", message: "No microphone" });
    }
    if (callType === "video" && (!s.local || s.local.getVideoTracks().length === 0)) {
      emit({ type: "MEDIA_WARNING", code: "no_camera", message: "No camera" });
    }
  };

  const acquireMedia = async (callType) => {
    if (s.local && s.local.getTracks().some((t) => t.readyState === "live")) {
      return s.local;
    }
    try {
      s.local = await mediaDevices.getUserMedia({
        audio: AUDIO_CONSTRAINTS,
        video: callType === "video" ? VIDEO_CONSTRAINTS : false,
      });
    } catch (err) {
      if (callType === "video") {
        try {
          s.local = await mediaDevices.getUserMedia({
            audio: AUDIO_CONSTRAINTS,
            video: { facingMode: "user", width: 640, height: 480 },
          });
        } catch {
          try {
            s.local = await mediaDevices.getUserMedia({
              audio: AUDIO_CONSTRAINTS,
              video: false,
            });
          } catch (e2) {
            emit({ type: "MEDIA_WARNING", message: e2?.message });
            s.local = null;
            reportMediaGaps(callType);
            return null;
          }
        }
      } else {
        emit({ type: "MEDIA_WARNING", message: err?.message });
        s.local = null;
        reportMediaGaps(callType);
        return null;
      }
    }
    s.facing = "user";
    emit({ type: "LOCAL_FACING", facing: s.facing });
    emitLocal();
    reportMediaGaps(callType);
    return s.local;
  };

  // Every kind the call needs gets an m-line even when we cannot send it (camera
  // denied / busy): without a video m-line in the offer, the caller could never
  // RECEIVE the other side's video either.
  // The answering side passes addReceivers=false: the offer creates its m-lines,
  // and extra receive-only transceivers would dangle as unused m-lines later.
  const attach = (pc, stream, callType, addReceivers = true) => {
    const existing = pc.getSenders().map((x) => x.track);
    if (stream) {
      stream.getTracks().forEach((t) => {
        if (!existing.includes(t)) pc.addTrack(t, stream);
      });
    }
    if (!addReceivers) return;
    const kinds = callType === "video" ? ["audio", "video"] : ["audio"];
    kinds.forEach((kind) => {
      const has = pc
        .getTransceivers()
        .some((t) => (t.sender?.track?.kind || t.receiver?.track?.kind) === kind);
      if (!has) {
        try {
          pc.addTransceiver(kind, { direction: "recvonly" });
        } catch {}
      }
    });
  };

  // AV1 / VP9 decode in software on many phones and stutter: prefer VP8 / H.264.
  // Only the offerer sets preferences, and only to codecs this device can both
  // send and receive (a list the other side cannot match would make the answer
  // reject the video m-line - an "audio only" video call).
  const preferCodecs = (pc) => {
    try {
      const send = RTCRtpSender.getCapabilities?.("video")?.codecs || [];
      const recv = RTCRtpReceiver?.getCapabilities?.("video")?.codecs || [];
      if (!send.length || !recv.length) return;
      const key = (c) => `${String(c.mimeType).toLowerCase()}|${c.clockRate}|${c.sdpFmtpLine || ""}`;
      const sendKeys = new Set(send.map(key));
      const codecs = recv.filter(
        (c) =>
          sendKeys.has(key(c)) &&
          !["video/av1", "video/vp9"].includes(String(c.mimeType).toLowerCase())
      );
      if (!codecs.some((c) => String(c.mimeType).toLowerCase() === "video/vp8")) return;
      pc.getTransceivers().forEach((t) => {
        const kind = t.sender?.track?.kind || t.receiver?.track?.kind;
        if (kind === "video" && typeof t.setCodecPreferences === "function") {
          t.setCodecPreferences(codecs);
        }
      });
    } catch {
      // best effort: default negotiation still works
    }
  };

  const emitLocal = () => {
    s.localVersion += 1;
    emit({ type: "LOCAL_STREAM", stream: s.local, version: s.localVersion });
  };

  const emitRemote = () => {
    s.remoteVersion += 1;
    emit({ type: "REMOTE_STREAM_READY", stream: s.remote, version: s.remoteVersion });
  };

  // ---- Diagnostics: where does video stop? (logged + shown in the call screen) ----
  const mLines = (sdp) => {
    if (!sdp) return [];
    return sdp
      .split("m=")
      .slice(1)
      .map((block) => {
        const [kind, port] = block.split(" ");
        const dir =
          (block.match(/a=(sendrecv|sendonly|recvonly|inactive)/) || [])[1] || "sendrecv";
        return `${kind}:${port === "0" ? "rejected" : dir}`;
      });
  };

  const collectStats = async () => {
    const pc = s.pc;
    if (!pc) return;
    try {
      const report = await pc.getStats();
      const all = [];
      report.forEach((r) => all.push(r));
      const byId = {};
      all.forEach((r) => (byId[r.id] = r));
      const codecOf = (r) => (r?.codecId && byId[r.codecId]?.mimeType) || null;
      const out = all.find((r) => r.type === "outbound-rtp" && (r.kind || r.mediaType) === "video");
      const inn = all.find((r) => r.type === "inbound-rtp" && (r.kind || r.mediaType) === "video");
      const pair = all.find(
        (r) => r.type === "candidate-pair" && (r.selected || (r.nominated && r.state === "succeeded"))
      );
      const stats = {
        at: Date.now(),
        connection: pc.connectionState,
        ice: pc.iceConnectionState,
        signaling: pc.signalingState,
        local: mLines(pc.localDescription?.sdp),
        remote: mLines(pc.remoteDescription?.sdp),
        localVideoTracks: s.local?.getVideoTracks().map((t) => `${t.readyState}/${t.enabled ? "on" : "off"}`) || [],
        remoteVideoTracks: s.remote?.getVideoTracks().map((t) => `${t.readyState}/${t.muted ? "muted" : "live"}`) || [],
        videoOut: out
          ? { codec: codecOf(out), frames: out.framesEncoded ?? out.framesSent ?? 0, bytes: out.bytesSent ?? 0, limit: out.qualityLimitationReason || null }
          : null,
        videoIn: inn
          ? { codec: codecOf(inn), frames: inn.framesDecoded ?? 0, received: inn.framesReceived ?? 0, bytes: inn.bytesReceived ?? 0 }
          : null,
        route: pair
          ? `${byId[pair.localCandidateId]?.candidateType || "?"} -> ${byId[pair.remoteCandidateId]?.candidateType || "?"}`
          : null,
      };
      emit({ type: "CALL_STATS", stats });
    } catch {}
  };

  const startStats = () => {
    if (s.statsTimer) return;
    s.statsTimer = setInterval(collectStats, 2000);
  };

  const stopStats = () => {
    if (s.statsTimer) clearInterval(s.statsTimer);
    s.statsTimer = null;
  };

  // Offer from whichever side changed its media (voice -> video, camera turned
  // on after a failure). If an exchange is in flight, try again after it.
  const negotiate = async () => {
    const pc = s.pc;
    if (!pc) return;
    if (pc.signalingState !== "stable") {
      s.needsNegotiation = true;
      return;
    }
    s.needsNegotiation = false;
    preferCodecs(pc);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    emit({
      type: "OFFER_CREATED",
      sdp: serializeSdp(pc.localDescription),
      callId: s.callId,
    });
  };

  // Turn the camera on when there is no live camera track yet: a voice call
  // upgraded to video, or a video call whose camera failed at first.
  const enableCamera = async () => {
    const pc = s.pc;
    let track = s.local?.getVideoTracks().find((t) => t.readyState === "live");
    if (track) {
      track.enabled = true;
      return;
    }
    let camStream;
    try {
      camStream = await mediaDevices.getUserMedia({ audio: false, video: VIDEO_CONSTRAINTS });
    } catch {
      try {
        camStream = await mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: 640, height: 480 },
        });
      } catch (e) {
        emit({ type: "MEDIA_WARNING", code: "no_camera", message: e?.message });
        return;
      }
    }
    track = camStream.getVideoTracks()[0];
    if (!track) return;
    if (!s.local) s.local = camStream;
    else if (s.local !== camStream) s.local.addTrack(track);
    s.facing = "user";
    emit({ type: "LOCAL_FACING", facing: s.facing });
    emitLocal();
    if (!pc) return;
    // Re-use a receive-only video m-line when there is one (no new m-line).
    const free = pc
      .getTransceivers()
      .find(
        (t) =>
          !t.stopped &&
          !t.sender?.track &&
          (t.receiver?.track?.kind === "video" || t.mid === "video")
      );
    if (free) {
      await free.sender.replaceTrack(track);
      try {
        free.direction = "sendrecv";
      } catch {}
    } else {
      pc.addTrack(track, s.local);
    }
    await negotiate();
  };

  const drain = async () => {
    const pc = s.pc;
    if (!pc || !pc.remoteDescription) return;
    while (s.queued.length) {
      const c = s.queued.shift();
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {}
    }
  };

  const createPc = (callId) => {
    if (s.pc) {
      try {
        s.pc.close();
      } catch {}
    }
    const pc = new RTCPeerConnection({
      iceServers: s.ice,
      bundlePolicy: "max-bundle",
    });
    s.remote = new MediaStream();
    pc.addEventListener("icecandidate", (e) => {
      if (e.candidate) {
        emit({
          type: "ICE_CANDIDATE",
          candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate,
          callId: callId || s.callId,
        });
      }
    });
    pc.addEventListener("track", (e) => {
      toneRef.current?.sendMessage("STOP_RINGING");
      // The sender's own stream carries every track it sends; keep one stream
      // and bump a version so the RTCView re-mounts when video arrives later.
      const stream = e.streams && e.streams[0];
      if (stream) {
        if (s.remote && s.remote !== stream) {
          s.remote.getTracks().forEach((t) => {
            if (!stream.getTracks().includes(t)) {
              try {
                stream.addTrack(t);
              } catch {}
            }
          });
        }
        s.remote = stream;
      } else if (e.track && !s.remote.getTracks().includes(e.track)) {
        s.remote.addTrack(e.track);
      }
      if (e.track?.addEventListener) {
        // Frames start (or resume) after a renegotiation / network gap.
        e.track.addEventListener("unmute", emitRemote);
        e.track.addEventListener("mute", emitRemote);
        e.track.addEventListener("ended", emitRemote);
      }
      emitRemote();
    });
    pc.addEventListener("connectionstatechange", () => {
      emit({ type: "CONNECTION_STATE_CHANGE", state: pc.connectionState });
      if (pc.connectionState === "connected") {
        tuneSenders(pc);
        startStats();
        collectStats();
      }
    });
    pc.addEventListener("signalingstatechange", () => {
      if (pc.signalingState === "stable" && s.needsNegotiation) {
        s.queue = s.queue.then(() => negotiate().catch(() => {}));
      }
    });
    s.pc = pc;
    return pc;
  };

  const process = async (action, payload) => {
    try {
      if (action === "SET_ICE_SERVERS") {
        if (Array.isArray(payload) && payload.length) {
          const merged = payload.slice();
          s.ice = merged;
        }
      } else if (action === "START_OUTGOING_CALL") {
        const { callId, callType = "audio" } = payload;
        if (callId && s.offerFor === String(callId) && s.pc) return;
        s.callId = callId;
        s.callType = callType;
        if (callId) s.offerFor = String(callId);
        s.isCaller = true;
        startAudioSession(callType);
        const stream = await acquireMedia(callType);
        const pc = createPc(callId);
        attach(pc, stream, callType);
        preferCodecs(pc);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === "video",
        });
        await pc.setLocalDescription(offer);
        emit({
          type: "OFFER_CREATED",
          sdp: serializeSdp(pc.localDescription),
          callId,
        });
      } else if (action === "ANSWER_INCOMING_CALL") {
        const { callId, callType = "audio", remoteOffer } = payload;
        s.callId = callId;
        s.callType = callType;
        s.isCaller = false;
        startAudioSession(callType);
        const stream = await acquireMedia(callType);
        const pc = s.pc || createPc(callId);
        attach(pc, stream, callType, false);
        const offer = remoteOffer || s.pendingSdp;
        if (offer && offer.type === "offer") {
          s.pendingSdp = null;
          s.processedOffer = offer.sdp || "processed";
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          await drain();
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          emit({
            type: "ANSWER_CREATED",
            sdp: serializeSdp(pc.localDescription),
            callId,
          });
        }
      } else if (action === "SET_REMOTE_SDP") {
        const sdp = payload.sdp;
        const callId = payload.callId || s.callId;
        if (!sdp) return;
        if (sdp.type === "offer") {
          if (s.processedOffer && sdp.sdp === s.processedOffer) return;
          if (!s.pc) {
            s.pendingSdp = sdp;
            return;
          }
          if (s.pc.signalingState === "have-local-offer") {
            // Both sides offered at once: the caller wins, the callee rolls back
            // its own offer and re-offers after answering.
            if (s.isCaller) return;
            try {
              await s.pc.setLocalDescription(new RTCSessionDescription({ type: "rollback", sdp: "" }));
              s.needsNegotiation = true;
            } catch {
              return;
            }
          }
          s.processedOffer = sdp.sdp || "processed";
          await s.pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await drain();
          const answer = await s.pc.createAnswer();
          await s.pc.setLocalDescription(answer);
          emit({
            type: "ANSWER_CREATED",
            sdp: serializeSdp(s.pc.localDescription),
            callId,
          });
        } else if (sdp.type === "answer") {
          if (!s.pc) {
            s.pendingSdp = sdp;
            return;
          }
          if (s.processedAnswer && sdp.sdp === s.processedAnswer) return;
          if (s.pc.signalingState !== "have-local-offer") return;
          s.processedAnswer = sdp.sdp || "processed";
          await s.pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await drain();
        }
      } else if (action === "ADD_ICE_CANDIDATE") {
        const c = payload.candidate;
        if (!c) return;
        if (s.pc && s.pc.remoteDescription) {
          try {
            await s.pc.addIceCandidate(new RTCIceCandidate(c));
          } catch {}
        } else {
          s.queued.push(c);
        }
      } else if (action === "SET_MUTED") {
        s.local?.getAudioTracks().forEach((t) => (t.enabled = !payload.muted));
      } else if (action === "SET_VIDEO_ENABLED") {
        const live = s.local?.getVideoTracks().filter((t) => t.readyState === "live") || [];
        if (payload.enabled && !live.length) {
          await enableCamera();
        } else {
          live.forEach((t) => (t.enabled = !!payload.enabled));
        }
      } else if (action === "SWITCH_CAMERA") {
        const track = s.local?.getVideoTracks()[0];
        if (track && track._switchCamera) {
          track._switchCamera();
          s.facing = s.facing === "user" ? "environment" : "user";
          emit({ type: "LOCAL_FACING", facing: s.facing });
        }
      } else if (action === "RESTART_ICE") {
        // Only the caller renegotiates; the callee answers the new offer.
        const pc = s.pc;
        if (pc && s.isCaller && pc.signalingState === "stable") {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          emit({
            type: "OFFER_CREATED",
            sdp: serializeSdp(pc.localDescription),
            callId: s.callId,
          });
        }
      } else if (action === "PLAY_AUDIO_CHUNK") {
        // HTTP audio relay is a web-only fallback; mobile recovers with ICE restart.
      } else if (action === "SET_SPEAKER") {
        InCallManager.setForceSpeakerphoneOn(!!(payload.enabled ?? payload.on));
      } else if (action === "END_CALL") {
        stopStats();
        s.needsNegotiation = false;
        s.queued = [];
        s.pendingSdp = null;
        s.callId = null;
        s.offerFor = null;
        s.processedOffer = null;
        s.processedAnswer = null;
        if (s.local) {
          s.local.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
          s.local = null;
        }
        if (s.pc) {
          try {
            s.pc.close();
          } catch {}
          s.pc = null;
        }
        s.remote = null;
        try {
          InCallManager.stop();
        } catch {}
        emit({ type: "LOCAL_STREAM", stream: null, version: ++s.localVersion });
        emit({ type: "REMOTE_STREAM_READY", stream: null, version: ++s.remoteVersion });
      }
    } catch (err) {
      emit({ type: "ERROR", message: err?.message });
    }
  };

  useImperativeHandle(ref, () => ({
    sendMessage: (action, payload = {}) => {
      if (TONE_ACTIONS.has(action) || action === "END_CALL") {
        toneRef.current?.sendMessage(action, payload);
      }
      if (TONE_ACTIONS.has(action)) return;
      s.queue = s.queue.then(() => process(action, payload));
    },
  }));

  return <ToneBridge ref={toneRef} onMessage={() => {}} />;
});
