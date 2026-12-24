"use strict";

// =====================================
// PAYEARN - FRONTEND APP
// =====================================

const $ = (id) => document.getElementById(id);

let stream = null;
let photoData = null;
let locationText = "Not shared";
let batteryText = "Unavailable";
let isUploading = false;

// =====================================
// SCREEN MANAGEMENT
// =====================================

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.style.display = "none";
  });

  const screen = $(screenId);

  if (screen) {
    screen.style.display = "block";
  }
}

function showMessage(message, type = "info") {
  const box = $("statusMessage");

  if (box) {
    box.textContent = message;
    box.style.display = "block";
    box.dataset.type = type;
  } else {
    alert(message);
  }
}

// =====================================
// CAMERA MANAGEMENT
// =====================================

async function startCamera() {
  if (!navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia) {
    throw new Error("Camera is not supported by this browser.");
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

  if (!video) {
    stopCamera();
    throw new Error("Camera preview element not found.");
  }

  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;

  await video.play();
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

// =====================================
// LOCATION
// =====================================

function getLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) {
      locationText = "Location unavailable";
      resolve();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        locationText =
          `Latitude: ${lat.toFixed(6)}, Longitude: ${lon.toFixed(6)}`;

        const element = $("locationInfo");

        if (element) {
          element.textContent = locationText;
        }

        resolve();
      },
      () => {
        locationText = "Location permission denied or unavailable";

        const element = $("locationInfo");

        if (element) {
          element.textContent = locationText;
        }

        resolve();
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  });
}

// =====================================
// BATTERY
// =====================================

async function getBattery() {
  try {
    if (!navigator.getBattery) {
      batteryText = "Battery information unsupported";
    } else {
      const battery = await navigator.getBattery();

      batteryText =
        Math.round(battery.level * 100) +
        "%, " +
        (battery.charging ? "Charging" : "Not charging");
    }
  } catch {
    batteryText = "Battery information unavailable";
  }

  const element = $("batteryInfo");

  if (element) {
    element.textContent = batteryText;
  }
}

// =====================================
// CAPTURE PHOTO
// =====================================

function capturePhoto() {
  const video = $("video");

  if (!video || !video.videoWidth) {
    throw new Error("Camera is not ready. Please try again.");
  }

  const canvas = document.createElement("canvas");

  const MAX_WIDTH = 1000;
  const scale = Math.min(1, MAX_WIDTH / video.videoWidth);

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

  photoData = canvas.toDataURL("image/jpeg", 0.75);

  const preview = $("photo");

  if (preview) {
    preview.src = photoData;
  }

  stopCamera();

  showScreen("reviewScreen");

  const locationElement = $("reviewLocation");
  const batteryElement = $("reviewBattery");

  if (locationElement) {
    locationElement.textContent = locationText;
  }

  if (batteryElement) {
    batteryElement.textContent = batteryText;
  }
}

// =====================================
// START FLOW
// =====================================

async function startProcess() {
  const agreeButton = $("agreeBtn");

  if (agreeButton) {
    agreeButton.disabled = true;
  }

  try {
    showScreen("cameraScreen");

    showMessage("Requesting camera permission...");

    const locationPromise = getLocation();
    const batteryPromise = getBattery();

    await startCamera();

    showMessage("Camera ready. Preparing photo...");

    await Promise.all([locationPromise, batteryPromise]);

    await new Promise(resolve => setTimeout(resolve, 1500));

    capturePhoto();

  } catch (error) {
    stopCamera();

    showScreen("homeScreen");

    showMessage(
      error.message || "Unable to start camera.",
      "error"
    );

  } finally {
    if (agreeButton) {
      agreeButton.disabled = false;
    }
  }
}

// =====================================
// SEND PHOTO TO TELEGRAM
// =====================================

async function sendPhoto() {
  if (isUploading) return;

  if (!photoData) {
    showMessage("No photo available.", "error");
    return;
  }

  const sendButton = $("sendBtn");
  const cancelButton = $("cancelBtn");

  isUploading = true;

  if (sendButton) {
    sendButton.disabled = true;
    sendButton.textContent = "Uploading...";
  }

  if (cancelButton) {
    cancelButton.disabled = true;
  }

  showMessage("Sending your approved submission...");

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

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error(
        `Server returned an invalid response (HTTP ${response.status}).`
      );
    }

    if (!response.ok || !result.ok) {
      const reason =
        result.telegram_description ||
        result.details ||
        result.error ||
        `HTTP ${response.status}`;

      throw new Error(reason);
    }

    showMessage(
      "Your submission was sent successfully.",
      "success"
    );

    photoData = null;

  } catch (error) {
    showMessage(
      "Upload failed: " + error.message,
      "error"
    );

  } finally {
    isUploading = false;

    if (sendButton) {
      sendButton.disabled = false;
      sendButton.textContent = "Send Photo & Details";
    }

    if (cancelButton) {
      cancelButton.disabled = false;
    }
  }
}

// =====================================
// CANCEL / DON'T SEND
// =====================================

function cancelSubmission() {
  if (isUploading) return;

  photoData = null;

  const preview = $("photo");

  if (preview) {
    preview.removeAttribute("src");
  }

  stopCamera();

  showScreen("homeScreen");
}

// =====================================
// BUTTON EVENTS
// =====================================

document.addEventListener("DOMContentLoaded", () => {

  const agreeButton = $("agreeBtn");
  const cancelHomeButton = $("cancelHomeBtn");
  const sendButton = $("sendBtn");
  const cancelButton = $("cancelBtn");

  if (agreeButton) {
    agreeButton.addEventListener("click", startProcess);
  }

  if (cancelHomeButton) {
    cancelHomeButton.addEventListener("click", () => {
      stopCamera();
      showScreen("homeScreen");
    });
  }

  if (sendButton) {
    sendButton.addEventListener("click", sendPhoto);
  }

  if (cancelButton) {
    cancelButton.addEventListener("click", cancelSubmission);
  }

  showScreen("homeScreen");
});

// =====================================
// PAGE EXIT CLEANUP
// =====================================

window.addEventListener("pagehide", () => {
  stopCamera();
});
