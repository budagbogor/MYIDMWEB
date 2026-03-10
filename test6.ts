import youtubedl from "youtube-dl-exec";

async function test() {
  try {
    const info = await youtubedl("https://www.youtube.com/watch?v=SUUO8QRPlDk", {
      dumpSingleJson: true,
      noWarnings: true,
      noCheckCertificate: true,
      preferFreeFormats: true,
      geoBypass: true,
    });
    console.log(info.title);
  } catch (e) {
    console.error(e.message);
  }
}

test();
