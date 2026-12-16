import type { Side } from "../shared/grid";
import { hostRoom, joinRoom, roomCode, type Channel } from "./peer";
import { INPUT_DELAY, RELAY_DELAY } from "./lockstep";

/**
 * Экран комнаты для игры с другом. ?host — создать комнату и показать ссылку,
 * ?room=<код> — войти по ссылке друга. Создатель играет снизу синими ("player"),
 * друг — красными ("enemy"), но тоже видит свою сторону снизу.
 */
export interface Online {
  channel: Channel;
  local: Side;
  seed: number;
  /** Задержка ввода в тиках, одна на обоих. */
  delay: number;
}

function overlay() {
  const box = document.createElement("div");
  box.className = "lobby";
  box.innerHTML = `<div class="panel"><h2>Игра с другом</h2><p class="msg"></p>
    <div class="link" hidden><input readonly /><button type="button" class="share">Отправить</button></div>
    <div class="spinner" aria-hidden="true"></div>
    <button type="button" class="leave">Играть с ботом</button></div>`;
  document.body.append(box);
  box.querySelector<HTMLButtonElement>(".leave")!.onclick = () => {
    location.href = location.pathname;
  };
  return {
    box,
    say(text: string) {
      box.querySelector(".msg")!.textContent = text;
    },
    fail(text: string) {
      this.say(text);
      box.querySelector(".spinner")?.remove();
      box.querySelector<HTMLElement>(".link")!.hidden = true;
    },
  };
}

/** Первое сообщение после соединения. */
function next(channel: Channel): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    channel.onmessage = (data) => {
      // Снимаем обработчик: следующие письма подождут игру в канале и не потеряются.
      channel.onmessage = undefined;
      resolve(data as Record<string, unknown>);
    };
  });
}

export async function connectOnline(params: URLSearchParams): Promise<Online | null> {
  const room = params.get("room");
  if (!room && !params.has("host")) return null;
  const ui = overlay();
  try {
    if (room) {
      ui.say("Подключаемся к другу…");
      const channel = await joinRoom(room, (text) => ui.say(text));
      const hello = await next(channel);
      channel.send({ ready: true });
      ui.box.remove();
      return {
        channel,
        local: "enemy",
        seed: Number(hello.seed) >>> 0,
        delay: Number(hello.delay) || INPUT_DELAY,
      };
    }
    const code = roomCode();
    const url = `${location.origin}${location.pathname}?room=${code}${params.has("local") ? "&local" : ""}`;
    ui.say("Отправьте другу ссылку. Игра начнётся, когда он её откроет.");
    const link = ui.box.querySelector<HTMLElement>(".link")!;
    link.hidden = false;
    const input = link.querySelector("input")!;
    input.value = url;
    input.onclick = () => input.select();
    const share = link.querySelector<HTMLButtonElement>(".share")!;
    share.onclick = async () => {
      if (navigator.share) {
        await navigator.share({ title: "RUNE SIEGE", text: "Сыграем?", url }).catch(() => {});
        return;
      }
      await navigator.clipboard?.writeText(url);
      share.textContent = "Скопировано";
    };
    const channel = await hostRoom(code, (text) => ui.say(text));
    ui.say("Друг подключился!");
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    // Через почтальонов ходы идут дольше: даём им больший запас.
    const delay = channel.relayed ? RELAY_DELAY : INPUT_DELAY;
    const ready = next(channel);
    channel.send({ seed, delay });
    await ready;
    ui.box.remove();
    return { channel, local: "player", seed, delay };
  } catch (err) {
    ui.fail(err instanceof Error ? err.message : String(err));
    // Ждём, пока игрок нажмёт «Играть с ботом».
    return new Promise(() => {});
  }
}
