import { DownloadTask } from "./DownloadTask";

class DownloadManager {
  private tasks: Map<string, DownloadTask> = new Map();

  async addDownload(url: string, filename?: string): Promise<any> {
    const task = new DownloadTask(url, filename);
    await task.initialize();
    this.tasks.set(task.id, task);
    task.start();
    return task.toJSON();
  }

  pauseDownload(id: string) {
    const task = this.tasks.get(id);
    if (task) {
      task.pause();
    }
  }

  resumeDownload(id: string) {
    const task = this.tasks.get(id);
    if (task) {
      task.resume();
    }
  }

  removeDownload(id: string) {
    const task = this.tasks.get(id);
    if (task) {
      task.cancel();
      this.tasks.delete(id);
    }
  }

  getAll() {
    return Array.from(this.tasks.values()).map(task => task.toJSON());
  }
}

export const downloadManager = new DownloadManager();
