---
id: CWAKE
---

# Waking central before socket messages

Applies to the socket messages that the facility server sends to central and that need central to act on them: the patient contact insert.

## Before the message

- Before the facility server sends a patient contact insert over the socket, it makes an HTTP request to central.
- The HTTP request is tried once, so a central that cannot be reached does not hold the caller on a long retry.
- A request that fails is logged and the message is still sent, over [a connection the facility server opens to send it](central-websocket.md#facility-server-connection).

> [!NOTE]
> Socket messages travel on a connection that does not wake a sleeping central, while an ordinary request does, so the request goes first.
