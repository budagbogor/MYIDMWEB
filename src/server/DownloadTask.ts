import { v4 as uuidv4 } from "uuid";
import axios from "axios";
import fs from "fs";
import path from "path";
import { Worker } from "worker_threads";

export type DownloadStatus = "pending" | "downloading" | "paused" | "merging" | "completed" | "error";

interface Segment {
  id: string;
  start: number;
  end: number;
  downloaded: number;
  status: "pending" | "downloading" | "completed" | "error";
  file: string;
  cancelTokenSource?: any;
}

export class DownloadTask {
  public id: string;
  public url: string;
  public filename: string;
  public totalSize: number = 0;
  public downloadedSize: number = 0;
  public status: DownloadStatus = "pending";
  public speed: number = 0;
  public error?: string;
  
  private segments: Segment[] = [];
  private numConnections: number = 8;
  private tempDir: string;
  private outputDir: string;
  private lastDownloadedSize: number = 0;
  private speedInterval: NodeJS.Timeout | null = null;

  constructor(url: string, filename?: string) {
    this.id = uuidv4();
    this.url = url;
    this.filename = filename || "download_" + this.id.substring(0, 8);
    this.tempDir = path.join(process.cwd(), "temp", this.id);
    this.outputDir = path.join(process.cwd(), "downloads");
    
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  async initialize() {
    try {
      const response = await axios.head(this.url);
      const contentLength = response.headers["content-length"];
      const acceptRanges = response.headers["accept-ranges"];
      
      const contentDisposition = response.headers["content-disposition"];
      if (contentDisposition && !this.filename.includes(".")) {
        const match = contentDisposition.match(/filename="?([^"]+)"?/);
        if (match && match[1]) {
          this.filename = match[1];
        }
      }

      if (contentLength && acceptRanges === "bytes") {
        this.totalSize = parseInt(contentLength, 10);
        this.createSegments();
      } else {
        // Fallback to single connection
        this.totalSize = contentLength ? parseInt(contentLength, 10) : 0;
        this.numConnections = 1;
        this.createSegments();
      }
    } catch (error: any) {
      throw new Error(`Failed to initialize download: ${error.message}`);
    }
  }

  private createSegments() {
    if (this.totalSize > 0 && this.numConnections > 1) {
      const segmentSize = Math.ceil(this.totalSize / this.numConnections);
      for (let i = 0; i < this.numConnections; i++) {
        const start = i * segmentSize;
        const end = Math.min((i + 1) * segmentSize - 1, this.totalSize - 1);
        this.segments.push({
          id: `${this.id}_${i}`,
          start,
          end,
          downloaded: 0,
          status: "pending",
          file: path.join(this.tempDir, `segment_${i}`),
        });
      }
    } else {
      this.segments.push({
        id: `${this.id}_0`,
        start: 0,
        end: this.totalSize > 0 ? this.totalSize - 1 : 0,
        downloaded: 0,
        status: "pending",
        file: path.join(this.tempDir, `segment_0`),
      });
    }
  }

  start() {
    if (this.status === "downloading" || this.status === "completed") return;
    this.status = "downloading";
    this.error = undefined;
    
    this.startSpeedCalculation();

    for (const segment of this.segments) {
      if (segment.status !== "completed") {
        this.downloadSegment(segment);
      }
    }
  }

  private async downloadSegment(segment: Segment) {
    segment.status = "downloading";
    const CancelToken = axios.CancelToken;
    segment.cancelTokenSource = CancelToken.source();

    try {
      const headers: any = {};
      if (this.totalSize > 0 && this.numConnections > 1) {
        headers["Range"] = `bytes=${segment.start + segment.downloaded}-${segment.end}`;
      }

      const response = await axios({
        method: "GET",
        url: this.url,
        responseType: "stream",
        headers,
        cancelToken: segment.cancelTokenSource.token,
      });

      const writeStream = fs.createWriteStream(segment.file, { flags: segment.downloaded > 0 ? "a" : "w" });

      response.data.on("data", (chunk: Buffer) => {
        segment.downloaded += chunk.length;
        this.updateDownloadedSize();
      });

      response.data.pipe(writeStream);

      await new Promise<void>((resolve, reject) => {
        writeStream.on("finish", resolve);
        writeStream.on("error", reject);
        response.data.on("error", reject);
      });

      segment.status = "completed";
      this.checkCompletion();
    } catch (error: any) {
      if (axios.isCancel(error)) {
        segment.status = "paused";
      } else {
        segment.status = "error";
        this.status = "error";
        this.error = `Segment ${segment.id} failed: ${error.message}`;
        this.pause(); // Pause other segments on error
      }
    }
  }

  private updateDownloadedSize() {
    this.downloadedSize = this.segments.reduce((acc, seg) => acc + seg.downloaded, 0);
  }

  private startSpeedCalculation() {
    if (this.speedInterval) clearInterval(this.speedInterval);
    this.lastDownloadedSize = this.downloadedSize;
    this.speedInterval = setInterval(() => {
      if (this.status === "downloading") {
        this.speed = this.downloadedSize - this.lastDownloadedSize;
        this.lastDownloadedSize = this.downloadedSize;
      } else {
        this.speed = 0;
      }
    }, 1000);
  }

  private checkCompletion() {
    if (this.segments.every((seg) => seg.status === "completed")) {
      this.status = "merging";
      this.mergeSegments();
    }
  }

  private mergeSegments() {
    if (this.speedInterval) clearInterval(this.speedInterval);
    this.speed = 0;

    const outputFile = path.join(this.outputDir, this.filename);
    const segmentFiles = this.segments.map((seg) => seg.file);

    const worker = new Worker(path.join(__dirname, "mergeWorker.ts"), {
      workerData: { outputFile, segmentFiles },
      execArgv: ["--require", "tsx/cjs"], // Use tsx to run typescript worker
    });

    worker.on("message", (msg) => {
      if (msg.success) {
        this.status = "completed";
        try {
          fs.rmdirSync(this.tempDir);
        } catch (e) {}
      } else {
        this.status = "error";
        this.error = `Merge failed: ${msg.error}`;
      }
    });

    worker.on("error", (err) => {
      this.status = "error";
      this.error = `Worker error: ${err.message}`;
    });
  }

  pause() {
    if (this.status !== "downloading") return;
    this.status = "paused";
    if (this.speedInterval) clearInterval(this.speedInterval);
    this.speed = 0;

    for (const segment of this.segments) {
      if (segment.status === "downloading" && segment.cancelTokenSource) {
        segment.cancelTokenSource.cancel("Download paused");
      }
    }
  }

  resume() {
    if (this.status === "paused" || this.status === "error") {
      this.start();
    }
  }

  cancel() {
    this.pause();
    try {
      if (fs.existsSync(this.tempDir)) {
        fs.rmSync(this.tempDir, { recursive: true, force: true });
      }
    } catch (e) {}
  }

  toJSON() {
    return {
      id: this.id,
      url: this.url,
      filename: this.filename,
      totalSize: this.totalSize,
      downloadedSize: this.downloadedSize,
      status: this.status,
      speed: this.speed,
      error: this.error,
      progress: this.totalSize > 0 ? (this.downloadedSize / this.totalSize) * 100 : 0,
    };
  }
}
