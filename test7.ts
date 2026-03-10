import play from "play-dl";

async function test() {
  try {
    const info = await play.video_info("https://www.youtube.com/watch?v=SUUO8QRPlDk");
    console.log(info.video_details.title);
  } catch (e) {
    console.error(e.message);
  }
}

test();
