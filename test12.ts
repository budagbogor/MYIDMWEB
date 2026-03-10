import axios from "axios";

async function test() {
  try {
    const res = await axios.get("https://raw.githubusercontent.com/imputnet/cobalt/main/docs/instances.json");
    console.log(res.data);
  } catch (e) {
    console.error(e.message);
  }
}

test();
