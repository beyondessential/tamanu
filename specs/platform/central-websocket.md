---
id: CWS
---

# Central websocket connections

Applies to the socket connections that the mobile app, the web app and the facility server open to the central server, and to the events the central server accepts and sends over them.

## Connecting

- A connection is accepted when its handshake carries a valid access token, the same token the client uses for the central server's HTTP API.
- A connection with no token, an invalid token, an expired token, or a token for a user who is no longer active is refused.
- The central server ends a connection when the token it was accepted with expires. The web app reconnects with a current token, and the facility server connects again [when it next has a message to send](#facility-server-connection).
- A connection that is recovered after a brief disconnection presents a valid token again.
- The mobile app and the web app send the token of the signed-in user. The facility server sends the token of its sync account.

## Facility server connection

- The facility server holds no socket connection to the central server while it has no message to send.
- To send a message, the facility server logs in to the central server, connects, and sends the message.
- The facility server disconnects once the central server has acknowledged the message. Messages sent while another is still waiting share its connection, which closes once none are waiting.
- A message is dropped when the login fails, when the connection is lost after the message went out on it, or when the central server has not acknowledged it within 30 seconds.
- A dropped message is not sent again, and the facility server stops trying to connect once none are waiting. The contact still reaches the central server through sync.

> [!NOTE]
> The central server sends the facility server nothing over the socket. A connection held open is retried without end against a central server whose socket is turned off, and each attempt is a failed request on that central server.

## Patient contact insert

- A patient contact insert stores a contact with an id, a patient, a relationship, a name and a communication channel, and no other fields.
- Connection details are set when the contact registers with the messaging service and are not accepted from the connection that adds the contact.
- The contact is stored when the connected user may write to the patient, or when the connection is a facility server's sync account on a sync client device. Otherwise the insert is refused.
- The mobile app's device is also a sync client, so a person signed in on it is held to their own permission to write to the patient.
- An insert with a communication channel the central server does not offer, or with a missing id, patient, relationship or name, is refused.
- A connection that asks for an acknowledgement is told whether the contact was stored.

## Change notifications

- When a setting changes, the central server tells every connection that settings have changed, without saying which.
- The central server sends no other table change notifications.

## Replies

- The Telegram bot information reply goes to the connection that asked for it.
