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
  đã cài và có trong `PATH` (`brew install cloudflared` trên macOS).
- `his-frontend` đang chạy `yarn start` (hoặc ít nhất shell ở `localhost:8080`)
  trên **cùng máy**.

## Cài đặt

```sh
npm install -g git+ssh://git@gitlab.isofh.com.vn/hoant2.isofh/his-cloudeflare-tunnel.git
```

## Dùng

```sh
his-share-tester
```

In ra URL dạng `https://<ngẫu-nhiên>.trycloudflare.com`. Gửi URL đó cho
tester. Nhấn `Ctrl+C` để dừng.

Dừng từ một terminal khác (ví dụ khi đã đóng terminal gốc):

```sh
his-stop-share-tester
```

## Lưu ý và rủi ro

- Link là **công khai, không xác thực**: chỉ gửi cho người cần, và tắt chia
  sẻ ngay khi tester xong việc.
- Ứng dụng vẫn gọi API theo cấu hình dev hiện tại của `his-frontend`. Chỉ
  chia sẻ khi trỏ về môi trường test, không phải dữ liệu thật.
- Đây là Quick Tunnel: link **không cố định**, mỗi lần bật thường ra URL
  khác; không dùng để chia sẻ lâu dài.
- Tool gắn cứng danh sách cổng của `his-frontend` (`8080`–`8094`, `8180`,
  `8280`, `8380`, `8480`). Dùng cho repo khác hoặc đổi cổng thì cần sửa
  `lib/server.js`.
