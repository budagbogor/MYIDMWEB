import axios from "axios";

async function test() {
  try {
    const res = await axios.post("http://localhost:3000/api/analyze", {
      url: "https://file-examples.com/storage/fe22d2f1d267d26422f2814/2017/04/file_example_MP4_480_1_5MG.mp4"
    });
    console.log(res.data);
  } catch (e) {
    console.error(e.message);
  }
}

test();
