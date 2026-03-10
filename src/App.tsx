import React, { useState, useEffect } from "react";
import { Download, Play, Pause, X, Plus, HardDriveDownload } from "lucide-react";
import { motion } from "framer-motion";
import clsx from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

interface DownloadTask {
  id: string;
  url: string;
  filename: string;
  totalSize: number;
  downloadedSize: number;
  status: "pending" | "downloading" | "paused" | "merging" | "completed" | "error";
  speed: number;
  error?: string;
  progress: number;
}

function formatBytes(bytes: number, decimals = 2) {
  if (!+bytes) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export default function App() {
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [url, setUrl] = useState("");
  const [filename, setFilename] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    const fetchDownloads = async () => {
      try {
        const res = await fetch("/api/downloads");
        const data = await res.json();
        setDownloads(data);
      } catch (e) {
        console.error("Failed to fetch downloads", e);
      }
    };

    fetchDownloads();
    const interval = setInterval(fetchDownloads, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url) return;
    setIsAdding(true);
    try {
      await fetch("/api/downloads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, filename }),
      });
      setUrl("");
      setFilename("");
    } catch (e) {
      console.error("Failed to add download", e);
    } finally {
      setIsAdding(false);
    }
  };

  const handleAction = async (id: string, action: "pause" | "resume" | "delete") => {
    try {
      if (action === "delete") {
        await fetch(`/api/downloads/${id}`, { method: "DELETE" });
      } else {
        await fetch(`/api/downloads/${id}/${action}`, { method: "POST" });
      }
    } catch (e) {
      console.error(`Failed to ${action} download`, e);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-200 font-sans selection:bg-emerald-500/30">
      <div className="max-w-6xl mx-auto p-6">
        <header className="flex items-center gap-3 mb-10">
          <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
            <HardDriveDownload className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-white tracking-tight">TurboDownloader</h1>
            <p className="text-sm text-neutral-400">High-Speed Multi-Threaded Download Manager</p>
          </div>
        </header>

        <form onSubmit={handleAdd} className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 mb-8 shadow-xl shadow-black/50">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2">URL</label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/file.mp4"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all placeholder:text-neutral-600"
                required
              />
            </div>
            <div className="md:w-64">
              <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2">Filename (Optional)</label>
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="video.mp4"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all placeholder:text-neutral-600"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={isAdding || !url}
                className="w-full md:w-auto bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-medium px-6 py-3 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isAdding ? (
                  <div className="w-5 h-5 border-2 border-neutral-950/30 border-t-neutral-950 rounded-full animate-spin" />
                ) : (
                  <>
                    <Plus className="w-5 h-5" />
                    <span>Add Download</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden shadow-xl shadow-black/50">
          <div className="grid grid-cols-12 gap-4 p-4 border-b border-neutral-800 bg-neutral-900/50 text-xs font-medium text-neutral-400 uppercase tracking-wider">
            <div className="col-span-5 pl-2">Filename</div>
            <div className="col-span-2">Size</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-2">Speed</div>
            <div className="col-span-1 text-right pr-2">Actions</div>
          </div>

          <div className="divide-y divide-neutral-800/50">
            {downloads.length === 0 ? (
              <div className="p-12 text-center text-neutral-500 flex flex-col items-center">
                <Download className="w-12 h-12 mb-4 opacity-20" />
                <p>No active downloads</p>
              </div>
            ) : (
              downloads.map((task) => (
                <motion.div
                  key={task.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="grid grid-cols-12 gap-4 p-4 items-center hover:bg-neutral-800/30 transition-colors group"
                >
                  <div className="col-span-5 pl-2 truncate">
                    <div className="font-medium text-neutral-200 truncate" title={task.filename}>
                      {task.filename}
                    </div>
                    <div className="text-xs text-neutral-500 truncate mt-1" title={task.url}>
                      {task.url}
                    </div>
                    
                    {/* Progress Bar */}
                    <div className="mt-3 relative h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                      <motion.div
                        className={cn(
                          "absolute top-0 left-0 h-full rounded-full",
                          task.status === "completed" ? "bg-emerald-500" :
                          task.status === "error" ? "bg-red-500" :
                          task.status === "paused" ? "bg-amber-500" :
                          "bg-emerald-400"
                        )}
                        initial={{ width: 0 }}
                        animate={{ width: `${task.progress}%` }}
                        transition={{ ease: "linear", duration: 0.5 }}
                      />
                    </div>
                  </div>

                  <div className="col-span-2 text-sm text-neutral-400 font-mono">
                    {formatBytes(task.downloadedSize)} / {formatBytes(task.totalSize)}
                  </div>

                  <div className="col-span-2">
                    <span className={cn(
                      "inline-flex items-center px-2 py-1 rounded-md text-xs font-medium border",
                      task.status === "completed" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" :
                      task.status === "error" ? "bg-red-500/10 text-red-400 border-red-500/20" :
                      task.status === "paused" ? "bg-amber-500/10 text-amber-400 border-amber-500/20" :
                      task.status === "merging" ? "bg-blue-500/10 text-blue-400 border-blue-500/20" :
                      "bg-neutral-800 text-neutral-300 border-neutral-700"
                    )}>
                      {task.status.charAt(0).toUpperCase() + task.status.slice(1)}
                    </span>
                    {task.error && (
                      <div className="text-[10px] text-red-400 mt-1 truncate" title={task.error}>
                        {task.error}
                      </div>
                    )}
                  </div>

                  <div className="col-span-2 text-sm text-neutral-400 font-mono">
                    {task.status === "downloading" ? `${formatBytes(task.speed)}/s` : "-"}
                  </div>

                  <div className="col-span-1 flex items-center justify-end gap-2 pr-2">
                    {(task.status === "downloading" || task.status === "pending") && (
                      <button
                        onClick={() => handleAction(task.id, "pause")}
                        className="p-1.5 text-neutral-400 hover:text-amber-400 hover:bg-amber-400/10 rounded-lg transition-colors"
                        title="Pause"
                      >
                        <Pause className="w-4 h-4" />
                      </button>
                    )}
                    {(task.status === "paused" || task.status === "error") && (
                      <button
                        onClick={() => handleAction(task.id, "resume")}
                        className="p-1.5 text-neutral-400 hover:text-emerald-400 hover:bg-emerald-400/10 rounded-lg transition-colors"
                        title="Resume"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => handleAction(task.id, "delete")}
                      className="p-1.5 text-neutral-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                      title="Remove"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
