// public/main.js

const statusEl = document.getElementById("status");
const channelListEl = document.getElementById("channel-list");
const videoEl = document.getElementById("video");

let hlsInstance = null;

function setStatus(msg) {
  statusEl.textContent = msg;
}

async function loadChannels() {
  try {
    setStatus("Loading channels...");
    const res = await fetch("/api/channels");
    if (!res.ok) {
      throw new Error("Failed to load channels");
    }
    const data = await res.json();

    setStatus(`Device: ${data.deviceSerial}, channels loaded.`);

    channelListEl.innerHTML = "";
    data.channels.forEach((ch) => {
      const li = document.createElement("li");
      li.style.cursor = "pointer";
      li.style.marginBottom = "4px";

      const label = `Channel ${ch.channelNo} - ${
        ch.channelName || ""
      } (status: ${ch.status})`;
      li.textContent = label;
      li.onclick = () => playChannel(ch.channelNo);

      channelListEl.appendChild(li);
    });
  } catch (err) {
    console.error(err);
    setStatus("Error loading channels: " + err.message);
  }
}

async function playChannel(channelNo) {
  try {
    setStatus(`Getting stream for channel ${channelNo}...`);
    const res = await fetch(`/api/stream-url?channelNo=${channelNo}`);
    if (!res.ok) {
      throw new Error("Failed to get stream URL");
    }
    const data = await res.json();

    const streamUrl = data.url;
    setStatus(`Playing device ${data.deviceSerial}, channel ${data.channelNo}`);

    // Use HLS.js if supported, otherwise set src directly
    if (Hls.isSupported()) {
      if (hlsInstance) {
        hlsInstance.destroy();
      }
      hlsInstance = new Hls();
      hlsInstance.loadSource(streamUrl);
      hlsInstance.attachMedia(videoEl);
      hlsInstance.on(Hls.Events.MANIFEST_PARSED, function () {
        videoEl.play().catch((e) => {
          console.warn("Autoplay blocked:", e);
        });
      });
    } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari, some browsers
      videoEl.src = streamUrl;
      videoEl.addEventListener("loadedmetadata", function () {
        videoEl.play().catch((e) => {
          console.warn("Autoplay blocked:", e);
        });
      });
    } else {
      setStatus("HLS not supported in this browser");
    }
  } catch (err) {
    console.error(err);
    setStatus("Error playing channel: " + err.message);
  }
}

loadChannels();
