import process from "node:process";
import "../dist/server.js";
process.on("message", () => {
  process.send({ rss: process.memoryUsage().rss, ...process.cpuUsage() });
});
process.channel.unref();
