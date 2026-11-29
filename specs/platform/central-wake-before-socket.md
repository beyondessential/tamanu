---
id: CWAKE
---

# Waking central before socket messages

Applies to the socket messages that the facility server sends to central and that need central to act on them: the patient contact insert.

## Before the message

- Before the facility server sends a patient contact insert over the socket, it makes an HTTP request to central.
- The HTTP request is tried once, so a central that cannot be reached does not hold the caller on a long retry.
- A request that fails is logged and the message is still sent.

> [!NOTE]
> Socket messages travel on a connection that does not wake a sleeping central, while an ordinary request does, so the request goes first.

## The connection

- The facility server holds no socket connection to central while it has no message to send.
- To send a message, the facility server logs in to central, connects, and sends the message.
- The facility server disconnects once central has acknowledged the message. Messages sent while another is still waiting share its connection, which closes once none are waiting.
- A message central has not acknowledged within 30 seconds is dropped, and the facility server stops trying to connect. The contact still reaches central through sync.

> [!NOTE]
> Central sends the facility server nothing over the socket. A connection held open is retried without end against a central whose socket is turned off, and each attempt is a failed request on that central.
