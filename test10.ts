import axios from "axios";

async function test() {
  try {
    const res = await axios.get("https://inv.tux.pizza/api/v1/videos/SUUO8QRPlDk");
    console.log(res.data.title);
    console.log(res.data.formatStreams.length);
  } catch (e) {
    console.error(e.message);
  }
}

test();
