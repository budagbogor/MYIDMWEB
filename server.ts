import express from "express";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import http from "http";
import axios from "axios";
import fs from "fs";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import play from "play-dl";
import youtubedl from "youtube-dl-exec";

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const PORT = 3000;

app.use(express.json());

// In-memory store for downloads
const downloads = new Map<string, any>();

// WebSocket connection handling
wss.on("connection", (ws) => {
  console.log("Client connected");
  
  // Send initial state
  ws.send(JSON.stringify({ type: "INIT", data: Array.from(downloads.values()) }));

  ws.on("close", () => {
    console.log("Client disconnected");
  });
});

function broadcast(message: any) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

// API Routes
app.post("/api/analyze", async (req, res) => {
  const { url } = req.body;
  
  try {
    // Check if it's a TikTok URL (No Watermark Extraction)
    if (url.includes('tiktok.com')) {
      try {
        const tikRes = await axios.get(`https://tikwm.com/api/?url=${encodeURIComponent(url)}`);
        if (tikRes.data && tikRes.data.data && tikRes.data.data.play) {
          const videoData = tikRes.data.data;
          const formats = [{
            id: "tiktok-nowm",
            quality: "No Watermark (HD)",
            format: "video/mp4",
            size: videoData.size || 0,
            url: videoData.play,
            supportsRange: true,
            title: (videoData.title || "TikTok_Video").substring(0, 50)
          }];
          return res.json({ formats });
        }
      } catch (e) {
        console.error("TikTok API error", e);
        // Fallback to normal processing if API fails
      }
    }

    // Check if it's a YouTube URL
    if (url.includes('youtube.com') || url.includes('youtu.be')) {
      try {
        const info = await play.video_info(url);
        
        // Get formats that have both video and audio
        let videoFormats = info.format.filter(f => f.qualityLabel && f.audioQuality);
        
        // If none found, fallback to highest video
        if (videoFormats.length === 0) {
          const videoOnly = info.format.filter(f => f.qualityLabel);
          if (videoOnly.length > 0) {
            videoFormats.push(videoOnly[0]);
          }
        }
        
        const formats = videoFormats.map((f, index) => {
          // Estimate size if filesize is not available
          let size = 0;
          if (f.contentLength) {
            size = parseInt(f.contentLength, 10);
          } else if (f.bitrate && info.video_details.durationInSec) {
            size = Math.floor((f.bitrate * info.video_details.durationInSec) / 8);
          }

          return {
            id: `yt-${index}`,
            quality: f.qualityLabel || "Unknown",
            format: f.mimeType ? f.mimeType.split(';')[0] : "video/mp4",
            size: size,
            url: f.url,
            supportsRange: true,
            title: info.video_details.title || "YouTube_Video"
          };
        });
        
        return res.json({ formats });
      } catch (playError) {
        console.log("play-dl failed, falling back to youtube-dl-exec", playError.message);
        const info = await youtubedl(url, {
          dumpSingleJson: true,
          noWarnings: true,
          noCheckCertificate: true,
          preferFreeFormats: true,
          addHeader: [
            'referer:youtube.com',
            'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          ],
        });
        
        // Get formats that have both video and audio
        let videoFormats = info.formats.filter(f => f.vcodec !== 'none' && f.acodec !== 'none');
        
        // If none found, fallback to highest video
        if (videoFormats.length === 0) {
          const videoOnly = info.formats.filter(f => f.vcodec !== 'none');
          if (videoOnly.length > 0) {
            // Sort by quality (rough approximation by taking the first one or sorting by tbr)
            videoOnly.sort((a, b) => (b.tbr || 0) - (a.tbr || 0));
            videoFormats.push(videoOnly[0]);
          }
        }
        
        const formats = videoFormats.map((f, index) => {
          // Estimate size if filesize is not available
          let size = 0;
          if (f.filesize) {
            size = f.filesize;
          } else if (f.filesize_approx) {
            size = f.filesize_approx;
          } else if (f.tbr && info.duration) {
            size = Math.floor((f.tbr * 1024 * info.duration) / 8);
          }

          return {
            id: `yt-fallback-${index}`,
            quality: f.format_note || f.resolution || "Unknown",
            format: f.ext ? `video/${f.ext}` : "video/mp4",
            size: size,
            url: f.url,
            supportsRange: true,
            title: info.title || "YouTube_Video"
          };
        });
        
        return res.json({ formats });
      }
    }

    // Perform a HEAD request to get metadata for direct links
    let size = 0;
    let contentType = "unknown";
    let acceptRanges = false;
    
    try {
      const response = await axios.head(url);
      const contentLength = response.headers["content-length"];
      contentType = response.headers["content-type"] || "unknown";
      acceptRanges = response.headers["accept-ranges"] === "bytes";
      size = contentLength ? parseInt(contentLength, 10) : 0;
    } catch (headError) {
      console.log("HEAD request failed, trying GET or using defaults", headError.message);
      // If HEAD fails, we still want to return a format so the user can try downloading
    }
    
    const formats = [
      {
        id: "direct",
        quality: "Original",
        format: contentType,
        size: size,
        url: url,
        supportsRange: acceptRanges
      }
    ];

    res.json({ formats });
  } catch (error: any) {
    console.error("Analyze error:", error.message);
    res.status(500).json({ error: "Failed to analyze URL" });
  }
});

app.post("/api/download", async (req, res) => {
  const { url, connections = 8, filename } = req.body;
  
  const id = uuidv4();
  const download = {
    id,
    url,
    filename: filename || `download_${id.substring(0, 8)}.mp4`,
    status: "starting",
    progress: 0,
    speed: 0,
    size: 0,
    downloaded: 0,
    connections,
    segments: [] as any[],
  };
  
  downloads.set(id, download);
  broadcast({ type: "NEW_DOWNLOAD", data: download });
  
  // Start download process asynchronously
  startDownload(id);
  
  res.json({ id });
});

app.delete("/api/download/:id", (req, res) => {
  const { id } = req.params;
  const download = downloads.get(id);
  
  if (download) {
    downloads.delete(id);
    
    // Delete the actual file from the server
    const filePath = path.join(process.cwd(), "downloads", download.filename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        console.error("Failed to delete file:", err);
      }
    }
    
    broadcast({ type: "DELETE_DOWNLOAD", data: { id } });
    res.json({ success: true });
  } else {
    res.status(404).json({ error: "Download not found" });
  }
});

async function startDownload(id: string) {
  const download = downloads.get(id);
  if (!download) return;
  
  try {
    const response = await axios.head(download.url);
    const contentLength = parseInt(response.headers["content-length"] || "0", 10);
    const acceptRanges = response.headers["accept-ranges"] === "bytes";
    
    download.size = contentLength;
    download.status = "downloading";
    
    if (!acceptRanges || contentLength === 0) {
      // Fallback to single stream
      download.connections = 1;
      download.segments = [{ id: 0, start: 0, end: contentLength, downloaded: 0, status: "downloading" }];
      broadcast({ type: "UPDATE", data: download });
      await downloadSingleStream(download);
    } else {
      // Segmented download
      const chunkSize = Math.ceil(contentLength / download.connections);
      for (let i = 0; i < download.connections; i++) {
        const start = i * chunkSize;
        const end = i === download.connections - 1 ? contentLength - 1 : start + chunkSize - 1;
        download.segments.push({ id: i, start, end, downloaded: 0, status: "pending" });
      }
      broadcast({ type: "UPDATE", data: download });
      await downloadSegmented(download);
    }
  } catch (error: any) {
    console.error("Download error:", error.message);
    download.status = "error";
    broadcast({ type: "UPDATE", data: download });
  }
}

async function downloadSegmented(download: any) {
  const tempDir = path.join(process.cwd(), "downloads");
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  
  const filePath = path.join(tempDir, download.filename);
  // Pre-allocate file
  const fd = fs.openSync(filePath, "w");
  fs.closeSync(fd);
  
  let lastDownloaded = 0;
  let lastTime = Date.now();
  
  const speedInterval = setInterval(() => {
    const now = Date.now();
    const timeDiff = (now - lastTime) / 1000;
    if (timeDiff > 0) {
      download.speed = (download.downloaded - lastDownloaded) / timeDiff;
      lastDownloaded = download.downloaded;
      lastTime = now;
      broadcast({ type: "UPDATE", data: download });
    }
  }, 1000);

  const promises = download.segments.map(async (segment: any) => {
    segment.status = "downloading";
    broadcast({ type: "UPDATE", data: download });
    
    try {
      const response = await axios({
        method: "GET",
        url: download.url,
        headers: {
          Range: `bytes=${segment.start}-${segment.end}`
        },
        responseType: "stream"
      });
      
      const stream = fs.createWriteStream(filePath, { flags: "r+", start: segment.start });
      
      return new Promise<void>((resolve, reject) => {
        response.data.on("data", (chunk: Buffer) => {
          segment.downloaded += chunk.length;
          download.downloaded += chunk.length;
          download.progress = (download.downloaded / download.size) * 100;
        });
        
        response.data.pipe(stream);
        
        stream.on("finish", () => {
          segment.status = "completed";
          resolve();
        });
        
        stream.on("error", reject);
        response.data.on("error", reject);
      });
    } catch (error) {
      segment.status = "error";
      throw error;
    }
  });
  
  try {
    await Promise.all(promises);
    clearInterval(speedInterval);
    download.status = "completed";
    download.speed = 0;
    download.progress = 100;
    broadcast({ type: "UPDATE", data: download });
  } catch (error) {
    clearInterval(speedInterval);
    download.status = "error";
    download.speed = 0;
    broadcast({ type: "UPDATE", data: download });
  }
}

async function downloadSingleStream(download: any) {
  // Simplified single stream download for non-range supported files
  const tempDir = path.join(process.cwd(), "downloads");
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  
  const filePath = path.join(tempDir, download.filename);
  
  let lastDownloaded = 0;
  let lastTime = Date.now();
  
  const speedInterval = setInterval(() => {
    const now = Date.now();
    const timeDiff = (now - lastTime) / 1000;
    if (timeDiff > 0) {
      download.speed = (download.downloaded - lastDownloaded) / timeDiff;
      lastDownloaded = download.downloaded;
      lastTime = now;
      broadcast({ type: "UPDATE", data: download });
    }
  }, 1000);

  try {
    const response = await axios({
      method: "GET",
      url: download.url,
      responseType: "stream"
    });
    
    const stream = fs.createWriteStream(filePath);
    
    await new Promise<void>((resolve, reject) => {
      response.data.on("data", (chunk: Buffer) => {
        download.segments[0].downloaded += chunk.length;
        download.downloaded += chunk.length;
        if (download.size > 0) {
          download.progress = (download.downloaded / download.size) * 100;
        }
      });
      
      response.data.pipe(stream);
      
      stream.on("finish", resolve);
      stream.on("error", reject);
      response.data.on("error", reject);
    });
    
    clearInterval(speedInterval);
    download.status = "completed";
    download.speed = 0;
    if (download.size === 0) {
      download.size = download.downloaded;
    }
    download.progress = 100;
    download.segments[0].status = "completed";
    broadcast({ type: "UPDATE", data: download });
  } catch (error) {
    clearInterval(speedInterval);
    download.status = "error";
    download.speed = 0;
    download.segments[0].status = "error";
    broadcast({ type: "UPDATE", data: download });
  }
}

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
  }

  // Serve downloads directory
  app.use("/downloads", express.static(path.join(process.cwd(), "downloads")));

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
