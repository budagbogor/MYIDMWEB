import axios from "axios";

async function test() {
  try {
    const res = await axios.post("https://api.cobalt.tools/api/json", {
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      vQuality: "720"
    }, {
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0"
      }
    });
    console.log(res.data);
  } catch (e) {
    console.error(e.response?.data || e.message);
  }
}

test();
