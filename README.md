# expo/fetch on iOS: a POST on an idle connection waits ~10s, then fails

`expo/fetch` on iOS uses one `URLSession` for the app's lifetime. URLSession sends no
HTTP/2 keepalive pings, so after the app has been idle it reuses a connection that a NAT
or load balancer dropped without sending a FIN or RST. Nothing answers on that connection.
URLSession resends idempotent requests on its own, but not a `POST`, so the `POST` waits
about 10 seconds and rejects with "The network connection was lost"
(`NSURLErrorNetworkConnectionLost`, -1005). The next request opens a new connection and
works.

## What's here

- `App.js`: one button. It sends a `POST` with `expo/fetch`, waits 45s, then sends two more.
- `server/server.mjs`: an HTTP/2 + TLS server behind a TCP proxy that silently drops a
  connection once it has carried no bytes for 30s. The proxy keeps reading from the socket,
  forwards nothing, and never closes it.

## Steps

1. `npm install`
2. `./server/make-certs.sh`, then trust its CA in a booted iOS Simulator:
   `xcrun simctl keychain booted add-root-cert server/certs/ca.pem`
3. `node server/server.mjs`
4. Run a **Release** build on that Simulator: `npx expo run:ios --configuration Release`
   (or `eas build -p ios --profile simulator-release`). With `expo-dev-client` in a debug
   build, the network inspector's `URLProtocol` runs requests on its own session instead.
5. Tap **POST, idle 45s, POST, POST** and wait about a minute.

## Expected

All three requests succeed in well under a second.

## Actual (Expo SDK 58.1.1, iPhone 16e Simulator, iOS 18.6)

```
12:23:09.846 POST 1: HTTP 200 after 84ms
12:23:09.846 idle 45s
12:24:04.677 POST 2: failed after 9830ms: fetch failed: The network connection was lost.
12:24:04.697 POST 3: HTTP 200 after 20ms
```

Server log: URLSession writes `POST 2` to the dropped connection, then a few small
frames (likely HTTP/2 PINGs), gives up after ~10s and closes it. `POST 3` opens a new
connection.

```
12:23:09.815 conn#1 open
12:23:09.836 h2 session#1 POST /echo received
12:23:39.939 conn#1 idle 30000ms: now silently dropping bytes
12:23:54.854 conn#1 dropped 50 bytes from the app
12:23:54.855 conn#1 dropped 49 bytes from the app
12:23:58.657 conn#1 dropped 39 bytes from the app
12:24:04.659 conn#1 dropped 39 bytes from the app
12:24:04.660 conn#1 dropped 24 bytes from the app
12:24:04.664 conn#1 closed by the app
12:24:04.684 conn#2 open
12:24:04.695 h2 session#2 POST /echo received
```
