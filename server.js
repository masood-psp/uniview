// server.js
require("dotenv").config();
const express = require("express");
const axios = require("axios");
const path = require("path");
const cors = require("cors");

const app = express();
app.use(express.json());
app.use(cors());

// Serve static frontend
app.use(express.static(path.join(__dirname, "public")));

const {
  APP_ID,
  SECRET_KEY,
  DEVICE_SERIAL: ENV_DEVICE_SERIAL,
  UNIVIEW_BASE_URL,
  PORT = 3000,
} = process.env;

console.log("APP_ID from env:", APP_ID);
console.log("SECRET_KEY length:", SECRET_KEY ? SECRET_KEY.length : "MISSING");
console.log("Using API base:", UNIVIEW_BASE_URL);

if (!APP_ID || !SECRET_KEY) {
  console.error("ERROR: APP_ID or SECRET_KEY missing from .env");
  process.exit(1);
}

const BASE_URL = UNIVIEW_BASE_URL;

// ------------------------------
// TOKEN MANAGEMENT
// ------------------------------
let cachedToken = null;
let tokenExpiry = 0;

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);

  // Reuse cached valid token
  if (cachedToken && now < tokenExpiry - 60) {
    return cachedToken;
  }

  console.log("Requesting new access token...");

  const url = `${BASE_URL}/openapi/user/app/token/get`;

  const resp = await axios.post(
    url,
    {
      appId: APP_ID,
      secretKey: SECRET_KEY,
    },
    {
      headers: { "Content-Type": "application/json" },
    }
  );

  if (resp.data.code !== 200) {
    throw new Error(
      `Token error: code=${resp.data.code}, message=${resp.data.message}`
    );
  }

  cachedToken = resp.data.data.accessToken;
  tokenExpiry = resp.data.data.expireTime;

  console.log("New token acquired. Expires at:", tokenExpiry);
  return cachedToken;
}

// ------------------------------
// DEVICE SERIAL HANDLING
// ------------------------------
let cachedDeviceSerial = ENV_DEVICE_SERIAL || null;

async function getDeviceSerial() {
  if (cachedDeviceSerial) return cachedDeviceSerial;
  throw new Error("DEVICE_SERIAL missing in .env — cannot continue.");
}

// ------------------------------
// GET CHANNEL LIST
// ------------------------------
app.get("/api/channels", async (req, res) => {
  try {
    console.log("GET /api/channels called");

    const accessToken = await getAccessToken();
    const deviceSerial = await getDeviceSerial();

    console.log("Using deviceSerial:", deviceSerial);

    const url = `${BASE_URL}/openapi/device/channel/list`;

    const resp = await axios.post(
      url,
      {
        deviceSerial,
        pageStart: 0,
        pageSize: 32,
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    console.log("Uniview /device/channel/list raw response:", resp.data);

    if (resp.data.code !== 200) {
      return res.status(500).json({
        error: "Uniview error",
        detail: resp.data,
      });
    }

    res.json({
      deviceSerial,
      channels: resp.data.data?.channelList || [],
    });
  } catch (err) {
    console.error("Error in /api/channels:", err.message);
    if (err.response) console.error(err.response.data);
    res.status(500).json({ error: err.message });
  }
});

// ------------------------------
// GET LIVE STREAM URL
// ------------------------------
app.get("/api/stream-url", async (req, res) => {
  try {
    const channelNo = parseInt(req.query.channelNo, 10);
    if (!channelNo)
      return res.status(400).json({ error: "Missing or invalid channelNo" });

    const accessToken = await getAccessToken();
    const deviceSerial = await getDeviceSerial();

    const url = `${BASE_URL}/openapi/live/video/get`;

    const body = {
      deviceSerial,
      channelNo,
      expireTime: 3600, // 1 hour
      protocol: 2, // HLS
      quality: 0, // HD
      type: 1, // Live
    };

    const resp = await axios.post(url, body, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (resp.data.code !== 200) {
      return res
        .status(500)
        .json({ error: "Uniview error", detail: resp.data });
    }

    const streamUrl = resp.data.data?.url;

    if (!streamUrl) {
      return res.status(500).json({
        error: "No stream URL returned",
        detail: resp.data,
      });
    }

    res.json({ deviceSerial, channelNo, url: streamUrl });
  } catch (err) {
    console.error("Error in /api/stream-url:", err.message);
    if (err.response) console.error(err.response.data);
    res.status(500).json({ error: err.message });
  }
});

// ------------------------------
// ROOT UI
// ------------------------------
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ------------------------------
// START SERVER
// ------------------------------
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
