import {
  FaceLandmarker,
  FilesetResolver
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

let faceLandmarker = null;
let stream = null;
let animId = null;

// 기준 자세(영점) 저장
let baseline = { noseY: null, eyeNoseDist: null, chinNoseDist: null };

export async function initFaceModel(onStatus) {
  if (faceLandmarker) return faceLandmarker;
  onStatus("AI 인식 도구를 불러오는 중입니다... (최초 1회 약 5초 소요)");
  const filesetResolver = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "GPU"
    },
    runningMode: "VIDEO",
    numFaces: 1
  });
  return faceLandmarker;
}

export async function startCamera(videoEl) {
  if (stream) stopCamera();
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false
  });
  videoEl.srcObject = stream;
  await videoEl.play();
}

export function stopCamera() {
  if (animId) {
    cancelAnimationFrame(animId);
    animId = null;
  }
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
}

export function resetBaseline() {
  baseline = { noseY: null, eyeNoseDist: null, chinNoseDist: null };
}

// 얼굴 랜드마크 기반 고개 들기(Shaker) / 턱 당기기(Chin-tuck) 수치 계산 (0~1)
function computeExerciseMetric(landmarks, exerciseId) {
  const nose = landmarks[1];       // 코끝
  const forehead = landmarks[10];  // 이마 중앙
  const chin = landmarks[152];     // 턱끝
  const eyeBridge = landmarks[168];// 미간

  const faceHeight = Math.max(0.05, Math.abs(chin.y - forehead.y));
  const eyeNoseDist = (nose.y - eyeBridge.y) / faceHeight;
  const chinNoseDist = (chin.y - nose.y) / faceHeight;

  // 첫 프레임 자동 기준 설정 (사용자가 '기준 자세 맞추기'를 누르면 재설정)
  if (baseline.noseY === null) {
    baseline.noseY = nose.y;
    baseline.eyeNoseDist = eyeNoseDist;
    baseline.chinNoseDist = chinNoseDist;
  }

  let raw = 0;
  if (exerciseId === "shaker_lift") {
    // 고개를 들어 올릴 때: 코 위치가 위로 상승(baseline.noseY - nose.y) + 고개 각도 변화
    const liftY = (baseline.noseY - nose.y) / (faceHeight * 0.65);
    const pitchUp = (baseline.eyeNoseDist - eyeNoseDist) * 2.2;
    raw = Math.max(liftY, pitchUp, (liftY + Math.max(0, pitchUp)) * 0.7);
  } else if (exerciseId === "chin_tuck") {
    // 턱을 당겨 숙일 때: 미간-코 수직 비율 증가 및 턱-코 투영 거리 감소
    const tuckPitch = (eyeNoseDist - baseline.eyeNoseDist) * 3.0;
    const chinIn = (baseline.chinNoseDist - chinNoseDist) * 2.5;
    raw = Math.max(tuckPitch, chinIn);
  }

  return Math.max(0, Math.min(1, Number(raw.toFixed(2))));
}

// 얼굴 주요 점 그리기 (초록 점 피드백)
function drawFacePoints(canvas, landmarks) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const keyIdx = [1, 10, 152, 168, 33, 263, 61, 291];
  ctx.fillStyle = "#22c55e";
  keyIdx.forEach((idx) => {
    const pt = landmarks[idx];
    if (!pt) return;
    ctx.beginPath();
    ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 5, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function startDetectionLoop({ videoEl, canvasEl, getExerciseId, onFrame, onLostFace }) {
  let lastVideoTime = -1;

  function loop() {
    if (!videoEl.srcObject) return;
    if (videoEl.readyState >= 2 && videoEl.currentTime !== lastVideoTime) {
      lastVideoTime = videoEl.currentTime;
      if (canvasEl.width !== videoEl.videoWidth) {
        canvasEl.width = videoEl.videoWidth || 640;
        canvasEl.height = videoEl.videoHeight || 480;
      }

      const nowMs = performance.now();
      const result = faceLandmarker.detectForVideo(videoEl, nowMs);

      if (result.faceLandmarks && result.faceLandmarks.length > 0) {
        const lm = result.faceLandmarks[0];
        drawFacePoints(canvasEl, lm);
        const value = computeExerciseMetric(lm, getExerciseId());
        onFrame(value, nowMs);
      } else {
        const ctx = canvasEl.getContext("2d");
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        onLostFace();
      }
    }
    animId = requestAnimationFrame(loop);
  }

  animId = requestAnimationFrame(loop);
}
