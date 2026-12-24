const $ = id => document.getElementById(id);

let stream = null;
let captureTimer = null;
let photoData = null;

let locationText = "Not shared";
let batteryText = "Not supported";

function showScreen(id) {
  ["home", "cameraScreen", "reviewScreen"].forEach(name => {
    $(name).classList.toggle("hidden", name !== id);
  });
}

async function stopCamera() {
  if (captureTimer) {
    clearTimeout(captureTimer);
    captureTimer = null;
  }

  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }

  $("video").srcObject = null;
}

function getLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) {
      locationText = "Not supported";
      $("location").textContent = locationText;
      return resolve();
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        locationText =
          position.coords.latitude.toFixed(5) + ", " +
          position.coords.longitude.toFixed(5);

        $("location").textContent = locationText;
        resolve();
      },
      error => {
        locationText =
          error.code === 1 ? "Permission denied" : "Unavailable";

        $("location").textContent = locationText;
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

async function getBattery() {
  if (!navigator.getBattery) {
    batteryText = "Not supported by this browser";
    $("battery").textContent = batteryText;
    return;
  }

  try {
    const battery = await navigator.getBattery();

    batteryText =
      Math.round(battery.level * 100) + "%" +
      (battery.charging ? " · Charging" : "");

  } catch {
    batteryText = "Unavailable";
  }

  $("battery").textContent = batteryText;
}

async function capturePhoto() {
  const video = $("video");

  if (!stream || !video.videoWidth) {
    $("cameraStatus").textContent =
      "Camera is not ready. Please wait.";
    return;
  }

  const canvas = $("canvas");

  const scale = Math.min(1, 1280 / video.videoWidth);

  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);

  canvas.getContext("2d").drawImage(
    video,
    0,
    0,
    canvas.width,
    canvas.height
  );

  photoData = canvas.toDataURL("image/jpeg", 0.72);

  $("photo").src = photoData;

  $("reviewLocation").textContent = locationText;
  $("reviewBattery").textContent = batteryText;

  await stopCamera();

  $("sendStatus").textContent = "";
  showScreen("reviewScreen");
}

// I AGREE
$("agree").addEventListener("click", async () => {
  showScreen("cameraScreen");

  $("cameraStatus").textContent =
    "Requesting camera permission...";

  $("location").textContent = "Requesting permission...";
  $("battery").textContent = "Checking...";

  const locationTask = getLocation();
  const batteryTask = getBattery();

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "Camera requires Chrome on HTTPS or localhost."
      );
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: false
    });

    $("video").srcObject = stream;

    await $("video").play();

    await Promise.all([locationTask, batteryTask]);

    $("cameraStatus").textContent =
      "Camera is on. Capturing one photo automatically...";

    captureTimer = setTimeout(capturePhoto, 1800);

  } catch (error) {
    await Promise.all([locationTask, batteryTask]);

    $("cameraStatus").textContent =
      error.message || "Camera permission was not granted.";
  }
});

// DECLINE
$("decline").addEventListener("click", () => {
  $("homeStatus").textContent =
    "You declined. No device information was requested.";
});

// CANCEL CAMERA
$("cancelCamera").addEventListener("click", async () => {
  await stopCamera();
  showScreen("home");
});

// DON'T SEND
$("discard").addEventListener("click", () => {
  photoData = null;

  $("photo").removeAttribute("src");

  $("sendStatus").textContent =
    "Nothing was sent.";

  showScreen("home");
});

// SEND TO TELEGRAM
$("send").addEventListener("click", async () => {
  if (!photoData) {
    $("sendStatus").textContent = "No photo available.";
    return;
  }

  $("send").disabled = true;

  $("sendStatus").textContent =
    "Sending approved photo and details...";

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

    if (!response.ok) {
      throw new Error(result.error || "Upload failed.");
    }

    $("sendStatus").textContent =
      "Photo and details sent successfully.";

    photoData = null;

  } catch (error) {
    $("sendStatus").textContent =
      error.message || "Could not send.";
  } finally {
    $("send").disabled = false;
  }
});

// Stop camera if page closes
window.addEventListener("pagehide", stopCamera);
