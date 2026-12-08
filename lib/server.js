"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const net = require("net");
const zlib = require("zlib");
const proxy = require("http-proxy").createProxyServer({
  changeOrigin: true,
  selfHandleResponse: true,
});

const remotes = {
  "/module_env": 8081,
  "/module_component": 8082,
  "/module_app_info": 8083,
  "/module_html_editor": 8084,
  "/module_lang": 8086,
  "/module_common": 8087,
  "/module_tool": 8280,
};
const apps = {
  "/bao-cao": 8180,
  "/dashboard-app": 8085,
  "/kpis": 8088,
  "/hoa-hong": 8089,
  "/danh-muc-app": 8090,
  "/quan-tri-app": 8091,
  "/thu-ngan-app": 8092,
  "/thiet-lap-app": 8093,
  "/internal-app": 8094,
  "/qms": 8380,
  "/kiosk": 8480,
};
const ports = [8080, ...Object.values(remotes), ...Object.values(apps)];
const proxyPort = 19082;
// Một máy chỉ chạy một bản HIS tại một thời điểm nên cổng điều khiển cố định
// theo user là đủ; không cần phân biệt theo thư mục dự án.
const isWindows = process.platform === "win32";
// process.getuid() không tồn tại trên Windows; dùng username thay thế.
const userTag = isWindows
  ? (os.userInfo().username || "user").replace(/[^A-Za-z0-9_.-]/g, "_")
  : process.getuid();
// Windows không có Unix domain socket; named pipe là tương đương của nó.
const controlFile = isWindows
  ? "\\\\.\\pipe\\his-share-tester-" + userTag
  : path.join(os.tmpdir(), "his-share-tester-" + userTag + ".sock");
let tunnel;
let controlServer;
let stopping = false;
let controlListening = false;

function route(req) {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const internal = pathname.match(/^\/__local\/(\d+)(?=\/|$)/);
  if (internal) {
    const port = Number(internal[1]);
    if (!ports.includes(port)) return null;
    req.url = req.url.slice(internal[0].length) || "/";
    if (req.url.startsWith("?")) req.url = "/" + req.url;
    return port;
  }
  for (const [prefix, port] of Object.entries({ ...remotes, ...apps })) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) {
      req.url = req.url.slice(prefix.length) || "/";
      if (req.url.startsWith("?")) req.url = "/" + req.url;
      return port;
    }
  }
  return 8080;
}

proxy.on("proxyRes", (upstream, req, res) => {
  const type = upstream.headers["content-type"] || "";
  if (!/(?:javascript|html|json|css)/i.test(type) || upstream.statusCode === 304) {
    res.writeHead(upstream.statusCode, upstream.headers);
    upstream.pipe(res);
    return;
  }
  const chunks = [];
  upstream.on("data", (chunk) => chunks.push(chunk));
  upstream.on("end", () => {
    try {
      let body = Buffer.concat(chunks);
      const encoding = upstream.headers["content-encoding"];
      if (encoding === "gzip") body = zlib.gunzipSync(body);
      else if (encoding === "br") body = zlib.brotliDecompressSync(body);
      else if (encoding === "deflate") body = zlib.inflateSync(body);
      else if (encoding) throw new Error(`Unsupported encoding: ${encoding}`);
      let text = body.toString("utf8");
      if (/javascript/i.test(type)) {
        text = text.replace(
          /protocol=ws%3A&hostname=0\.0\.0\.0&port=(\d+)&pathname=%2Fws/g,
          (match, value) =>
            ports.includes(Number(value))
              ? `protocol=auto%3A&hostname=0.0.0.0&port=0&pathname=%2F__local%2F${value}%2Fws`
              : match
        );
      }
      text = text.replace(
        /(["'`])http:\/\/localhost:(808\d|809[0-4]|8180|8280|8380|8480)(\/?)\1/g,
        (match, quote, value, slash) =>
          ports.includes(Number(value))
            ? /javascript/i.test(type)
              ? `(window.location.origin + "/__local/${value}${slash}")`
              : `${quote}/__local/${value}${slash}${quote}`
            : match
      );
      if (/javascript/i.test(type) && req.localPort !== 8080) {
        text = text.replace(
          /(__webpack_require__\.p\s*=\s*)["']\/["']/g,
          `$1"/__local/${req.localPort}/"`
        );
      }
      if (/html/i.test(type) && req.localPort !== 8080) {
        text = text.replace(/(\b(?:src|href)=['"])\/(?!\/)/g, `$1/__local/${req.localPort}/`);
      }
      const headers = { ...upstream.headers };
      delete headers["content-encoding"];
      delete headers["content-length"];
      delete headers["transfer-encoding"];
      headers["content-length"] = Buffer.byteLength(text);
      res.writeHead(upstream.statusCode, headers);
      res.end(text);
    } catch (error) {
      if (!res.headersSent) res.writeHead(502);
      res.end("Could not serve local app");
      console.error(error);
    }
  });
  upstream.on("error", (error) => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
    console.error(error);
  });
});
proxy.on("error", (error, req, res) => {
  if (res && typeof res.writeHead === "function") {
    if (!res.headersSent) res.writeHead(502);
    res.end("Local app is not running");
  } else if (res) res.destroy();
  console.error(error.message);
});
const server = http.createServer((req, res) => {
  const port = route(req);
  if (!port) {
    res.writeHead(404);
    res.end();
    return;
  }
  req.localPort = port;
  proxy.web(req, res, { target: `http://127.0.0.1:${port}` });
});
server.on("upgrade", (req, socket, head) => {
  const port = route(req);
  if (!port) {
    socket.destroy();
    return;
  }
  proxy.ws(req, socket, head, { target: `http://127.0.0.1:${port}` }, () => socket.destroy());
});

function shutdown() {
  if (stopping) return;
  stopping = true;
  if (tunnel) tunnel.kill("SIGTERM");
  if (controlListening) controlServer.close();
  server.close();
}
controlServer = http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/stop") {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200);
  res.end("Stopping share-tester");
  shutdown();
});
function listenControl() {
  // Socket/pipe còn sót (tiến trình bị SIGKILL): không ai nghe thì dọn rồi mở lại.
  // Trên Windows, named pipe tự biến mất khi không còn ai lắng nghe nên không cần unlink.
  const probe = net.connect(controlFile);
  probe.on("connect", () => {
    probe.destroy();
    console.error("Đã có share-tester đang chạy. Dừng bằng his-stop-share-tester trước.");
    process.exit(1);
  });
  probe.on("error", () => {
    if (!isWindows) {
      try {
        fs.unlinkSync(controlFile);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    controlServer.listen(controlFile, () => {
      controlListening = true;
      // chmod trên named pipe Windows không áp dụng; quyền truy cập đã theo user hiện tại.
      if (!isWindows) fs.chmodSync(controlFile, 0o600);
    });
  });
}
listenControl();
controlServer.on("close", () => {
  controlListening = false;
  if (isWindows) return;
  try {
    fs.unlinkSync(controlFile);
  } catch (error) {
    if (error.code !== "ENOENT") console.error(error);
  }
});
controlServer.on("error", (error) => {
  console.error("Không mở được kênh điều khiển: " + error.message);
  process.exitCode = 1;
  shutdown();
});
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
  shutdown();
});
server.listen(proxyPort, "127.0.0.1", () => {
  try {
    execFileSync("cloudflared", ["--version"], { stdio: "ignore" });
  } catch (error) {
    console.error("Cần cài cloudflared trước khi chia sẻ (brew install cloudflared).");
    process.exitCode = 1;
    shutdown();
    return;
  }
  const check = http.get("http://127.0.0.1:8080/", (response) => {
    response.resume();
    if (response.statusCode !== 200) {
      console.error("Ứng dụng chính chưa sẵn sàng trên localhost:8080.");
      process.exitCode = 1;
      shutdown();
      return;
    }
    if (stopping) return;
    console.log("Đang tạo link chia sẻ; nhấn Ctrl+C để dừng.");
    tunnel = spawn(
      "cloudflared",
      [
        "tunnel",
        "--config",
        path.join(__dirname, "..", "config.yml"),
        "--no-autoupdate",
        "--url",
        `http://127.0.0.1:${proxyPort}`,
      ],
      { stdio: "inherit" }
    );
    tunnel.on("error", (error) => {
      console.error(error.message);
      process.exitCode = 1;
      shutdown();
    });
    tunnel.on("exit", (code) => {
      // code là null khi cloudflared bị kill bằng signal: coi là lỗi.
      if (!stopping) process.exitCode = code ?? 1;
      shutdown();
    });
  });
  check.setTimeout(5000, () => check.destroy(new Error("timeout")));
  check.on("error", () => {
    console.error("Ứng dụng chính chưa sẵn sàng trên localhost:8080.");
    process.exitCode = 1;
    shutdown();
  });
});
