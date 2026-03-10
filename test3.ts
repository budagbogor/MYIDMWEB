import play from "play-dl";

async function test() {
  try {
    const stream = await play.stream("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    console.log(Object.keys(stream));
  } catch (e) {
    console.error(e.message);
  }
}

test();
