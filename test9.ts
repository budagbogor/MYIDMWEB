import ytdl from "@distube/ytdl-core";

async function test() {
  try {
    const info = await ytdl.getInfo("https://www.youtube.com/watch?v=SUUO8QRPlDk");
    console.log(info.videoDetails.title);
  } catch (e) {
    console.error(e.message);
  }
}

test();
