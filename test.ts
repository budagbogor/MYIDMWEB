import play from "play-dl";

async function test() {
  try {
    const info = await play.video_info("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const combined = info.format.filter(f => f.qualityLabel && f.audioQuality);
    console.log(combined.length);
    console.log(combined[0]);
  } catch (e) {
    console.error(e);
  }
}

test();
