"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const isWindows = process.platform === "win32";
// process.getuid() không tồn tại trên Windows; dùng username thay thế, khớp với lib/server.js.
const userTag = isWindows
  ? (os.userInfo().username || "user").replace(/[^A-Za-z0-9_.-]/g, "_")
  : process.getuid();
const socketPath = isWindows
  ? "\\\\.\\pipe\\his-share-tester-" + userTag
  : path.join(os.tmpdir(), "his-share-tester-" + userTag + ".sock");
try {
  // Named pipe Windows không phải file thường nên không lstat/kiểm uid được;
  // việc kết nối thất bại (catch bên dưới) đã đủ để báo "không có share-tester".
  if (!isWindows) {
    const stat = fs.lstatSync(socketPath);
    if (!stat.isSocket() || stat.uid !== process.getuid())
      throw new Error("Kênh điều khiển không hợp lệ.");
  }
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
