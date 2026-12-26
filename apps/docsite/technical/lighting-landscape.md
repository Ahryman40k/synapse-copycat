# The lighting landscape

What else lights a gaming room, and what of it can be driven from Linux. A map
for choosing the next protocol — Moodlight drives **Razer** (through OpenRazer)
and **Twinkly** (its own `libs/twinkly`) today, and nothing below is
implemented.

::: warning How much of this is checked
Compiled on 2026-12-22. Only the **OpenRGB** and **Govee** rows were checked
against sources (listed at the end); the rest is a working summary of the
ecosystem, to be confirmed before anything is built on it. Support is almost
always **per model**, never per brand — a brand name in a table is a place to
start looking, not a promise.
:::

## What matters for Moodlight

Moodlight's engine composes an image and streams it at 10–60 frames a second. So
the question for each system is not only "can Linux reach it" but **can it take
a stream**:

- **Real-time** — a frame API (UDP, usually) that accepts colours per LED or
  per segment many times a second. These can join a group like a Twinkly does.
- **State only** — on/off, one colour, a scene. These can follow a group's
  _average_ colour, slowly, the way a Razer device without a matrix does
  (ENG-3), but cannot animate.

## Room lighting

| Brand / system                    | How it is driven                                                 | From Linux                  | Real-time                                        |
| --------------------------------- | ---------------------------------------------------------------- | --------------------------- | ------------------------------------------------ |
| **Philips Hue**                   | Zigbee bridge; REST v1/v2; **Entertainment API** (DTLS over UDP) | ✅ documented by the vendor | ✅ ~25 fps, per light/segment                    |
| **Nanoleaf** (Shapes, Lines, 4D…) | OpenAPI (REST); **External Control** streaming over UDP          | ✅ documented by the vendor | ✅ per panel                                     |
| **Govee**                         | **LAN API** over UDP (per model, opt-in); BLE; cloud API         | ✅ LAN and BLE              | ✅ on models with the Razer protocol — see below |
| **LIFX**                          | binary LAN protocol over UDP                                     | ✅ documented by the vendor | ✅ per zone                                      |
| **Twinkly**                       | xled: HTTP + UDP 7777                                            | ✅ **in Moodlight**         | ✅                                               |
| **WLED** (ESP32/ESP8266, DIY)     | JSON over HTTP; **DDP**, E1.31/sACN, UDP realtime                | ✅ open source              | ✅ the simplest of all                           |
| Yeelight / Xiaomi                 | local TCP JSON; "music mode"                                     | ✅                          | ⚠️ limited                                       |
| WiZ (Signify)                     | local UDP JSON                                                   | ✅ reverse-engineered       | ⚠️                                               |
| Elgato (Light Strip, Key Light)   | REST on port 9123                                                | ✅ reverse-engineered       | ❌                                               |
| Tuya / Smart Life (white labels)  | local protocol, once the device key is extracted                 | ✅ e.g. `tinytuya`          | ⚠️                                               |
| TP-Link Kasa / Tapo, Meross       | local (Kasa); local encrypted or cloud (Tapo)                    | ✅ e.g. `python-kasa`       | ❌                                               |
| IKEA, Aqara, Sengled… (Zigbee)    | Zigbee, through a USB stick and Zigbee2MQTT or ZHA               | ✅                          | ❌ too slow to animate                           |
| **Matter / Thread**               | the cross-vendor standard; `chip-tool`, python-matter-server     | ✅                          | ❌ not built for streaming                       |
| Hyperion / HyperHDR (ambilight)   | servers that run on Linux and drive WLED, Hue, Nanoleaf…         | ✅ native                   | ✅                                               |

## Gaming peripherals

The vendors' own software is Windows-only almost without exception. Their
**hardware** is nearly always reachable from Linux through open projects.

| Brand / ecosystem                   | Vendor software        | From Linux                                                      |
| ----------------------------------- | ---------------------- | --------------------------------------------------------------- |
| **Razer Chroma**                    | Synapse                | ✅ **OpenRazer** — in Moodlight; OpenRGB as well                |
| Logitech G / Lightsync              | G Hub                  | ✅ OpenRGB; libratbag/Piper (mice); `g810-led` (keyboards)      |
| Corsair iCUE                        | iCUE                   | ✅ ckb-next (keyboards, mice); OpenRGB; liquidctl (cooling)     |
| SteelSeries Prism                   | GG / Engine            | ✅ OpenRGB; `rivalcfg` (mice)                                   |
| **ASUS ROG / Aura**                 | Armoury Crate          | ✅ `asusctl` (ROG laptops); OpenRGB (peripherals, motherboards) |
| HyperX NGenuity                     | NGenuity               | ⚠️ OpenRGB, partly                                              |
| Roccat / Turtle Beach               | Swarm                  | ✅ roccat-tools (older models); OpenRGB                         |
| Alienware / Dell AlienFX            | Command Center         | ✅ OpenRGB; `alienfx-tools`                                     |
| MSI Mystic Light, Gigabyte Fusion   | MSI Center, RGB Fusion | ✅ OpenRGB                                                      |
| Cooler Master, Thermaltake, Lian Li | their own              | ⚠️ OpenRGB, partly                                              |
| NZXT                                | CAM                    | ✅ liquidctl; OpenRGB                                           |
| Wooting, QMK/VIA keyboards          | open firmware          | ✅ natively                                                     |

**Inside the PC** — motherboards (ASUS Aura, MSI, Gigabyte, ASRock), RAM
(G.Skill, Corsair, Kingston Fury…), GPUs and fan or AIO controllers — is
OpenRGB and liquidctl territory. RAM and motherboard lighting goes through
SMBus, which needs the `i2c-dev` module and access to `/dev/i2c-*`.

## The hubs that already span brands

| Tool                                   | What it is                                                                                | Linux      |
| -------------------------------------- | ----------------------------------------------------------------------------------------- | ---------- |
| **OpenRGB**                            | the multi-vendor reference for PC RGB, with a **network SDK server**                      | ✅ native  |
| **OpenRazer**                          | Razer only, and the most complete for it                                                  | ✅ in use  |
| Artemis                                | an effects engine with plugins for Hue, Nanoleaf, WLED, OpenRGB…                          | ✅ (.NET)  |
| SignalRGB                              | the commercial equivalent                                                                 | ❌ Windows |
| Chroma Connect, Aura Sync, iCUE Murals | the vendors' cross-brand bridges (to Hue, Nanoleaf, Govee)                                | ❌ Windows |
| **Home Assistant**                     | home automation with hundreds of integrations — the best reference implementation to read | ✅         |

## Two that were checked

### OpenRGB

- `openrgb --server` (or the SDK Server tab) exposes a TCP **SDK server, port
  6742 by default**, adjustable with `--server-port`. Clients exist for Python,
  Dart, and others; the protocol is documented in `Documentation/OpenRGBSDK.md`.
- It lists **over 2,500 supported devices**, searchable at
  [openrgb.org/devices](https://openrgb.org/devices.html). Check the model
  there before counting on it.
- **Why it matters here:** one client for the OpenRGB SDK would bring every
  non-Razer brand above as participants at once — the role OpenRazer plays for
  Razer. OpenRazer stays the better source for Razer itself.

### Govee LAN API

- **Discovery:** multicast to `239.255.255.250:4001`; devices answer on port
  **4002**. **Commands:** unicast UDP to the device on port **4003**.
- **No authentication** — anything on the network can drive it — and it is
  **off by default**: it has to be enabled per device in the Govee Home app.
- **Per-LED streaming:** many Govee devices accept the protocol Razer's Chroma
  integration uses — `0xB1` enables it, `0xB0` carries the LED data — and drop
  out of it when no data packet arrives for a minute, so the stream has to be
  kept alive (as Twinkly's rt mode does). Source: OpenRGB's merge request
  adding Govee. ⚠️ That these packets go to port 4003 is an inference; confirm
  it in OpenRGB's code before relying on it.

## Where to go next

In order of what one change would bring:

1. **OpenRGB** (SDK client) — most of the gaming and PC hardware market.
2. **WLED** (DDP) — the easiest real-time target, and common in DIY setups.
3. **Hue Entertainment**, **Nanoleaf External Control**, **Govee LAN** —
   the room-lighting systems that can actually stream.
4. State-only systems (Tuya, Zigbee, Matter) — as followers of a group's
   average colour, if at all.

Each would be a crate in `libs/`, as [the protocol libraries](./protocols.md)
describes: a pure protocol client, tests without a network, an example with
one.

## Sources

- [OpenRGB (GitHub)](https://github.com/CalcProgrammer1/OpenRGB) ·
  [Arch Wiki](https://wiki.archlinux.org/title/OpenRGB) ·
  [OpenRGB SDK documentation](https://gitea.marinkevich.ru/grayhook/OpenRGB/src/branch/master/Documentation/OpenRGBSDK.md) ·
  [openrgb-python](https://openrgb-python.readthedocs.io/en/latest/_modules/openrgb/network.html) ·
  [Home Assistant — OpenRGB](https://home-assistant.io/integrations/openrgb)
- [OpenRGB — "Initial support for Govee devices"](https://gitlab.com/CalcProgrammer1/OpenRGB/-/merge_requests/2172/commits) ·
  [`govee` crate design notes](https://docs.rs/crate/govee/0.7.2/source/docs/design.md) ·
  [homebridge-govee — LAN Control](https://github.com/homebridge-plugins/homebridge-govee/wiki/LAN-Control) ·
  [openHAB — Govee LAN binding](https://www.openhab.org/addons/bindings/govee/) ·
  [Govee WLAN guide](https://app-h5.govee.com/user-manual/wlan-guide) ·
  [Home Assistant community — Govee local API](https://community.home-assistant.io/t/govee-news-theres-a-local-api/460757)
