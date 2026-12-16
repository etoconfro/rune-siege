/**
 * Прямое соединение двух браузеров (WebRTC) для тестового онлайна.
 * Чтобы браузеры нашли друг друга, нужен «почтальон»: открытые бесплатные MQTT-серверы
 * (HiveMQ и Mosquitto). Через них один раз проходят приглашение и ответ с адресами. Сам бой
 * идёт напрямую между игроками. Библиотеки не нужны: WebRTC встроен в браузер.
 * Для проверки в двух вкладках одного браузера есть ?local: почтальон — BroadcastChannel.
 */

const ICE: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
];
const TOPIC = "rune-siege-v1-";

export interface Channel {
  send(data: unknown): void;
  onmessage?: (data: unknown) => void;
  onclose?: () => void;
}

/** Код комнаты: 6 знаков без похожих букв и цифр. */
export function roomCode(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => abc[b % abc.length]).join("");
}

interface Letter {
  from: string;
  kind: "offer" | "answer";
  sdp: RTCSessionDescriptionInit;
}

interface Mailbox {
  post(letter: Letter): Promise<void>;
  close(): void;
}

/** Открытые MQTT-серверы. Подключаемся ко всем доступным и пишем во все: так оба игрока
 * встретятся, даже если один из серверов у кого-то недоступен. */
const BROKERS = ["wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];

const utf8 = new TextEncoder();
/** Длина пакета MQTT: по 7 бит в байте. */
function varint(n: number) {
  const out: number[] = [];
  do {
    let byte = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) byte |= 128;
    out.push(byte);
  } while (n > 0);
  return out;
}
const str = (text: string) => {
  const bytes = utf8.encode(text);
  return [bytes.length >> 8, bytes.length & 255, ...bytes];
};
const packet = (type: number, body: number[]) =>
  new Uint8Array([type, ...varint(body.length), ...body]);

/** Одно подключение к MQTT-серверу (протокол 3.1.1, только QoS 0). */
function mqtt(url: string, topic: string, receive: (text: string) => void): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, "mqtt");
    ws.binaryType = "arraybuffer";
    const fail = () => reject(new Error(url));
    const timer = setTimeout(fail, 6000);
    let ping = 0;
    ws.onerror = fail;
    ws.onclose = () => clearInterval(ping);
    ws.onopen = () => {
      const id = "rs" + roomCode() + roomCode();
      // CONNECT: «MQTT», версия 4, чистая сессия, пульс 60 с.
      ws.send(packet(0x10, [...str("MQTT"), 4, 2, 0, 60, ...str(id)]));
    };
    ws.onmessage = (event) => {
      const data = new Uint8Array(event.data as ArrayBuffer);
      const type = data[0]! >> 4;
      if (type === 2) {
        // CONNACK: подписываемся на тему комнаты.
        ws.send(packet(0x82, [0, 1, ...str(topic), 0]));
      } else if (type === 9) {
        clearTimeout(timer);
        ping = window.setInterval(() => ws.send(new Uint8Array([0xc0, 0])), 30000);
        resolve(ws);
      } else if (type === 3) {
        // Пропускаем длину пакета, затем имя темы — дальше само письмо.
        let i = 1;
        while (data[i]! & 128) i++;
        i++;
        const len = (data[i]! << 8) | data[i + 1]!;
        receive(new TextDecoder().decode(data.subarray(i + 2 + len)));
      }
    };
  });
}

/** Почтальон на MQTT: все письма комнаты идут в одну тему. */
async function broker(code: string, receive: (l: Letter) => void): Promise<Mailbox> {
  const topic = TOPIC + code;
  const seen = new Set<string>();
  const take = (text: string) => {
    // Одно и то же письмо приходит с каждого сервера: берём один раз.
    if (seen.has(text)) return;
    seen.add(text);
    try {
      receive(JSON.parse(text) as Letter);
    } catch {
      // Чужое сообщение в той же теме — пропускаем.
    }
  };
  const results = await Promise.allSettled(BROKERS.map((url) => mqtt(url, topic, take)));
  const sockets = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!sockets.length) throw new Error("Серверы соединения недоступны, попробуйте позже");
  return {
    async post(letter) {
      const body = [...str(topic), ...utf8.encode(JSON.stringify(letter))];
      for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.send(packet(0x30, body));
    },
    close: () => {
      for (const ws of sockets) ws.close();
    },
  };
}

/** Почтальон для двух вкладок одного браузера (проверка без интернета). */
async function local(code: string, receive: (l: Letter) => void): Promise<Mailbox> {
  const bc = new BroadcastChannel(TOPIC + code);
  bc.onmessage = (event) => receive(event.data as Letter);
  return {
    async post(letter) {
      bc.postMessage(letter);
    },
    close: () => bc.close(),
  };
}

const mailbox = (code: string, receive: (l: Letter) => void) =>
  new URLSearchParams(location.search).has("local") ? local(code, receive) : broker(code, receive);

/** Описание соединения со всеми адресами сразу: одно письмо вместо десятка. */
async function gathered(pc: RTCPeerConnection): Promise<RTCSessionDescriptionInit> {
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((resolve) => {
      const done = () => pc.iceGatheringState === "complete" && resolve();
      pc.addEventListener("icegatheringstatechange", done);
      // Медленный STUN не должен держать игру: через 3 с отправляем, что собрали.
      setTimeout(resolve, 3000);
    });
  return pc.localDescription!.toJSON() as RTCSessionDescriptionInit;
}

function wrap(dc: RTCDataChannel, pc: RTCPeerConnection, box: Mailbox): Channel {
  const channel: Channel = {
    send: (data) => {
      if (dc.readyState === "open") dc.send(JSON.stringify(data));
    },
  };
  // Письма, пришедшие раньше, чем игра повесила обработчик, не теряются.
  const early: unknown[] = [];
  dc.onmessage = (event) => {
    const data: unknown = JSON.parse(String(event.data));
    if (channel.onmessage) {
      for (const d of early.splice(0)) channel.onmessage(d);
      channel.onmessage(data);
    } else early.push(data);
  };
  let handler: Channel["onmessage"];
  Object.defineProperty(channel, "onmessage", {
    get: () => handler,
    set: (fn: Channel["onmessage"]) => {
      handler = fn;
      if (fn) for (const d of early.splice(0)) fn(d);
    },
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    channel.onclose?.();
  };
  dc.onclose = close;
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") close();
  };
  // Соединение установлено: почтальон больше не нужен.
  box.close();
  return channel;
}

const me = () => roomCode() + roomCode();

/** Создатель комнаты: ждёт, пока друг откроет ссылку. */
export async function hostRoom(code: string): Promise<Channel> {
  const id = me();
  const pc = new RTCPeerConnection({ iceServers: ICE });
  let guest: string | undefined;
  let resolveOffer: (l: Letter) => void = () => {};
  const offer = new Promise<Letter>((r) => (resolveOffer = r));
  const box = await mailbox(code, (letter) => {
    if (letter.kind === "offer" && letter.from !== id && !guest) {
      guest = letter.from;
      resolveOffer(letter);
    }
  });
  const open = new Promise<RTCDataChannel>((resolve) => {
    pc.ondatachannel = (event) => {
      const dc = event.channel;
      dc.onopen = () => resolve(dc);
    };
  });
  const letter = await offer;
  console.info("онлайн: приглашение получено");
  await pc.setRemoteDescription(letter.sdp);
  await pc.setLocalDescription(await pc.createAnswer());
  await box.post({ from: id, kind: "answer", sdp: await gathered(pc) });
  console.info("онлайн: ответ отправлен");
  const dc = await withTimeout(open, "Не удалось соединиться напрямую. Попробуйте другую сеть");
  return wrap(dc, pc, box);
}

/** Друг: подключается к комнате по коду из ссылки. */
export async function joinRoom(code: string): Promise<Channel> {
  const id = me();
  const pc = new RTCPeerConnection({ iceServers: ICE });
  let resolveAnswer: (l: Letter) => void = () => {};
  const answer = new Promise<Letter>((r) => (resolveAnswer = r));
  const box = await mailbox(code, (letter) => {
    if (letter.kind === "answer" && letter.from !== id) resolveAnswer(letter);
  });
  const dc = pc.createDataChannel("game", { ordered: true });
  const open = new Promise<void>((resolve) => (dc.onopen = () => resolve()));
  await pc.setLocalDescription(await pc.createOffer());
  await box.post({ from: id, kind: "offer", sdp: await gathered(pc) });
  console.info("онлайн: приглашение отправлено");
  const reply = await withTimeout(answer, "Комната не отвечает. Попросите у друга новую ссылку");
  console.info("онлайн: ответ получен");
  await pc.setRemoteDescription(reply.sdp);
  await withTimeout(open, "Не удалось соединиться напрямую. Попробуйте другую сеть");
  return wrap(dc, pc, box);
}

function withTimeout<T>(promise: Promise<T>, message: string, ms = 20000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}
