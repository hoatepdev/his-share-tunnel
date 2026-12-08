"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const socketPath = path.join(os.tmpdir(), "his-share-tester-" + process.getuid() + ".sock");
try {
  const stat = fs.lstatSync(socketPath);
  if (!stat.isSocket() || stat.uid !== process.getuid())
    throw new Error("Kênh điều khiển không hợp lệ.");
  const req = http.request({ socketPath, path: "/stop", method: "POST" }, (res) => {
    res.resume();
    if (res.statusCode === 200) console.log("Đã yêu cầu dừng share-tester.");
    else {
      console.error("Không dừng được share-tester.");
      process.exitCode = 1;
    }
  });
  req.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  req.end();
} catch (error) {
  console.error("Không có share-tester đang chạy: " + error.message);
  process.exitCode = 1;
}
