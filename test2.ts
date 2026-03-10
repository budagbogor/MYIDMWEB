import play from "play-dl";
import axios from "axios";

async function test() {
  try {
    const info = await play.video_info("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const combined = info.format.filter(f => f.qualityLabel && f.audioQuality);
    const url = combined[0].url;
    
    const res = await axios.head(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    });
    console.log(res.status);
  } catch (e) {
    console.error(e.message);
  }
}

test();
