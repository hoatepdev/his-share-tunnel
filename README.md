# his-share-tester

Chia sẻ tạm bản `his-frontend` đang chạy trên máy dev ra Internet qua
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/),
để tester mở được mà không cần deploy.

Gói này gom các cổng microfrontend của `his-frontend` (shell `8080` và các
remote/app con) qua một proxy nội bộ, rồi tạo một *Quick Tunnel* trỏ vào
proxy đó. Link sinh ra là **công khai**: ai có URL đều mở được, và link này
thường đổi mỗi lần bật lại.

## Yêu cầu

- Node.js >= 14.
- [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/)
  đã cài và có trong `PATH` (`brew install cloudflared` trên macOS, `choco
  install cloudflared` hoặc tải binary trên Windows, gói của distro hoặc tải
  binary trên Linux).
- `his-frontend` đang chạy `yarn start` (hoặc ít nhất shell ở `localhost:8080`)
  trên **cùng máy**.
- Chạy được trên macOS, Linux và Windows. Đã kiểm tra trên macOS; Linux và
  Windows dùng cùng logic nhưng chưa được chạy thử trực tiếp.

## Cài đặt

```sh
npm install -g his-share-tunnel
```

Gói cài ra hai lệnh:

| Lệnh | Tác dụng |
| --- | --- |
| `his-share-tester` | Khởi động proxy và tạo link chia sẻ. |
| `his-stop-share-tester` | Dừng một phiên đang chạy, từ bất kỳ terminal nào. |

## Dùng

1. Chạy `his-frontend` trên máy (ví dụ `yarn start`) và đảm bảo
   `http://localhost:8080` mở được.
2. Ở một terminal khác, chạy:

   ```sh
   his-share-tester
   ```

3. Chờ đến khi thấy dòng `Your quick Tunnel has been created!` cùng URL dạng
   `https://<ngẫu-nhiên>.trycloudflare.com`. Gửi URL đó cho tester. Lần đầu có
   thể mất vài giây để link truy cập được.
4. Khi tester xong việc, nhấn `Ctrl+C` ở terminal đang chạy, hoặc dừng từ terminal
   khác:

   ```sh
   his-stop-share-tester
   ```

## Cách hoạt động

```
trình duyệt tester ──https──> Cloudflare ──> cloudflared (Quick Tunnel)
                                                    │
                                                    ▼
                                  proxy 127.0.0.1:19082 (his-share-tester)
                                                    │ định tuyến theo đường dẫn
                    ┌───────────────────────────────┼──────────────────────┐
                    ▼                               ▼                      ▼
         shell 127.0.0.1:8080        remote 8081–8084, 8086, 8087, 8280   app 8085, 8088–8094,
                                                                          8180, 8380, 8480
```

- **Định tuyến:** đường dẫn bắt đầu bằng `/module_*` hoặc `/bao-cao`, `/kpis`,
  `/qms`, ... được chuyển tới đúng cổng. Đường dẫn còn lại đi tới shell `8080`.
- **Viết lại nội dung:** HTML, JS, CSS và JSON trả về được sửa để trình duyệt
  gọi lại qua tiền tố `/__local/<cổng>/`, nhờ vậy tài nguyên và WebSocket
  (hot reload) vẫn đi qua tunnel.
- **Kênh điều khiển:** `his-share-tester` mở một Unix socket tại
  `$TMPDIR/his-share-tester-<uid>.sock` (quyền `600`) trên macOS/Linux, hoặc
  một named pipe `\\.\pipe\his-share-tester-<user>` trên Windows.
  `his-stop-share-tester` gửi yêu cầu dừng qua kênh này.

## Xử lý lỗi thường gặp

| Thông báo | Nguyên nhân | Cách xử lý |
| --- | --- | --- |
| `Cần cài cloudflared trước khi chia sẻ` | Không tìm thấy `cloudflared` trong `PATH`. | `brew install cloudflared`, rồi chạy lại. |
| `Ứng dụng chính chưa sẵn sàng trên localhost:8080` | Shell `his-frontend` chưa chạy, hoặc không trả về HTTP 200 trong 5 giây. | Chạy `yarn start` và đợi build xong. |
| `Đã có share-tester đang chạy` | Một phiên khác vẫn đang chạy. | Dừng bằng `his-stop-share-tester`. |
| `Không có share-tester đang chạy` | Không có phiên nào để dừng. | Bỏ qua, hoặc kiểm tra xem terminal gốc có còn mở không. |
| `Không mở được kênh điều khiển` | Quyền ghi vào thư mục tạm bị lỗi. | Kiểm tra `$TMPDIR` và thử lại. |
| Trang trắng hoặc `Local app is not running` | Một app con (ví dụ `:8085`) chưa chạy. | Khởi động app đó trong `his-frontend`, rồi tải lại trang. |

Nếu `his-share-tester` tự thoát với mã khác 0 khi đang chạy, thường là
`cloudflared` bị dừng bất ngờ. Chạy lại lệnh là đủ.

## Cấu hình

- **`config.yml`:** chỉ định tuyến ingress của `cloudflared`, trỏ tới proxy
  `http://127.0.0.1:19082`. Thường không cần sửa.
- **Danh sách cổng:** được khai báo trong `lib/server.js` (`remotes`, `apps`,
  `ports`). Danh sách hiện tại:
  - shell: `8080`
  - remote: `8081`, `8082`, `8083`, `8084`, `8086`, `8087`, `8280`
  - app: `8085`, `8088`–`8094`, `8180`, `8380`, `8480`

  `ports` được tự suy ra từ hai bảng trên. Ngoài ra, regex viết lại nội dung
  trong `lib/server.js` có liệt kê cổng cứng (`808\d|809[0-4]|8180|8280|8380|8480`).
  Khi thêm hoặc đổi cổng, cần cập nhật cả regex này.

## Lưu ý và rủi ro

- Link là **công khai, không xác thực**: chỉ gửi cho người cần, và tắt chia
  sẻ ngay khi tester xong việc.
- Ứng dụng vẫn gọi API theo cấu hình dev hiện tại của `his-frontend`. Chỉ
  chia sẻ khi trỏ về môi trường test, không phải dữ liệu thật.
- Đây là Quick Tunnel: link **không cố định**, mỗi lần bật thường ra URL
  khác; không dùng để chia sẻ lâu dài.
- Tool gắn cứng danh sách cổng của `his-frontend`. Dùng cho repo khác hoặc đổi
  cổng thì cần sửa `lib/server.js`.

## Phát triển

Chạy trực tiếp từ mã nguồn, không cần cài global:

```sh
npm install
node bin/his-share-tester.js
```

Repo chưa có bộ test tự động. Trước khi publish, nên kiểm tra thủ công:

```sh
npm pack --dry-run   # xem danh sách file sẽ được đóng gói
```

Publish lên npm dùng `npm publish --access public`.
