import youtubedl from "youtube-dl-exec";
import axios from "axios";

async function test() {
  try {
    const info = await youtubedl("https://www.youtube.com/watch?v=dQw4w9WgXcQ", {
      dumpSingleJson: true,
      noWarnings: true,
      noCallHome: true,
      noCheckCertificate: true,
      preferFreeFormats: true,
      youtubeSkipDashManifest: true,
    });
    const format = info.formats.find(f => f.vcodec !== 'none' && f.acodec !== 'none');
    console.log(format.url);
    
    const res = await axios.head(format.url);
    console.log(res.status);
  } catch (e) {
    console.error(e.message);
  }
}

test();
