
"use strict";

const $ = id => document.getElementById(id);

let stream = null;
let photoData = null;
let locationText = "Not shared";
let batteryText = "Unavailable";
let isUploading = false;

function showScreen(id) {
  ["home", "cameraScreen", "reviewScreen"].forEach(name => {
    const el = $(name);
    if (el) el.classList.add("hidden");
  });

  const screen = $(id);
  if (screen) screen.classList.remove("hidden");
}

function showMessage(id, message) {
  const el = $(id);
  if (el) el.textContent = message;
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }

  const video = $("video");
  if (video) {
    video.pause();
    video.srcObject = null;
  }
}

async function getLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) {
      locationText = "Unavailable";
      $("location").textContent = locationText;
      return resolve();
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        locationText =
          `Latitude: ${position.coords.latitude.toFixed(6)}, ` +
          `Longitude: ${position.coords.longitude.toFixed(6)}`;

        $("location").textContent = locationText;
        resolve();
      },
      () => {
        locationText = "Not shared";
        $("location").textContent = locationText;
        resolve();
      },
      { timeout: 10000, maximumAge: 60000 }
    );
  });
}

async function getBattery() {
  try {
    if (navigator.getBattery) {
      const battery = await navigator.getBattery();

      batteryText =
        Math.round(battery.level * 100) + "%, " +
        (battery.charging ? "Charging" : "Not charging");
    } else {
      batteryText = "Not supported";
    }
  } catch {
    batteryText = "Unavailable";
  }

  $("battery").textContent = batteryText;
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera unavailable. Open website using HTTPS.");
  }

  stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: "user",
      width: { ideal: 1280 },
      height: { ideal: 720 }
    },
    audio: false
  });

  const video = $("video");
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;

  await video.play();
}

function capturePhoto() {
  const video = $("video");

  if (!video || !video.videoWidth) {
    throw new Error("Camera is not ready. Please try again.");
  }

  const canvas = $("canvas");

  const scale = Math.min(1, 1000 / video.videoWidth);

  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);

  const context = canvas.getContext("2d");

  context.drawImage(
    video,
    0,
    0,
    canvas.width,
    canvas.height
  );

  photoData = canvas.toDataURL("image/jpeg", 0.65);

  $("photo").src = photoData;

  $("reviewLocation").textContent = locationText;
  $("reviewBattery").textContent = batteryText;

  stopCamera();
  showScreen("reviewScreen");
}

async function startProcess() {
  const button = $("agree");

  button.disabled = true;

  try {
    showScreen("cameraScreen");
    showMessage("cameraStatus", "Requesting permissions...");

    const locationPromise = getLocation();
    const batteryPromise = getBattery();

    await startCamera();

    showMessage(
      "cameraStatus",
      "Camera preview is active. Preparing photo..."
    );

    await Promise.all([locationPromise, batteryPromise]);

    await new Promise(resolve => setTimeout(resolve, 1800));

    capturePhoto();

  } catch (error) {
    stopCamera();
    showScreen("home");

    showMessage(
      "homeStatus",
      error.message || "Unable to start camera."
    );

  } finally {
    button.disabled = false;
  }
}

async function sendPhoto() {
  if (isUploading || !photoData) return;

  isUploading = true;

  const sendButton = $("send");
  const discardButton = $("discard");

  sendButton.disabled = true;
  discardButton.disabled = true;
  sendButton.textContent = "Uploading...";

  showMessage("sendStatus", "Sending your approved submission...");

  try {
    const response = await fetch("/api/telegram", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        consent: true,
        photo: photoData,
        location: locationText,
        battery: batteryText
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(
        result.telegram_description ||
        result.details ||
        result.error ||
        `Server error: ${response.status}`
      );
    }

    showMessage("sendStatus", "Successfully sent to Telegram.");
    photoData = null;

  } catch (error) {
    showMessage("sendStatus", "Upload failed: " + error.message);

  } finally {
    isUploading = false;
    sendButton.disabled = false;
    discardButton.disabled = false;
    sendButton.textContent = "Send Photo & Details";
  }
}

function discardPhoto() {
  if (isUploading) return;

  photoData = null;
  $("photo").removeAttribute("src");

  stopCamera();
  showScreen("home");
}

document.addEventListener("DOMContentLoaded", () => {

  $("agree").addEventListener("click", startProcess);

  $("decline").addEventListener("click", () => {
    stopCamera();
    showScreen("home");
  });

  $("cancelCamera").addEventListener("click", () => {
    stopCamera();
    showScreen("home");
  });

  $("send").addEventListener("click", sendPhoto);

  $("discard").addEventListener("click", discardPhoto);

  showScreen("home");
});

window.addEventListener("pagehide", stopCamera);
