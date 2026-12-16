/**
 * Прямое соединение двух браузеров (WebRTC) для тестового онлайна.
 * Чтобы браузеры нашли друг друга, нужен «почтальон»: открытые бесплатные MQTT-серверы
 * (HiveMQ и Mosquitto). Через них проходят приглашение и ответ с адресами. Сам бой идёт
 * напрямую между игроками. Если прямой путь закрыт (роутер или оператор не пускает), через
 * несколько секунд ходы начинают идти через тех же почтальонов: медленнее, но проходит везде.
 * Библиотеки не нужны: WebRTC встроен в браузер.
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
  /** true — ходы идут через почтальонов (прямое соединение не получилось). */
  readonly relayed: boolean;
}

/** Код комнаты: 6 знаков без похожих букв и цифр. */
export function roomCode(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => abc[b % abc.length]).join("");
}

type Letter =
  | { from: string; kind: "offer" | "answer"; sdp: RTCSessionDescriptionInit }
  | { from: string; kind: "data"; seq: number; body: unknown[] };
type DataLetter = Extract<Letter, { kind: "data" }>;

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

/** Общая часть канала: письма, пришедшие раньше, чем игра повесила обработчик, не теряются. */
function makeChannel(relayed: boolean, send: (data: unknown) => void) {
  const early: unknown[] = [];
  let handler: Channel["onmessage"];
  let closed = false;
  const channel = { relayed, send } as Channel;
  Object.defineProperty(channel, "onmessage", {
    get: () => handler,
    set: (fn: Channel["onmessage"]) => {
      handler = fn;
      while (handler && early.length) handler(early.shift());
    },
  });
  return {
    channel,
    deliver(data: unknown) {
      if (handler) handler(data);
      else early.push(data);
    },
    close() {
      if (closed) return;
      closed = true;
      channel.onclose?.();
    },
  };
}

/** Прямой канал между браузерами. */
function direct(dc: RTCDataChannel, pc: RTCPeerConnection, box: Mailbox): Channel {
  const c = makeChannel(false, (data) => {
    if (dc.readyState === "open") dc.send(JSON.stringify(data));
  });
  dc.onmessage = (event) => c.deliver(JSON.parse(String(event.data)));
  dc.onclose = c.close;
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") c.close();
  };
  // Соединение установлено: почтальон больше не нужен.
  box.close();
  console.info("онлайн: прямое соединение");
  return c.channel;
}

/** Письма с ходами от друга, пришедшие до того, как выбран путь. */
class Inbox {
  private readonly early: DataLetter[] = [];
  private fn?: (letter: DataLetter) => void;
  private resolveFirst: () => void = () => {};
  readonly first = new Promise<void>((r) => (this.resolveFirst = r));
  push(letter: DataLetter) {
    this.resolveFirst();
    if (this.fn) this.fn(letter);
    else this.early.push(letter);
  }
  listen(fn: (letter: DataLetter) => void) {
    this.fn = fn;
    for (const letter of this.early.splice(0)) fn(letter);
  }
}

/** Запасной путь: ходы идут через почтальонов. Пачка раз в 60 мс, чтобы не слать по письму на тик. */
function relay(box: Mailbox, id: string, inbox: Inbox, pc: RTCPeerConnection): Channel {
  pc.close();
  let seq = 0;
  let queue: unknown[] = [];
  let timer = 0;
  const flush = () => {
    timer = 0;
    const body = queue;
    queue = [];
    box.post({ from: id, kind: "data", seq: ++seq, body }).catch(() => {});
  };
  const c = makeChannel(true, (data) => {
    queue.push(data);
    timer ||= window.setTimeout(flush, 60);
  });
  let heard = performance.now();
  inbox.listen((letter) => {
    heard = performance.now();
    for (const data of letter.body) c.deliver(data);
  });
  // Друг молчит 15 секунд — считаем, что он ушёл.
  const watch = window.setInterval(() => {
    if (performance.now() - heard < 15000) return;
    // Почтальонов не закрываем: если друг вернётся во вкладку, бой продолжится.
    window.clearInterval(watch);
    c.close();
  }, 2000);
  console.info("онлайн: ходы через почтальонов");
  return c.channel;
}

const me = () => roomCode() + roomCode();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** ?relay — сразу запасной путь (проверка). */
const forceRelay = () => new URLSearchParams(location.search).has("relay");

/** Создатель комнаты: ждёт, пока друг откроет ссылку. */
export async function hostRoom(code: string, say: (text: string) => void): Promise<Channel> {
  const id = me();
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const inbox = new Inbox();
  let guest: string | undefined;
  let resolveOffer: (l: Letter) => void = () => {};
  const offer = new Promise<Letter>((r) => (resolveOffer = r));
  const box = await mailbox(code, (letter) => {
    if (letter.kind === "offer" && letter.from !== id && !guest) {
      guest = letter.from;
      resolveOffer(letter);
    } else if (letter.kind === "data" && letter.from === guest) inbox.push(letter);
  });
  const open = new Promise<RTCDataChannel>((resolve) => {
    pc.ondatachannel = (event) => {
      const dc = event.channel;
      dc.onopen = () => resolve(dc);
    };
  });
  const letter = await offer;
  if (letter.kind === "data") throw new Error("Неожиданное письмо");
  say("Друг нашёлся, соединяемся…");
  await pc.setRemoteDescription(letter.sdp);
  await pc.setLocalDescription(await pc.createAnswer());
  await box.post({ from: id, kind: "answer", sdp: await gathered(pc) });
  const dc = await Promise.race([open, sleep(forceRelay() ? 0 : 6000).then(() => null)]);
  return dc ? direct(dc, pc, box) : relay(box, id, inbox, pc);
}

/** Друг: подключается к комнате по коду из ссылки. */
export async function joinRoom(code: string, say: (text: string) => void): Promise<Channel> {
  const id = me();
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const inbox = new Inbox();
  let host: string | undefined;
  let resolveAnswer: (l: Letter) => void = () => {};
  const answer = new Promise<Letter>((r) => (resolveAnswer = r));
  const box = await mailbox(code, (letter) => {
    if (letter.kind === "answer" && letter.from !== id && !host) {
      host = letter.from;
      resolveAnswer(letter);
    } else if (letter.kind === "data" && letter.from === host) inbox.push(letter);
  });
  const dc = pc.createDataChannel("game", { ordered: true });
  const open = new Promise<void>((resolve) => (dc.onopen = () => resolve()));
  await pc.setLocalDescription(await pc.createOffer());
  await box.post({ from: id, kind: "offer", sdp: await gathered(pc) });
  const reply = await Promise.race([answer, sleep(20000).then(() => null)]);
  if (!reply || reply.kind === "data")
    throw new Error("Комната не отвечает. Попросите у друга новую ссылку");
  say("Соединяемся…");
  await pc.setRemoteDescription(reply.sdp);
  // Создатель первым решает, какой путь: если от него пришли ходы через почтальонов — берём их.
  const way = await Promise.race([
    open.then(() => "direct" as const),
    inbox.first.then(() => "relay" as const),
    sleep(9000).then(() => "relay" as const),
  ]);
  return way === "direct" ? direct(dc, pc, box) : relay(box, id, inbox, pc);
}
